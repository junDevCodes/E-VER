"""파이프라인 상태 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.database import get_db
from app.schemas.pipeline import PipelineStatus
from app.schemas.pipeline_job import PipelineJobListResponse, PipelineJobResponse
from app.services import garment as garment_service
from app.services import pipeline_job as job_service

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


@router.get("/api/v1/pipeline/jobs/{job_id}", response_model=PipelineJobResponse)
async def get_pipeline_job(
    job_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PipelineJobResponse:
    """파이프라인 작업 단건 상세를 반환한다."""
    job = await job_service.get_job(db, job_id)
    if job is None:
        raise NotFoundError("파이프라인 작업을 찾을 수 없습니다.")
    return PipelineJobResponse.model_validate(job)


@router.get("/api/v1/pipeline/jobs", response_model=PipelineJobListResponse)
async def list_pipeline_jobs(
    db: Annotated[AsyncSession, Depends(get_db)],
    subject_type: str = Query(..., description="garment 또는 fitting_session"),
    subject_id: uuid.UUID = Query(..., description="대상 엔티티 ID"),
) -> PipelineJobListResponse:
    """특정 대상의 파이프라인 작업 목록을 반환한다."""
    jobs = await job_service.list_jobs_for_subject(db, subject_type, subject_id)
    return PipelineJobListResponse(
        items=[PipelineJobResponse.model_validate(j) for j in jobs],
        total=len(jobs),
    )
