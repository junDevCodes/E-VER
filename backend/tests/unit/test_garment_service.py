"""의류 서비스 단위 테스트이다."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.garment import Garment
from app.models.schemas import PipelineStage
from app.services import garment as garment_service


@pytest.mark.asyncio
async def test_의류_생성_시_UUID_자동_할당(async_session: AsyncSession) -> None:
    """의류 생성 시 UUID가 자동으로 할당되어야 한다."""
    garment = await garment_service.create_garment(
        async_session,
        name='테스트 셔츠',
        description='UUID 생성 확인',
        image_data=b'fake-image-data',
        original_filename='shirt.webp',
    )

    assert isinstance(garment.id, uuid.UUID)
    assert garment.original_image_url == f'/static/uploads/{garment.id.hex}.webp'
    assert garment.stage == PipelineStage.UPLOADED


@pytest.mark.asyncio
async def test_의류_목록_최신순_정렬(async_session: AsyncSession) -> None:
    """의류 목록이 생성일 최신순으로 정렬되어야 한다."""
    now = datetime.now(timezone.utc)
    older_garment = Garment(
        name='오래된 의류',
        description='먼저 생성된 의류',
        stage=PipelineStage.UPLOADED,
        created_at=now - timedelta(days=1),
        updated_at=now - timedelta(days=1),
    )
    newer_garment = Garment(
        name='최신 의류',
        description='나중에 생성된 의류',
        stage=PipelineStage.READY,
        created_at=now,
        updated_at=now,
    )
    async_session.add_all([older_garment, newer_garment])
    await async_session.flush()

    garments = await garment_service.list_garments(async_session)

    garment_names = [garment.name for garment in garments]

    assert '최신 의류' in garment_names
    assert '오래된 의류' in garment_names
    assert garment_names.index('최신 의류') < garment_names.index('오래된 의류')


@pytest.mark.asyncio
async def test_존재하지_않는_의류_조회_시_None_반환(async_session: AsyncSession) -> None:
    """없는 의류를 조회하면 None을 반환해야 한다."""
    garment = await garment_service.get_garment(async_session, uuid.uuid4())

    assert garment is None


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
