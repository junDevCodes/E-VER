"""의류 서비스 단위 테스트이다."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.garment import Garment
from app.schemas.garment import PipelineStage
from app.services import garment as garment_service


@pytest.mark.asyncio
async def test_의류_생성_시_UUID_자동_할당(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """의류 생성 시 UUID가 자동으로 할당되어야 한다."""
    garment = await garment_service.create_garment(
        async_session,
        name='테스트 셔츠',
        occlusion_hint='upper_body',
        description='UUID 생성 확인',
        brand_id=test_brand.id,
        image_data=b'fake-image-data',
        original_filename='shirt.webp',
    )

    assert isinstance(garment.id, uuid.UUID)
    assert garment.thumbnail_url == f'/static/uploads/{garment.id.hex}.webp'
    assert garment.occlusion_hint == 'upper_body'
    assert garment.asset_status == PipelineStage.UPLOADED


@pytest.mark.asyncio
async def test_의류_목록_최신순_정렬(async_session: AsyncSession) -> None:
    """의류 목록이 생성일 최신순으로 정렬되어야 한다."""
    now = datetime.now(timezone.utc)
    older_garment = Garment(
        name='오래된 의류',
        description='먼저 생성된 의류',
        brand_id=uuid.uuid4(),
        category='top',
        asset_status=PipelineStage.UPLOADED,
        created_at=now - timedelta(days=1),
        updated_at=now - timedelta(days=1),
    )
    newer_garment = Garment(
        name='최신 의류',
        description='나중에 생성된 의류',
        brand_id=uuid.uuid4(),
        category='top',
        asset_status=PipelineStage.READY,
        created_at=now,
        updated_at=now,
    )
    async_session.add_all([older_garment, newer_garment])
    await async_session.flush()

    garments, total = await garment_service.list_garments(async_session)

    garment_names = [garment.name for garment in garments]

    assert '최신 의류' in garment_names
    assert '오래된 의류' in garment_names
    assert garment_names.index('최신 의류') < garment_names.index('오래된 의류')
    assert total >= 2


@pytest.mark.asyncio
async def test_존재하지_않는_의류_조회_시_None_반환(async_session: AsyncSession) -> None:
    """없는 의류를 조회하면 None을 반환해야 한다."""
    garment = await garment_service.get_garment(async_session, uuid.uuid4())

    assert garment is None


@pytest.mark.asyncio
async def test_의류_수정_시_지정_필드만_갱신(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """의류 수정 시 전달된 필드만 갱신되고 나머지는 유지되어야 한다."""
    garment = await garment_service.create_garment(
        async_session,
        name="수정 전 이름",
        description="수정 전 설명",
        category="top",
        brand_id=test_brand.id,
        material="cotton",
    )
    original_material = garment.material

    updated = await garment_service.update_garment(
        async_session,
        garment.id,
        name="수정 후 이름",
    )

    assert updated is not None
    assert updated.name == "수정 후 이름"
    assert updated.description == "수정 전 설명"
    assert updated.material == original_material


@pytest.mark.asyncio
async def test_존재하지_않는_의류_수정_시_None_반환(async_session: AsyncSession) -> None:
    """없는 의류를 수정하면 None을 반환해야 한다."""
    result = await garment_service.update_garment(
        async_session,
        uuid.uuid4(),
        name="없는 상품",
    )

    assert result is None


@pytest.mark.asyncio
async def test_의류_삭제_성공(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """존재하는 의류를 삭제하면 True를 반환하고 DB에서 제거되어야 한다."""
    garment = await garment_service.create_garment(
        async_session,
        name="삭제 대상",
        description="삭제될 의류",
        category="top",
        brand_id=test_brand.id,
    )
    garment_id = garment.id

    result = await garment_service.delete_garment(async_session, garment_id)

    assert result is True

    deleted = await garment_service.get_garment(async_session, garment_id)
    assert deleted is None


@pytest.mark.asyncio
async def test_존재하지_않는_의류_삭제_시_False_반환(async_session: AsyncSession) -> None:
    """없는 의류를 삭제하면 False를 반환해야 한다."""
    result = await garment_service.delete_garment(async_session, uuid.uuid4())

    assert result is False


@pytest.mark.asyncio
async def test_수정_불가_필드는_무시됨(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """brand_id, asset_status 등 수정 대상이 아닌 필드는 무시되어야 한다."""
    garment = await garment_service.create_garment(
        async_session,
        name="필드 제한 테스트",
        description="테스트",
        category="top",
        brand_id=test_brand.id,
    )
    original_brand_id = garment.brand_id

    updated = await garment_service.update_garment(
        async_session,
        garment.id,
        brand_id=uuid.uuid4(),
        asset_status="ready",
        name="변경된 이름",
    )

    assert updated is not None
    assert updated.name == "변경된 이름"
    assert updated.brand_id == original_brand_id
    assert updated.asset_status == PipelineStage.UPLOADED


@pytest.mark.asyncio
async def test_brand_id_없이_의류_생성_시_검증_에러(
    async_session: AsyncSession,
) -> None:
    """명시적 brand_id 없이 의류를 생성하면 검증 에러가 발생해야 한다."""
    with pytest.raises(ValueError, match="brand_id를 지정해야 합니다."):
        await garment_service.create_garment(
            async_session,
            name="브랜드 없는 의류",
            description="테스트",
            category="top",
        )


@pytest.mark.asyncio
async def test_샘플_기본_브랜드는_기존_브랜드를_재사용하지_않는다(
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """샘플 기본 브랜드는 기존 운영 브랜드와 분리되어야 한다."""
    default_brand = await garment_service.ensure_default_brand(async_session)

    assert default_brand.id != test_brand.id
    assert default_brand.name == garment_service.DEFAULT_BRAND_NAME
    assert default_brand.contact_email == garment_service.DEFAULT_BRAND_CONTACT_EMAIL


def test_파이프라인_단계_순서_검증() -> None:
    """파이프라인 진행률이 단계 순서에 맞게 증가해야 한다."""
    ordered_stages = [
        PipelineStage.UPLOADED,
        PipelineStage.TRELLIS_PENDING,
        PipelineStage.TRELLIS_COMPLETE,
        PipelineStage.RIGGING_PENDING,
        PipelineStage.RIGGING_IN_PROGRESS,
        PipelineStage.RIGGING_COMPLETE,
        PipelineStage.READY,
    ]

    progresses = [garment_service.PIPELINE_PROGRESS[stage] for stage in ordered_stages]

    assert progresses == sorted(progresses)
    assert garment_service.PIPELINE_PROGRESS[PipelineStage.READY] == 100
    assert garment_service.PIPELINE_PROGRESS[PipelineStage.RIGGING_FAILED] == 100


@pytest.mark.asyncio
async def test_create_garment_images_ignores_internal_for_sort_order(
    async_session: AsyncSession,
    test_brand: Brand,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """internal vton_fullbody 이미지가 있어도 source 이미지의 sort_order/is_primary에 영향 없어야 한다."""
    from app.models.garment_image import GarmentImage

    monkeypatch.setattr("app.services.garment.UPLOAD_DIR", tmp_path)

    garment = await garment_service.create_garment(
        async_session,
        name="sort_order 테스트",
        description="테스트용",
        category="top",
        brand_id=test_brand.id,
    )

    # internal vton_fullbody 행을 직접 추가
    vton_row = GarmentImage(
        garment_id=garment.id,
        image_url=f"/static/uploads/{garment.id}_vton_fullbody.png",
        image_type="vton_fullbody",
        sort_order=9000,
        is_primary=False,
    )
    async_session.add(vton_row)
    await async_session.flush()

    # source front 이미지 추가
    images = await garment_service.create_garment_images(
        async_session,
        garment.id,
        "front",
        [("/static/uploads/front_test.png", "front_test.png")],
    )
    await async_session.flush()

    # internal row가 있어도 첫 source 이미지의 sort_order=0, is_primary=True
    assert len(images) == 1
    assert images[0].sort_order == 0
    assert images[0].is_primary is True
