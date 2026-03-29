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
from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    ServiceUnavailableError,
    ValidationError,
)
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
    }
)

# VTON 전신 이미지를 저장하는 내부 이미지 타입
VTON_IMAGE_TYPE = "vton_fullbody"


@dataclass(frozen=True)
class Generate3DPipelineCommand:
    """백그라운드 generate-3d 파이프라인 실행 명령이다."""

    garment_id: uuid.UUID
    image_path: Path
    category: str = "dress"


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


def ensure_generate_3d_runtime_ready() -> None:
    """generate-3d 런타임이 준비되지 않으면 503을 발생시킨다."""
    if not is_generate_3d_enabled():
        raise NotFoundError(
            "현재 환경에서는 내부 generate-3d 기능이 비활성화되어 있습니다."
        )

    from app.services.trellis import RUNTIME_READY, get_trellis_runtime_state

    state = get_trellis_runtime_state()
    if state != RUNTIME_READY:
        raise ServiceUnavailableError(
            f"3D 생성 서비스가 현재 사용 불가능합니다. (TRELLIS runtime: {state})"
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


async def get_generate_3d_source_image(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> Path:
    """generate-3d에 사용할 VTON 전신 이미지 경로를 반환한다.

    VTON 전신 이미지(vton_fullbody)를 우선 찾고,
    없으면 공개 정면(front) 이미지를 폴백으로 사용한다.
    """
    # 우선: vton_fullbody 내부 이미지
    vton_candidates = await _get_image_candidates(
        db, garment_id, image_type=VTON_IMAGE_TYPE
    )
    if vton_candidates:
        vton_path = next(
            (
                path
                for image in vton_candidates
                if (path := _resolve_existing_image_path(image)) is not None
            ),
            None,
        )
        if vton_path is not None:
            return vton_path

    # 폴백: 공개 front 이미지
    front_candidates = await _get_image_candidates(
        db, garment_id, image_type="front"
    )
    if not front_candidates:
        raise ValidationError(
            "generate-3d 요청에는 VTON 전신 이미지 또는 정면(front) 이미지가 필요합니다."
        )

    front_path = next(
        (
            path
            for image in front_candidates
            if (path := _resolve_existing_image_path(image)) is not None
        ),
        None,
    )

    if front_path is None:
        raise ConflictError(
            "이미지 파일을 찾을 수 없습니다. 업로드 상태를 확인해 주세요."
        )

    return front_path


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
    ensure_generate_3d_runtime_ready()

    _ensure_requestable(garment)

    lock = await pipeline_service.get_garment_lock(garment.id)
    if lock.locked():
        raise ConflictError("이미 동일 의류의 generate-3d 파이프라인이 실행 중입니다.")

    source_image = await get_generate_3d_source_image(db, garment.id)

    garment.asset_status = AssetStatus.TRELLIS_PENDING.value
    garment.asset_error_message = None
    garment.updated_at = _now()
    await db.flush()

    command = Generate3DPipelineCommand(
        garment_id=garment.id,
        image_path=source_image,
        category=garment.category or "dress",
    )
    return command, build_generate_3d_status_response(garment)


def start_generate_3d_pipeline(
    garment_id: uuid.UUID,
    *,
    image_path: Path,
    category: str,
) -> None:
    """내부 generate-3d 백그라운드 파이프라인을 시작한다."""
    logger.info("내부 generate-3d 요청 수락: garment_id=%s", garment_id)
    pipeline_service.start_full_pipeline(
        str(garment_id),
        pipeline_service.build_input_glb_path(str(garment_id)),
        category=category,
        image_path=image_path,
        front_path=image_path,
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
