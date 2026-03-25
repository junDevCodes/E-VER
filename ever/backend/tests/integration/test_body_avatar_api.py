"""Body avatar API 통합 테스트를 정의한다."""

from __future__ import annotations

import io
import uuid
from datetime import datetime, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, InternalError, ServiceUnavailableError, UnprocessableEntityError
from app.models.generated_avatar import GeneratedAvatar

BASE = "/api/v1/body-avatars"


def _make_png_bytes(size: int = 100) -> bytes:
    """최소 유효 PNG 바이트를 생성한다."""
    minimal_png = (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01"
        b"\r\n\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    return minimal_png + b"\x00" * max(0, size - len(minimal_png))


class _DisabledSettings:
    """Feature disabled settings stub."""
    body_avatar_enabled = False
    sam3d_api_url = ""
    sam3d_timeout_seconds = 30
    # base settings attributes needed by the app
    access_token_expire_minutes = 15
    secret_key = "change-me-in-production"
    jwt_algorithm = "HS256"


class _EnabledSettings:
    """Feature enabled settings stub."""
    body_avatar_enabled = True
    sam3d_api_url = "http://fake:7860"
    sam3d_timeout_seconds = 30
    access_token_expire_minutes = 15
    secret_key = "change-me-in-production"
    jwt_algorithm = "HS256"


class _EnabledNoUrlSettings:
    """Feature enabled but sam3d URL empty."""
    body_avatar_enabled = True
    sam3d_api_url = ""
    sam3d_timeout_seconds = 30
    access_token_expire_minutes = 15
    secret_key = "change-me-in-production"
    jwt_algorithm = "HS256"


# ---------------------------------------------------------------------------
# feature disabled
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_feature_disabled_returns_404(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """body_avatar_enabled=False이면 404를 반환한다."""
    fake = _DisabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# vendor blocked
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_vendor_returns_403(
    async_client: AsyncClient,
    vendor_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Vendor 역할은 body-avatar 생성 시 403을 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {vendor_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 403


# ---------------------------------------------------------------------------
# no person detected -> 422
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_no_person_detected_returns_422(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """SAM3D가 사람을 감지하지 못하면 422를 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)
    monkeypatch.setattr("app.core.config.get_settings", lambda: fake)
    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: fake)

    async def _mock_generate_body_avatar(db, user_id, photo_data, photo_suffix=".png"):
        raise UnprocessableEntityError(
            "사진에서 사람을 감지할 수 없습니다. 전신이 보이는 사진을 사용해 주세요."
        )

    monkeypatch.setattr(
        "app.services.body_avatar.generate_body_avatar",
        _mock_generate_body_avatar,
    )

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# sam3d unavailable -> 503
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_sam3d_unavailable_returns_503(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """SAM3D 서비스 불가 시 503을 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)
    monkeypatch.setattr("app.core.config.get_settings", lambda: fake)
    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: fake)

    async def _mock_generate_body_avatar(db, user_id, photo_data, photo_suffix=".png"):
        raise ServiceUnavailableError("SAM3D 서비스에 연결할 수 없습니다.")

    monkeypatch.setattr(
        "app.services.body_avatar.generate_body_avatar",
        _mock_generate_body_avatar,
    )

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 503


# ---------------------------------------------------------------------------
# success cases (3-3, 3-4)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_user_success_generates_avatar(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """일반 사용자가 유효한 PNG를 전송하면 200과 avatar 응답을 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)
    monkeypatch.setattr("app.core.config.get_settings", lambda: fake)
    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: fake)

    now = datetime.now(timezone.utc)

    class _FakeAvatar:
        id = uuid.uuid4()
        user_id = uuid.uuid4()
        status = "ready"
        avatar_url = "/static/avatars/test.glb"
        method = "personalized"
        vertices = 5000
        joints = 24
        skinning_verified = True
        file_size_kb = None
        elapsed_seconds = None
        error_message = None
        created_at = now
        updated_at = now

    async def _mock_generate(db, user_id, photo_data, photo_suffix=".png"):
        return _FakeAvatar()

    monkeypatch.setattr(
        "app.services.body_avatar.generate_body_avatar",
        _mock_generate,
    )

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["avatar_url"] == "/static/avatars/test.glb"


@pytest.mark.asyncio
async def test_admin_can_generate_avatar(
    async_client: AsyncClient,
    admin_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """admin 역할도 body avatar를 생성할 수 있다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)
    monkeypatch.setattr("app.core.config.get_settings", lambda: fake)
    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: fake)

    now = datetime.now(timezone.utc)

    class _FakeAvatar:
        id = uuid.uuid4()
        user_id = uuid.uuid4()
        status = "ready"
        avatar_url = "/static/avatars/admin_test.glb"
        method = "personalized"
        vertices = 4000
        joints = 22
        skinning_verified = None
        file_size_kb = None
        elapsed_seconds = None
        error_message = None
        created_at = now
        updated_at = now

    async def _mock_generate(db, user_id, photo_data, photo_suffix=".png"):
        return _FakeAvatar()

    monkeypatch.setattr(
        "app.services.body_avatar.generate_body_avatar",
        _mock_generate,
    )

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {admin_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"


# ---------------------------------------------------------------------------
# validation tests (3-5)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_invalid_mime_type_rejected(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """text/plain MIME 타입의 파일을 전송하면 415를 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("face.png", io.BytesIO(b"not an image"), "text/plain")},
    )
    assert response.status_code == 415


@pytest.mark.asyncio
async def test_invalid_extension_rejected(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """지원하지 않는 확장자(.txt) 파일을 전송하면 415를 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("file.txt", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 415


@pytest.mark.asyncio
async def test_oversized_file_rejected(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """10MB 초과 파일을 전송하면 413을 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)

    oversized = _make_png_bytes() + b"\x00" * (11 * 1024 * 1024)
    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("big.png", io.BytesIO(oversized), "image/png")},
    )
    assert response.status_code == 413


