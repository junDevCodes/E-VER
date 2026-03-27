"""파이프라인 상태 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.database import get_db
from app.schemas.pipeline import PipelineStatus
from app.services import garment as garment_service

router = APIRouter(tags=["pipeline"])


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
