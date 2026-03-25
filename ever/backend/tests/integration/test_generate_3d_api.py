"""내부 generate-3d 요청 흐름 통합 테스트이다."""

from __future__ import annotations

import uuid
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

import app.api.garment as garment_api
import app.services.generate_3d as generate_3d_service
import app.services.pipeline as pipeline_service
from app.core.config import UPLOAD_DIR
from app.core.exceptions import ServiceUnavailableError
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_image import GarmentImage
from app.schemas.garment import PipelineStage

BASE_URL = "/api/v1/garment"
PIPELINE_URL = "/api/v1/pipeline"


async def _create_garment_with_images(
    async_session: AsyncSession,
    test_brand: Brand,
    *,
    include_back_image: bool = True,
    asset_status: str = PipelineStage.UPLOADED,
) -> Garment:
    """의류와 front/back 이미지를 DB에 직접 준비한다."""
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="generate-3d 테스트 의류",
        category="top",
        asset_status=asset_status,
    )
    async_session.add(garment)
    await async_session.flush()

    image_specs = [("front", 0)]
    if include_back_image:
        image_specs.append(("back", 1))

    for image_type, sort_order in image_specs:
        filename = f"{garment.id}_{image_type}.png"
        (UPLOAD_DIR / filename).write_bytes(b"\x89PNG\r\n\x1a\nintegration")
        async_session.add(
            GarmentImage(
                garment_id=garment.id,
                image_url=f"/static/uploads/{filename}",
                image_type=image_type,
                is_primary=(image_type == "front"),
                sort_order=sort_order,
            )
        )

    await async_session.commit()
    return garment


@pytest.mark.asyncio
async def test_feature_flag가_비활성화되면_generate_3d_요청이_차단된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """feature flag가 꺼져 있으면 내부 엔드포인트를 숨겨야 한다."""
    garment = await _create_garment_with_images(async_session, test_brand)
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: False)

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_front_back_이미지가_모두_있으면_generate_3d_요청이_시작된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """front/back 이미지가 모두 있으면 요청을 수락해야 한다."""
    garment = await _create_garment_with_images(async_session, test_brand)
    scheduled: dict[str, object] = {}

    def fake_start_full_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
        image_path: Path | None = None,
        front_path: Path | None = None,
        back_path: Path | None = None,
    ) -> object:
        scheduled["garment_id"] = garment_id
        scheduled["input_glb_path"] = str(input_glb_path)
        scheduled["category"] = category
        scheduled["image_path"] = str(image_path) if image_path is not None else None
        return object()

    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)
    monkeypatch.setattr(
        generate_3d_service,
        "ensure_generate_3d_runtime_ready",
        lambda: None,
    )
    monkeypatch.setattr(
        pipeline_service,
        "start_full_pipeline",
        fake_start_full_pipeline,
    )

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={
            "include_measurements": True,
            "target_fit_types": ["M"],
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()
    refreshed = await async_session.get(Garment, garment.id)

    assert response.status_code == 202
    assert body["garment_id"] == str(garment.id)
    assert body["asset_status"] == "trellis_pending"
    assert body["status_url"] == f"{PIPELINE_URL}/{garment.id}"
    assert body["include_measurements"] is True
    assert body["target_fit_types"] == ["M"]
    assert scheduled["garment_id"] == str(garment.id)
    assert scheduled["category"] == "top"
    assert scheduled["image_path"].endswith("_front.png")
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.TRELLIS_PENDING

    status_response = await async_client.get(
        f"{PIPELINE_URL}/{garment.id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert status_response.status_code == 200
    assert status_response.json()["asset_status"] == "trellis_pending"


@pytest.mark.asyncio
async def test_front_이미지가_없으면_400을_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """정면 이미지가 없으면 400을 반환해야 한다."""
    # 이미지가 전혀 없는 의류를 직접 생성한다
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="generate-3d 이미지 없음 테스트",
        category="top",
        asset_status=PipelineStage.UPLOADED,
    )
    async_session.add(garment)
    await async_session.commit()

    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)
    monkeypatch.setattr(
        generate_3d_service,
        "ensure_generate_3d_runtime_ready",
        lambda: None,
    )

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()
    assert response.status_code == 400
    assert body["code"] == "VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_처리_중인_상태에서_다시_요청하면_409를_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """이미 처리 중인 의류에는 중복 요청을 허용하지 않아야 한다."""
    garment = await _create_garment_with_images(
        async_session,
        test_brand,
        asset_status=PipelineStage.TRELLIS_PENDING,
    )
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)
    monkeypatch.setattr(
        generate_3d_service,
        "ensure_generate_3d_runtime_ready",
        lambda: None,
    )

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 409


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_generate_3d를_요청하면_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    other_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """vendor는 자기 브랜드 의류만 요청할 수 있어야 한다."""
    garment = await _create_garment_with_images(async_session, other_brand)
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_존재하지_않는_의류에_generate_3d_요청하면_404(
    async_client: AsyncClient,
    admin_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """존재하지 않는 의류 ID로 요청하면 404를 반환해야 한다."""
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)

    fake_id = uuid.uuid4()
    response = await async_client.post(
        f"{BASE_URL}/{fake_id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_인증_없이_generate_3d_요청하면_401(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """인증 없이 generate-3d 요청 시 401을 반환해야 한다."""
    garment = await _create_garment_with_images(async_session, test_brand)
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_runtime_not_ready이면_503을_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """feature flag가 켜져 있지만 TRELLIS runtime이 준비되지 않으면 503을 반환해야 한다."""
    garment = await _create_garment_with_images(async_session, test_brand)
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)

    def _raise_unavailable() -> None:
        raise ServiceUnavailableError("3D 생성 서비스가 현재 사용 불가능합니다.")

    monkeypatch.setattr(
        generate_3d_service,
        "ensure_generate_3d_runtime_ready",
        _raise_unavailable,
    )

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 503
    assert response.json()["code"] == "SERVICE_UNAVAILABLE"


@pytest.mark.asyncio
async def test_plural_route_runtime_not_ready_returns_503(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """feature flag가 켜져 있지만 runtime이 준비되지 않으면 /generate-3d 경로에서 503을 반환한다."""
    garment = await _create_garment_with_images(async_session, test_brand)
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)

    def _raise_unavailable() -> None:
        raise ServiceUnavailableError("3D 생성 서비스가 현재 사용 불가능합니다.")

    monkeypatch.setattr(
        generate_3d_service,
        "ensure_generate_3d_runtime_ready",
        _raise_unavailable,
    )

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 503
    assert response.json()["code"] == "SERVICE_UNAVAILABLE"


@pytest.mark.asyncio
async def test_503_does_not_change_garment_status(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """503 에러 후에도 garment의 asset_status가 uploaded로 유지되어야 한다."""
    garment = await _create_garment_with_images(async_session, test_brand)
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)

    def _raise_unavailable() -> None:
        raise ServiceUnavailableError("3D 생성 서비스가 현재 사용 불가능합니다.")

    monkeypatch.setattr(
        generate_3d_service,
        "ensure_generate_3d_runtime_ready",
        _raise_unavailable,
    )

    response = await async_client.post(
        f"{BASE_URL}/{garment.id}/generate-3d",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 503

    # garment 상태가 변경되지 않았는지 확인
    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.UPLOADED
