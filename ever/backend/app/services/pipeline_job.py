"""파이프라인 작업의 생성, 조회, 상태 갱신을 관리한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.pipeline_job import PipelineJob


async def create_job(
    db: AsyncSession,
    *,
    subject_type: str,
    subject_id: uuid.UUID,
    pipeline_kind: str,
    current_stage: str = "trellis",
    input_manifest: dict | None = None,
) -> PipelineJob:
    """새 파이프라인 작업을 생성한다."""
    job = PipelineJob(
        subject_type=subject_type,
        subject_id=subject_id,
        pipeline_kind=pipeline_kind,
        public_status="pending",
        current_stage=current_stage,
        current_stage_status="pending",
        input_manifest=input_manifest,
    )
    db.add(job)
    await db.flush()
    return job


async def get_job(db: AsyncSession, job_id: uuid.UUID) -> PipelineJob | None:
    """작업 ID로 단건 조회한다."""
    return await db.get(PipelineJob, job_id)


async def list_jobs_for_subject(
    db: AsyncSession,
    subject_type: str,
    subject_id: uuid.UUID,
) -> list[PipelineJob]:
    """특정 subject의 모든 파이프라인 작업을 최신순으로 조회한다."""
    stmt = (
        select(PipelineJob)
        .where(
            PipelineJob.subject_type == subject_type,
            PipelineJob.subject_id == subject_id,
        )
        .order_by(PipelineJob.created_at.desc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def advance_stage(
    db: AsyncSession,
    job_id: uuid.UUID,
    *,
    stage: str,
    stage_status: str = "pending",
    external_task_id: str | None = None,
    external_service_instance_id: str | None = None,
) -> PipelineJob | None:
    """작업의 현재 단계를 전진시킨다."""
    job = await db.get(PipelineJob, job_id)
    if job is None:
        return None

    job.current_stage = stage
    job.current_stage_status = stage_status
    job.public_status = "processing"
    job.external_task_id = external_task_id
    job.external_service_instance_id = external_service_instance_id
    job.updated_at = datetime.now(timezone.utc)
    await db.flush()
    return job


async def update_stage_status(
    db: AsyncSession,
    job_id: uuid.UUID,
    *,
    stage_status: str,
    external_task_id: str | None = None,
    error_detail: str | None = None,
    output_manifest: dict | None = None,
) -> PipelineJob | None:
    """현재 단계의 상태만 갱신한다."""
    job = await db.get(PipelineJob, job_id)
    if job is None:
        return None

    job.current_stage_status = stage_status
    if external_task_id is not None:
        job.external_task_id = external_task_id
    if error_detail is not None:
        job.error_detail = error_detail
    if output_manifest is not None:
        job.output_manifest = output_manifest
    job.updated_at = datetime.now(timezone.utc)

    if stage_status == "failed":
        job.public_status = "failed"
        job.attempt_count += 1
        job.finished_at = datetime.now(timezone.utc)
    await db.flush()
    return job


async def complete_job(
    db: AsyncSession,
    job_id: uuid.UUID,
    *,
    output_manifest: dict | None = None,
) -> PipelineJob | None:
    """작업을 성공 완료로 마무리한다."""
    job = await db.get(PipelineJob, job_id)
    if job is None:
        return None

    job.current_stage_status = "completed"
    job.public_status = "completed"
    job.finished_at = datetime.now(timezone.utc)
    job.updated_at = datetime.now(timezone.utc)
    if output_manifest is not None:
        job.output_manifest = output_manifest
    await db.flush()
    return job


async def fail_job(
    db: AsyncSession,
    job_id: uuid.UUID,
    *,
    error_detail: str,
) -> PipelineJob | None:
    """작업을 실패로 마무리한다."""
    job = await db.get(PipelineJob, job_id)
    if job is None:
        return None

    job.current_stage_status = "failed"
    job.public_status = "failed"
    job.error_detail = error_detail
    job.attempt_count += 1
    job.finished_at = datetime.now(timezone.utc)
    job.updated_at = datetime.now(timezone.utc)
    await db.flush()
    return job
