"""내부 generate-3d 요청과 상태 추적 서비스를 제공한다."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.core.paths import resolve_asset_path
from app.models.garment import Garment
from app.models.garment_image import GarmentImage
from app.schemas.garment import AssetStatus
from app.schemas.generate_3d import (
    Generate3DAssetStatus,
    Generate3DRequest,
    Generate3DStatusResponse,
)
from app.services import pipeline as pipeline_service

logger = logging.getLogger(__name__)

_PROCESSING_STATUSES = frozenset(
    {
        AssetStatus.TRELLIS_PENDING.value,
        AssetStatus.TRELLIS_COMPLETE.value,
        AssetStatus.RIGGING_PENDING.value,
        AssetStatus.RIGGING_IN_PROGRESS.value,
        AssetStatus.RIGGING_COMPLETE.value,
    }
)
_FAILED_STATUSES = frozenset(
    {
        AssetStatus.RIGGING_FAILED.value,
        AssetStatus.RIGGING_FALLBACK.value,
    }
)


@dataclass(frozen=True)
class Generate3DImageSources:
    """generate-3d 입력 이미지 경로 묶음이다."""

    front_path: Path
    back_path: Path


@dataclass(frozen=True)
class Generate3DPipelineCommand:
    """백그라운드 generate-3d 파이프라인 실행 명령이다."""

    garment_id: uuid.UUID
    image_path: Path
    category: str
    include_measurements: bool
    target_fit_types: list[str]


def _now() -> datetime:
    """현재 UTC 시각을 반환한다."""
    return datetime.now(timezone.utc)


def is_generate_3d_enabled() -> bool:
    """내부 generate-3d 기능 활성화 여부를 반환한다."""
    return get_settings().internal_generate_3d_enabled


def ensure_generate_3d_enabled() -> None:
    """내부 generate-3d 기능이 비활성화된 경우 404를 발생시킨다."""
    if not is_generate_3d_enabled():
        raise NotFoundError(
            "현재 환경에서는 내부 generate-3d 기능이 비활성화되어 있습니다."
        )


def map_generate_3d_asset_status(
    internal_status: str | AssetStatus,
) -> Generate3DAssetStatus:
    """내부 파이프라인 상태를 공개 4단계 상태로 매핑한다."""
    status = (
        internal_status.value
        if isinstance(internal_status, AssetStatus)
        else internal_status
    )

    if status == AssetStatus.UPLOADED.value:
        return Generate3DAssetStatus.PENDING

    if status in _PROCESSING_STATUSES:
        return Generate3DAssetStatus.PROCESSING

    if status == AssetStatus.READY.value:
        return Generate3DAssetStatus.READY

    if status in _FAILED_STATUSES:
        return Generate3DAssetStatus.FAILED

    return Generate3DAssetStatus.PROCESSING


def _build_status_url(garment_id: uuid.UUID) -> str:
    """상태 추적 URL을 생성한다."""
    return f"/api/v1/garments/{garment_id}/generate-3d/status"


def build_generate_3d_status_response(garment: Garment) -> Generate3DStatusResponse:
    """의류 레코드에서 generate-3d 상태 응답을 생성한다."""
    return Generate3DStatusResponse(
        garment_id=garment.id,
        asset_status=map_generate_3d_asset_status(garment.asset_status),
        internal_status=AssetStatus(garment.asset_status),
        model_url=garment.model_url,
        error_message=garment.asset_error_message,
        pipeline_retry_count=garment.pipeline_retry_count or 0,
        status_url=_build_status_url(garment.id),
    )


async def _get_image_candidates(
    db: AsyncSession,
    garment_id: uuid.UUID,
    *,
    image_type: str,
) -> list[GarmentImage]:
    """지정 타입의 후보 이미지를 우선순위 순으로 반환한다."""
    stmt = (
        select(GarmentImage)
        .where(
            GarmentImage.garment_id == garment_id,
            GarmentImage.image_type == image_type,
        )
        .order_by(
            GarmentImage.is_primary.desc(),
            GarmentImage.sort_order.asc(),
            GarmentImage.created_at.asc(),
        )
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


def _resolve_existing_image_path(image: GarmentImage) -> Path | None:
    """이미지 레코드에서 실제 존재하는 파일 경로를 찾는다."""
    resolved = resolve_asset_path(image.image_url)
    if resolved is None or not resolved.exists():
        return None
    return resolved


async def get_generate_3d_image_sources(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> Generate3DImageSources:
    """generate-3d에 사용할 정면/후면 이미지 경로를 반환한다."""
    front_candidates = await _get_image_candidates(db, garment_id, image_type="front")
    back_candidates = await _get_image_candidates(db, garment_id, image_type="back")

    if not front_candidates or not back_candidates:
        raise ValidationError(
            "generate-3d 요청에는 정면(front) 이미지 1장과 후면(back) 이미지 1장이 모두 필요합니다."
        )

    front_path = next(
        (
            path
            for image in front_candidates
            if (path := _resolve_existing_image_path(image)) is not None
        ),
        None,
    )
    back_path = next(
        (
            path
            for image in back_candidates
            if (path := _resolve_existing_image_path(image)) is not None
        ),
        None,
    )

    if front_path is None or back_path is None:
        raise ConflictError(
            "generate-3d에 사용할 이미지 파일을 찾을 수 없습니다. 업로드 상태를 확인해 주세요."
        )

    return Generate3DImageSources(front_path=front_path, back_path=back_path)


def _ensure_requestable(garment: Garment) -> None:
    """현재 상태에서 generate-3d를 재요청할 수 있는지 검증한다."""
    if garment.asset_status in _PROCESSING_STATUSES:
        raise ConflictError("이미 generate-3d 또는 리깅 파이프라인이 처리 중입니다.")


async def prepare_generate_3d_request(
    db: AsyncSession,
    garment: Garment,
    request: Generate3DRequest,
) -> tuple[Generate3DPipelineCommand, Generate3DStatusResponse]:
    """generate-3d 요청을 검증하고 상태를 processing으로 전환한다."""
    ensure_generate_3d_enabled()
    _ensure_requestable(garment)

    lock = await pipeline_service.get_garment_lock(garment.id)
    if lock.locked():
        raise ConflictError("이미 동일 의류의 generate-3d 파이프라인이 실행 중입니다.")

    sources = await get_generate_3d_image_sources(db, garment.id)

    garment.asset_status = AssetStatus.TRELLIS_PENDING.value
    garment.asset_error_message = None
    garment.updated_at = _now()
    await db.flush()

    command = Generate3DPipelineCommand(
        garment_id=garment.id,
        image_path=sources.front_path,
        category=garment.category or "dress",
        include_measurements=request.include_measurements,
        target_fit_types=list(request.target_fit_types),
    )
    return command, build_generate_3d_status_response(garment)


def start_generate_3d_pipeline(
    garment_id: uuid.UUID,
    *,
    image_path: Path,
    category: str,
    include_measurements: bool,
    target_fit_types: list[str],
) -> None:
    """내부 generate-3d 백그라운드 파이프라인을 시작한다."""
    logger.info(
        "내부 generate-3d 요청 수락: garment_id=%s, include_measurements=%s, target_fit_types=%s",
        garment_id,
        include_measurements,
        ",".join(target_fit_types),
    )
    pipeline_service.start_full_pipeline(
        str(garment_id),
        pipeline_service.build_input_glb_path(str(garment_id)),
        category=category,
        image_path=image_path,
    )


async def get_generate_3d_status(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> Generate3DStatusResponse:
    """의류 기준 generate-3d 상태 응답을 반환한다."""
    ensure_generate_3d_enabled()
    garment = await db.get(Garment, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    return build_generate_3d_status_response(garment)