# ---------------------------------------------------------------------------
# concurrent request (3-2)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_same_user_concurrent_request_returns_409(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """동일 사용자가 동시에 요청하면 409를 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)
    monkeypatch.setattr("app.core.config.get_settings", lambda: fake)
    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: fake)

    async def _mock_generate_conflict(db, user_id, photo_data, photo_suffix=".png"):
        raise ConflictError(
            "이미 아바타 생성이 진행 중입니다. 완료 후 다시 시도해 주세요."
        )

    monkeypatch.setattr(
        "app.services.body_avatar.generate_body_avatar",
        _mock_generate_conflict,
    )

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 409


# ---------------------------------------------------------------------------
# C-1: magic byte violation (3-5 확장)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_magic_byte_violation_rejected(
    async_client: AsyncClient,
    user_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """MIME/확장자는 유효하지만 실제 바이트가 이미지가 아니면 415를 반환한다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("photo.png", io.BytesIO(b"NOT_A_REAL_IMAGE_FILE"), "image/png")},
    )
    assert response.status_code == 415


# ---------------------------------------------------------------------------
# C-2: manager success (역할 테스트 확장)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_manager_can_generate_avatar(
    async_client: AsyncClient,
    manager_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """manager 역할도 body avatar를 생성할 수 있다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)
    monkeypatch.setattr("app.core.config.get_settings", lambda: fake)
    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: fake)

    now = datetime.now(timezone.utc)

    class _FakeAvatar:
        id = uuid.uuid4()
        user_id = uuid.uuid4()
        status = "ready"
        avatar_url = "/static/avatars/manager_test.glb"
        method = "personalized"
        vertices = 4500
        joints = 23
        skinning_verified = None
        file_size_kb = None
        elapsed_seconds = None
        error_message = None
        created_at = now
        updated_at = now

    async def _mock_generate(db, user_id, photo_data, photo_suffix=".png"):
        return _FakeAvatar()

    monkeypatch.setattr(
        "app.services.body_avatar.generate_body_avatar",
        _mock_generate,
    )

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {manager_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"


# ---------------------------------------------------------------------------
# C-3: failed state persistence
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_failed_state_persisted_in_db(
    async_client: AsyncClient,
    user_token: str,
    general_user,
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """서비스 실패 시 avatar의 failed 상태와 error_message가 DB에 영속된다."""
    fake = _EnabledSettings()
    monkeypatch.setattr("app.api.body_avatar.get_settings", lambda: fake)
    monkeypatch.setattr("app.core.config.get_settings", lambda: fake)
    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: fake)

    async def _mock_generate_fail(db, user_id, photo_data, photo_suffix=".png"):
        avatar = GeneratedAvatar(
            user_id=user_id,
            source_photo_url="/data/avatar-sources/test/source.png",
            status="failed",
            error_message="test error",
        )
        db.add(avatar)
        await db.flush()
        raise InternalError("test error")

    import app.services.body_avatar as _ba_mod
    monkeypatch.setattr(_ba_mod, "generate_body_avatar", _mock_generate_fail)

    response = await async_client.post(
        f"{BASE}/generate",
        headers={"Authorization": f"Bearer {user_token}"},
        files={"photo": ("face.png", io.BytesIO(_make_png_bytes()), "image/png")},
    )
    assert response.status_code == 500

    stmt = select(GeneratedAvatar).where(
        GeneratedAvatar.user_id == general_user.id
    )
    result = await async_session.execute(stmt)
    avatar = result.scalar_one_or_none()

    assert avatar is not None
    assert avatar.status == "failed"
    assert avatar.error_message is not None
