"""의류/변형 에셋 연결 API 통합 테스트이다.

T211: garment와 variant에 asset attach/update 로직을 연결한다.
리소스 중심 에셋 업로드(PUT), 해제(DELETE), 교체 시 이전 파일 정리를 검증한다.
"""

from __future__ import annotations

import struct
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.paths import resolve_mesh_path
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.schemas.garment import AssetStatus
from app.services import garment as garment_service
from app.services import pipeline as pipeline_service


# ── GLB 테스트 데이터 ─────────────────────────────────────────


def _make_glb_bytes(size: int = 128) -> bytes:
    """유효한 GLB 매직 바이트를 가진 더미 데이터를 생성한다."""
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    padding = b"\x00" * max(0, size - len(header))
    return header + padding


# ── 헬퍼 ──────────────────────────────────────────────────────


async def _create_garment(
    session: AsyncSession,
    brand_id: uuid.UUID,
    name: str = "에셋 연결 테스트 상품",
) -> Garment:
    """테스트용 의류를 생성한다."""
    garment = Garment(
        name=name,
        brand_id=brand_id,
        category="top",
        asset_status=AssetStatus.UPLOADED,
    )
    session.add(garment)
    await session.flush()
    return garment


async def _create_variant(
    session: AsyncSession,
    garment: Garment,
) -> GarmentVariant:
    """테스트용 변형을 생성한다."""
    garment_size = GarmentSize(
        garment_id=garment.id,
        size="M",
        fit_type="regular",
    )
    session.add(garment_size)
    await session.flush()

    variant = GarmentVariant(
        garment_id=garment.id,
        garment_size_id=garment_size.id,
        color="black",
        pattern="solid",
    )
    session.add(variant)
    await session.flush()
    return variant


def _mock_asset_pipeline(
    monkeypatch: pytest.MonkeyPatch,
) -> list[tuple[str, Path, str]]:
    """의류 원본 업로드 시 백그라운드 파이프라인 시작 요청을 기록한다."""
    started: list[tuple[str, Path, str]] = []

    def fake_start_asset_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
    ) -> None:
        started.append((garment_id, input_glb_path, category))

    monkeypatch.setattr(
        pipeline_service,
        "start_asset_pipeline",
        fake_start_asset_pipeline,
    )
    return started


# ── garment 에셋 연결 (PUT /garment/{id}/asset) ───────────────


