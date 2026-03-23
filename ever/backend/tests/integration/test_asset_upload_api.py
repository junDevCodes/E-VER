"""공용 에셋 업로드 API 통합 테스트이다."""

from __future__ import annotations

import struct

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.core.paths import resolve_asset_path


def _make_glb_bytes(size: int = 128) -> bytes:
    """유효한 GLB 매직 바이트를 가진 더미 데이터를 생성한다."""
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    padding = b"\x00" * max(0, size - len(header))
    return header + padding


def _make_png_bytes() -> bytes:
    """PNG 시그니처를 가진 더미 이미지를 생성한다."""
    return b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def _make_jpg_bytes() -> bytes:
    """JPEG 시그니처를 가진 더미 이미지를 생성한다."""
    return b"\xff\xd8\xff" + b"\x00" * 32


def _make_webp_bytes() -> bytes:
    """WebP 시그니처를 가진 더미 이미지를 생성한다."""
    return b"RIFF" + b"\x00\x00\x00\x00" + b"WEBP" + b"\x00" * 24


@pytest.mark.asyncio
async def test_admin이_garment_에셋을_공용_저장소에_업로드한다(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """admin이 garment 에셋을 업로드하면 공용 asset_url과 메타데이터를 반환해야 한다."""
    glb_data = _make_glb_bytes()

    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "garment"},
        files={"file": ("model.glb", glb_data, "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["asset_url"].startswith("/assets/garments/")
    assert body["asset_url"].endswith(".glb")
    assert body["file_size"] == len(glb_data)
    assert body["format"] == "glb"
    assert "uploaded_at" in body

    asset_path = resolve_asset_path(body["asset_url"])
    assert asset_path is not None and asset_path.exists()


@pytest.mark.asyncio
async def test_admin이_body_preset_VRM을_업로드한다(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """body_preset 카테고리는 VRM 업로드를 허용해야 한다."""
    vrm_data = _make_glb_bytes()

    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "body_preset"},
        files={"file": ("preset.vrm", vrm_data, "application/octet-stream")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["asset_url"].startswith("/assets/body-presets/")
    assert body["asset_url"].endswith(".vrm")
    assert body["file_size"] == len(vrm_data)
    assert body["format"] == "vrm"

    asset_path = resolve_asset_path(body["asset_url"])
    assert asset_path is not None and asset_path.exists()


@pytest.mark.parametrize(
    ("filename", "content_type", "payload", "expected_format"),
    [
        ("thumb.png", "image/png", _make_png_bytes(), "png"),
        ("thumb.jpg", "image/jpeg", _make_jpg_bytes(), "jpg"),
        ("thumb.webp", "image/webp", _make_webp_bytes(), "webp"),
    ],
)
@pytest.mark.asyncio
async def test_thumbnail_카테고리가_이미지_업로드를_허용한다(
    filename: str,
    content_type: str,
    payload: bytes,
    expected_format: str,
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """thumbnail 카테고리는 PNG/JPG/WEBP 업로드를 허용해야 한다."""
    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "thumbnail"},
        files={"file": (filename, payload, content_type)},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["asset_url"].startswith("/assets/thumbnails/")
    assert body["asset_url"].endswith(f".{expected_format}")
    assert body["file_size"] == len(payload)
    assert body["format"] == expected_format


@pytest.mark.asyncio
async def test_category와_파일_형식이_불일치하면_415(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """category에 맞지 않는 파일을 업로드하면 415를 반환해야 한다."""
    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "thumbnail"},
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 415


@pytest.mark.asyncio
async def test_빈_파일_업로드_시_400(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """빈 파일은 업로드할 수 없다."""
    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "garment"},
        files={"file": ("model.glb", b"", "application/octet-stream")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_50MB를_초과하는_파일은_413(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """실제 파일 바이트가 50MB를 초과하면 413을 반환해야 한다."""
    oversized = _make_glb_bytes(settings.max_upload_size_bytes + 1)

    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "garment"},
        files={"file": ("model.glb", oversized, "application/octet-stream")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 413


@pytest.mark.asyncio
async def test_multipart_Content_Length가_커도_실제_파일이_작으면_업로드된다(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """multipart 요청은 Content-Length가 커도 파일 바이트 기준으로 처리해야 한다."""
    boundary = "asset-upload-boundary"
    glb_data = _make_glb_bytes()
    body = (
        (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="category"\r\n\r\n'
            "garment\r\n"
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="file"; filename="model.glb"\r\n'
            "Content-Type: model/gltf-binary\r\n\r\n"
        ).encode("utf-8")
        + glb_data
        + f"\r\n--{boundary}--\r\n".encode("utf-8")
    )

    response = await async_client.post(
        "/api/v1/assets/upload",
        content=body,
        headers={
            "Authorization": f"Bearer {admin_token}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Content-Length": str(settings.max_upload_size_bytes + 1024),
        },
    )

    assert response.status_code == 201


@pytest.mark.asyncio
async def test_vendor가_공용_에셋을_업로드한다(
    async_client: AsyncClient,
    vendor_token: str,
) -> None:
    """vendor는 공용 에셋 업로드를 사용할 수 있어야 한다."""
    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "garment"},
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert response.status_code == 201


@pytest.mark.asyncio
async def test_manager가_공용_에셋을_업로드한다(
    async_client: AsyncClient,
    manager_token: str,
) -> None:
    """manager는 공용 에셋 업로드를 사용할 수 있어야 한다."""
    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "garment"},
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 201


@pytest.mark.asyncio
async def test_일반_사용자가_에셋_업로드_시_403(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """일반 사용자(user 역할)는 업로드할 수 없다."""
    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "garment"},
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_에셋_업로드_시_401(
    async_client: AsyncClient,
) -> None:
    """인증 없이 업로드하면 401을 반환해야 한다."""
    response = await async_client.post(
        "/api/v1/assets/upload",
        data={"category": "garment"},
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
    )

    assert response.status_code == 401
