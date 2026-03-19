"""가상 피팅 및 파이프라인 상태 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

import anyio
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.core.paths import resolve_mesh_path
from app.database import get_db
from app.schemas.garment import PipelineStage
from app.schemas.pipeline import PipelineStatus, TryOnConfig
from app.services import garment as garment_service

router = APIRouter(tags=["pipeline", "tryon"])

DEFAULT_SHOULDER_WIDTH_CM = 44.0
DEFAULT_CHEST_CIRCUMFERENCE_CM = 96.0
DEFAULT_ARM_LENGTH_CM = 58.0


@router.get("/api/v1/pipeline/{garment_id}", response_model=PipelineStatus)
async def get_pipeline_status(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineStatus:
    """의류 에셋 파이프라인 상태를 반환한다."""
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    pipeline_status = garment_service.build_pipeline_status(garment)
    return PipelineStatus.model_validate(pipeline_status)


@router.post("/api/v1/tryon/configure")
async def configure_tryon(
    config: TryOnConfig,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, object]:
    """가상 피팅 파라미터를 구성한다."""
    garment = await garment_service.get_garment(db, config.garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    can_tryon = garment.asset_status in {
        PipelineStage.READY,
        PipelineStage.RIGGING_FALLBACK,
    }
    mesh_url = garment.model_url
    mesh_path = resolve_mesh_path(mesh_url) if mesh_url else None
    if not can_tryon or not mesh_url or mesh_path is None or not await anyio.Path(mesh_path).exists():
        raise ConflictError(
            "사용 가능한 메쉬 파일이 준비된 의류만 피팅 설정을 생성할 수 있습니다."
        )

    garment_scale = {"x": 1.0, "y": 1.0, "z": 1.0}

    if config.measurement is not None:
        shoulder_width_cm = (
            config.measurement.shoulder_width_cm or DEFAULT_SHOULDER_WIDTH_CM
        )
        chest_circumference_cm = (
            config.measurement.chest_circumference_cm or DEFAULT_CHEST_CIRCUMFERENCE_CM
        )
        arm_length_cm = config.measurement.arm_length_cm or DEFAULT_ARM_LENGTH_CM

        garment_scale = {
            "x": round(
                max(0.85, min(1.2, shoulder_width_cm / DEFAULT_SHOULDER_WIDTH_CM)), 3
            ),
            "y": round(max(0.85, min(1.2, arm_length_cm / DEFAULT_ARM_LENGTH_CM)), 3),
            "z": round(
                max(
                    0.85,
                    min(1.2, chest_circumference_cm / DEFAULT_CHEST_CIRCUMFERENCE_CM),
                ),
                3,
            ),
        }

    return {
        "garment_id": config.garment_id,
        "rigged_glb_url": mesh_url,
        "physics_enabled": config.physics_enabled,
        "debug_mode": config.debug_mode,
        "garment_scale": garment_scale,
        "physics_params": {
            "gravity": -9.81,
            "stiffness": 50.0,
            "damping": 0.99,
            "iterations": 5,
        }
        if config.physics_enabled
        else None,
    }