@pytest.mark.asyncio
async def test_의류에_GLB_에셋을_연결한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """PUT /garment/{id}/asset은 원본 GLB를 저장하고 파이프라인 대기 상태로 전환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    assert garment.asset_status == AssetStatus.UPLOADED
    assert garment.model_url is None

    started = _mock_asset_pipeline(monkeypatch)
    glb_data = _make_glb_bytes()

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.glb", glb_data, "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["asset_url"] == f"/static/glb/{garment.id}.glb"
    assert "asset_id" in body
    assert "uploaded_at" in body
    asset_path = resolve_mesh_path(body["asset_url"])
    assert asset_path is not None and asset_path.exists()

    # DB 갱신 확인
    await async_session.refresh(garment)
    assert garment.model_url == body["asset_url"]
    assert garment.asset_status == AssetStatus.RIGGING_PENDING
    assert started == [(str(garment.id), asset_path, "top")]


@pytest.mark.asyncio
async def test_의류_에셋_교체_시_이전_파일이_삭제된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """원본 GLB를 다시 업로드하면 같은 입력 경로가 새 내용으로 덮어써져야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    started = _mock_asset_pipeline(monkeypatch)

    # 1차 업로드
    first_data = _make_glb_bytes()
    first_response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("first.glb", first_data, "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert first_response.status_code == 200
    first_url = first_response.json()["asset_url"]
    first_path = resolve_mesh_path(first_url)
    assert first_path is not None and first_path.exists()
    assert first_path.read_bytes() == first_data

    # 2차 업로드 (교체)
    second_data = _make_glb_bytes(256)
    second_response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("second.glb", second_data, "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert second_response.status_code == 200
    second_url = second_response.json()["asset_url"]

    # 동일 입력 경로가 새 내용으로 갱신되어야 한다
    assert second_url == first_url
    second_path = resolve_mesh_path(second_url)
    assert second_path is not None and second_path.exists()
    assert second_path.read_bytes() == second_data

    # DB 갱신 확인
    await async_session.refresh(garment)
    assert garment.model_url == second_url
    assert garment.asset_status == AssetStatus.RIGGING_PENDING
    assert started == [
        (str(garment.id), first_path, "top"),
        (str(garment.id), second_path, "top"),
    ]


@pytest.mark.asyncio
async def test_다른_변형이_참조중인_의류_에셋은_교체해도_삭제되지_않는다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """다른 variant가 참조 중인 레거시 원본 GLB는 새 업로드 후에도 삭제되면 안 된다."""
    garment = await _create_garment(async_session, test_brand.id)
    variant = await _create_variant(async_session, garment)
    started = _mock_asset_pipeline(monkeypatch)

    legacy_asset_id = uuid.uuid4()
    legacy_path, legacy_url = garment_service.build_garment_asset_path(
        garment.id,
        legacy_asset_id,
    )
    legacy_path.write_bytes(_make_glb_bytes())
    garment.model_url = legacy_url
    garment.asset_status = AssetStatus.READY
    variant.model_url = legacy_url
    await async_session.flush()

    second_response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("second.glb", _make_glb_bytes(256), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert second_response.status_code == 200
    second_url = second_response.json()["asset_url"]

    assert legacy_path.exists()
    assert second_url == f"/static/glb/{garment.id}.glb"
    await async_session.refresh(variant)
    assert variant.model_url == legacy_url
    assert started[0][0] == str(garment.id)


# ── garment 에셋 해제 (DELETE /garment/{id}/asset) ────────────


@pytest.mark.asyncio
async def test_의류_에셋을_해제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """DELETE /garment/{id}/asset으로 에셋을 해제하면 model_url이 null이 되고 status가 uploaded로 변경되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    _mock_asset_pipeline(monkeypatch)

    # 먼저 에셋 연결
    upload_resp = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert upload_resp.status_code == 200
    asset_url = upload_resp.json()["asset_url"]
    asset_path = resolve_mesh_path(asset_url)
    assert asset_path is not None and asset_path.exists()

    # 에셋 해제
    detach_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/asset",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert detach_resp.status_code == 204

    # DB 확인
    await async_session.refresh(garment)
    assert garment.model_url is None
    assert garment.asset_status == AssetStatus.UPLOADED

    # 파일 삭제 확인
    assert not asset_path.exists()


@pytest.mark.asyncio
async def test_에셋_없는_의류_해제는_정상_처리된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """에셋이 없는 의류에 해제를 요청해도 204를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.delete(
        f"/api/v1/garment/{garment.id}/asset",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 204


@pytest.mark.asyncio
async def test_존재하지_않는_의류_에셋_해제_시_404(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """존재하지 않는 의류에 에셋 해제를 요청하면 404를 반환해야 한다."""
    fake_id = uuid.uuid4()

    response = await async_client.delete(
        f"/api/v1/garment/{fake_id}/asset",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 404


# ── variant 에셋 연결 (PUT /garment/{gid}/variants/{vid}/asset) ──


@pytest.mark.asyncio
async def test_변형에_GLB_에셋을_연결한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """PUT /garment/{gid}/variants/{vid}/asset으로 GLB를 업로드하면 variant.model_url이 갱신되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    variant = await _create_variant(async_session, garment)
    assert variant.model_url is None

    glb_data = _make_glb_bytes()

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/variants/{variant.id}/asset",
        files={"file": ("color_black.glb", glb_data, "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["asset_url"].startswith(f"/static/garments/{garment.id}/")

    # DB 갱신 확인
    await async_session.refresh(variant)
    assert variant.model_url == body["asset_url"]


@pytest.mark.asyncio
async def test_변형_에셋_교체_시_이전_파일이_삭제된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """이미 에셋이 연결된 변형에 새 에셋을 업로드하면 이전 파일이 삭제되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    variant = await _create_variant(async_session, garment)

    # 1차 업로드
    first_resp = await async_client.put(
        f"/api/v1/garment/{garment.id}/variants/{variant.id}/asset",
        files={"file": ("v1.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert first_resp.status_code == 200
    first_url = first_resp.json()["asset_url"]
    first_path = resolve_mesh_path(first_url)
    assert first_path is not None and first_path.exists()

    # 2차 업로드 (교체)
    second_resp = await async_client.put(
        f"/api/v1/garment/{garment.id}/variants/{variant.id}/asset",
        files={"file": ("v2.glb", _make_glb_bytes(256), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert second_resp.status_code == 200
    second_url = second_resp.json()["asset_url"]

    # 이전 파일 삭제 확인
    assert not first_path.exists()

    # 새 파일 존재 확인
    second_path = resolve_mesh_path(second_url)
    assert second_path is not None and second_path.exists()


# ── variant 에셋 해제 (DELETE /garment/{gid}/variants/{vid}/asset) ──


@pytest.mark.asyncio
async def test_변형_에셋을_해제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """DELETE /garment/{gid}/variants/{vid}/asset으로 에셋을 해제하면 model_url이 null이 되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    variant = await _create_variant(async_session, garment)

    # 먼저 에셋 연결
    upload_resp = await async_client.put(
        f"/api/v1/garment/{garment.id}/variants/{variant.id}/asset",
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert upload_resp.status_code == 200
    asset_url = upload_resp.json()["asset_url"]
    asset_path = resolve_mesh_path(asset_url)
    assert asset_path is not None and asset_path.exists()

    # 에셋 해제
    detach_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant.id}/asset",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert detach_resp.status_code == 204

    # DB 확인
    await async_session.refresh(variant)
    assert variant.model_url is None

    # 파일 삭제 확인
    assert not asset_path.exists()


@pytest.mark.asyncio
async def test_다른_의류가_참조중인_변형_에셋은_해제해도_삭제되지_않는다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """다른 garment가 같은 URL을 참조하면 variant detach 후에도 기존 파일이 남아야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    variant = await _create_variant(async_session, garment)
    shared_garment = await _create_garment(
        async_session, test_brand.id, "공유 참조 상품"
    )

    upload_resp = await async_client.put(
        f"/api/v1/garment/{garment.id}/variants/{variant.id}/asset",
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert upload_resp.status_code == 200
    asset_url = upload_resp.json()["asset_url"]
    asset_path = resolve_mesh_path(asset_url)
    assert asset_path is not None and asset_path.exists()

    shared_garment.model_url = asset_url
    shared_garment.asset_status = AssetStatus.READY
    await async_session.flush()

    detach_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant.id}/asset",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert detach_resp.status_code == 204

    await async_session.refresh(variant)
    assert variant.model_url is None
    await async_session.refresh(shared_garment)
    assert shared_garment.model_url == asset_url
    assert asset_path.exists()


@pytest.mark.asyncio
async def test_존재하지_않는_변형_에셋_해제_시_404(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """존재하지 않는 변형에 에셋 해제를 요청하면 404를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    fake_variant_id = uuid.uuid4()

    response = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{fake_variant_id}/asset",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 404


# ── RBAC ─────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_의류에_에셋_연결(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """vendor가 자기 브랜드 상품에 에셋을 연결하면 200을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    _mock_asset_pipeline(monkeypatch)

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {vendor_token}"},
    )
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_의류에_에셋_연결_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    other_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """vendor가 다른 브랜드 상품에 에셋을 연결하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, other_brand.id, "다른 브랜드 상품")
    _mock_asset_pipeline(monkeypatch)

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {vendor_token}"},
    )
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_일반_사용자가_에셋_연결_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """일반 사용자(user 역할)가 에셋을 연결하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    _mock_asset_pipeline(monkeypatch)

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_에셋_연결_시_401(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """인증 없이 에셋을 연결하면 401을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    _mock_asset_pipeline(monkeypatch)

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.glb", _make_glb_bytes(), "model/gltf-binary")},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_의류_에셋_해제(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_brand: Brand,
) -> None:
    """vendor가 자기 브랜드 상품의 에셋을 해제하면 204를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.delete(
        f"/api/v1/garment/{garment.id}/asset",
        headers={"Authorization": f"Bearer {vendor_token}"},
    )
    assert response.status_code == 204


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_의류_에셋_해제_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    other_brand: Brand,
) -> None:
    """vendor가 다른 브랜드 상품의 에셋을 해제하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, other_brand.id, "다른 브랜드")

    response = await async_client.delete(
        f"/api/v1/garment/{garment.id}/asset",
        headers={"Authorization": f"Bearer {vendor_token}"},
    )
    assert response.status_code == 403


# ── 파일 검증 (garment 리소스 엔드포인트) ──────────────────────


@pytest.mark.asyncio
async def test_잘못된_확장자_파일로_의류_에셋_연결_시_415(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """GLB가 아닌 확장자의 파일로 에셋을 연결하면 415를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.obj", b"fake", "application/octet-stream")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 415


@pytest.mark.asyncio
async def test_잘못된_매직_바이트로_의류_에셋_연결_시_415(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """GLB 매직 바이트가 아닌 파일로 에셋을 연결하면 415를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={
            "file": ("model.glb", b"NOTGLB" + b"\x00" * 100, "application/octet-stream")
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 415


@pytest.mark.asyncio
async def test_빈_파일로_의류_에셋_연결_시_400(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """빈 파일로 에셋을 연결하면 400을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/asset",
        files={"file": ("model.glb", b"", "application/octet-stream")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 400
