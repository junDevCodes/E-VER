"""내부 generate-3d 서비스 단위 테스트이다."""

from __future__ import annotations

import uuid
from pathlib import Path

import pytest
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import UPLOAD_DIR
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_image import GarmentImage
from app.schemas.garment import AssetStatus
from app.schemas.generate_3d import Generate3DRequest
from app.services import generate_3d as generate_3d_service


@pytest.mark.parametrize(
    ("internal_status", "expected_public_status"),
    [
        (AssetStatus.UPLOADED.value, "pending"),
        (AssetStatus.TRELLIS_PENDING.value, "processing"),
        (AssetStatus.TRELLIS_COMPLETE.value, "processing"),
        (AssetStatus.RIGGING_PENDING.value, "processing"),
        (AssetStatus.RIGGING_IN_PROGRESS.value, "processing"),
        (AssetStatus.READY.value, "ready"),
        (AssetStatus.RIGGING_FAILED.value, "failed"),
        (AssetStatus.RIGGING_FALLBACK.value, "failed"),
    ],
)
def test_공개_상태_매핑(
    internal_status: str,
    expected_public_status: str,
) -> None:
    """내부 파이프라인 상태를 공개 4단계 상태로 축약해야 한다."""
    mapped = generate_3d_service.map_generate_3d_asset_status(internal_status)
    assert mapped.value == expected_public_status


async def _create_garment_with_images(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """front/back 이미지가 있는 의류를 생성한다."""
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="generate-3d 단위 테스트 의류",
        category="top",
        asset_status=AssetStatus.UPLOADED.value,
    )
    async_session.add(garment)
    await async_session.flush()

    filenames = {
        "front": f"{garment.id}_front.png",
        "back": f"{garment.id}_back.png",
        "front_secondary": f"{garment.id}_front_secondary.png",
    }
    for filename in filenames.values():
        (UPLOAD_DIR / filename).write_bytes(b"\x89PNG\r\n\x1a\nunit")

    async_session.add_all(
        [
            GarmentImage(
                garment_id=garment.id,
                image_url=f"/static/uploads/{filenames['front_secondary']}",
                image_type="front",
                is_primary=False,
                sort_order=5,
            ),
            GarmentImage(
                garment_id=garment.id,
                image_url=f"/static/uploads/{filenames['front']}",
                image_type="front",
                is_primary=True,
                sort_order=0,
            ),
            GarmentImage(
                garment_id=garment.id,
                image_url=f"/static/uploads/{filenames['back']}",
                image_type="back",
                is_primary=True,
                sort_order=1,
            ),
        ]
    )
    await async_session.commit()
    return garment


@pytest.mark.asyncio
async def test_generate_3d_이미지_선택은_primary_front를_우선한다(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """정면 이미지는 primary front를, 후면 이미지는 back을 선택해야 한다."""
    garment = await _create_garment_with_images(async_session, test_brand)

    sources = await generate_3d_service.get_generate_3d_image_sources(
        async_session,
        garment.id,
    )

    assert sources.front_path == Path(UPLOAD_DIR / f"{garment.id}_front.png")
    assert sources.back_path == Path(UPLOAD_DIR / f"{garment.id}_back.png")


@pytest.mark.asyncio
async def test_generate_3d_상태_응답_빌더가_status_url을_포함한다(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """상태 응답은 추적용 status_url을 포함해야 한다."""
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="상태 응답 테스트 의류",
        category="top",
        asset_status=AssetStatus.READY.value,
        model_url="/assets/garments/example.glb",
    )
    async_session.add(garment)
    await async_session.commit()

    response = generate_3d_service.build_generate_3d_status_response(garment)

    assert str(response.garment_id) == str(garment.id)
    assert response.asset_status.value == "ready"
    assert response.internal_status == AssetStatus.READY
    assert response.status_url == f"/api/v1/garments/{garment.id}/generate-3d/status"


# ---------------------------------------------------------------------------
# ensure_generate_3d_runtime_ready 테스트
# ---------------------------------------------------------------------------


def test_ensure_generate_3d_runtime_ready_raises_503(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """feature enabled인데 trellis runtime이 ready가 아니면 503을 발생시킨다."""
    from app.core.exceptions import ServiceUnavailableError
    from app.services import trellis as trellis_service

    # feature flag 활성화
    monkeypatch.setattr(
        generate_3d_service, "is_generate_3d_enabled", lambda: True
    )
    # trellis runtime misconfigured
    monkeypatch.setattr(
        trellis_service, "get_trellis_runtime_state", lambda: "misconfigured"
    )

    with pytest.raises(ServiceUnavailableError):
        generate_3d_service.ensure_generate_3d_runtime_ready()


def test_ensure_generate_3d_runtime_ready_success(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """feature enabled이고 trellis runtime이 ready이면 예외 없이 통과한다."""
    from app.services import trellis as trellis_service

    monkeypatch.setattr(
        generate_3d_service, "is_generate_3d_enabled", lambda: True
    )
    monkeypatch.setattr(
        trellis_service, "get_trellis_runtime_state", lambda: "ready"
    )

    # 예외 없이 정상 통과
    generate_3d_service.ensure_generate_3d_runtime_ready()


# ---------------------------------------------------------------------------
# front-only 이미지 소스 테스트
# ---------------------------------------------------------------------------


async def _create_garment_front_only(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """front 이미지만 있는 의류를 생성한다."""
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="front-only 단위 테스트 의류",
        category="top",
        asset_status=AssetStatus.UPLOADED.value,
    )
    async_session.add(garment)
    await async_session.flush()

    filename = f"{garment.id}_front.png"
    (UPLOAD_DIR / filename).write_bytes(b"\x89PNG\r\n\x1a\nunit")

    async_session.add(
        GarmentImage(
            garment_id=garment.id,
            image_url=f"/static/uploads/{filename}",
            image_type="front",
            is_primary=True,
            sort_order=0,
        )
    )
    await async_session.commit()
    return garment


@pytest.mark.asyncio
async def test_front_only_sources_success(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """front만 있고 back이 없으면 back_path=None으로 정상 반환한다."""
    garment = await _create_garment_front_only(async_session, test_brand)

    sources = await generate_3d_service.get_generate_3d_image_sources(
        async_session,
        garment.id,
    )

    assert sources.front_path == Path(UPLOAD_DIR / f"{garment.id}_front.png")
    assert sources.back_path is None


# ---------------------------------------------------------------------------
# C-7: target_fit_types 검증 테스트
# ---------------------------------------------------------------------------


def test_target_fit_types_slim_rejected() -> None:
    """target_fit_types=["slim"]은 현재 지원하지 않으므로 ValidationError가 발생한다."""
    with pytest.raises(PydanticValidationError):
        Generate3DRequest(target_fit_types=["slim"])


def test_target_fit_types_oversize_rejected() -> None:
    """target_fit_types=["oversize"]은 현재 지원하지 않으므로 ValidationError가 발생한다."""
    with pytest.raises(PydanticValidationError):
        Generate3DRequest(target_fit_types=["oversize"])
