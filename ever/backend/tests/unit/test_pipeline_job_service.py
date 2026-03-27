"""pipeline_job 서비스 유닛 테스트."""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.pipeline_job import PipelineJob
from app.services import pipeline_job as job_service


@pytest.mark.asyncio
async def test_create_job(async_session: AsyncSession):
    """pipeline_job을 생성하면 기본값이 올바르게 설정된다."""
    subject_id = uuid.uuid4()
    job = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=subject_id,
        pipeline_kind="catalog_3d",
        current_stage="trellis",
        input_manifest={"image": "test.jpg"},
    )

    assert job.id is not None
    assert job.subject_type == "garment"
    assert job.subject_id == subject_id
    assert job.pipeline_kind == "catalog_3d"
    assert job.public_status == "pending"
    assert job.current_stage == "trellis"
    assert job.current_stage_status == "pending"
    assert job.attempt_count == 0
    assert job.input_manifest == {"image": "test.jpg"}


@pytest.mark.asyncio
async def test_get_job(async_session: AsyncSession):
    """job_id로 단건 조회할 수 있다."""
    job = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=uuid.uuid4(),
        pipeline_kind="catalog_3d",
    )
    fetched = await job_service.get_job(async_session, job.id)
    assert fetched is not None
    assert fetched.id == job.id


@pytest.mark.asyncio
async def test_get_job_not_found(async_session: AsyncSession):
    """존재하지 않는 job_id는 None을 반환한다."""
    result = await job_service.get_job(async_session, uuid.uuid4())
    assert result is None


@pytest.mark.asyncio
async def test_list_jobs_for_subject(async_session: AsyncSession):
    """특정 subject의 작업 목록을 최신순으로 조회한다."""
    subject_id = uuid.uuid4()
    job1 = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=subject_id,
        pipeline_kind="catalog_3d",
    )
    job2 = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=subject_id,
        pipeline_kind="catalog_3d",
    )
    # 다른 subject
    await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=uuid.uuid4(),
        pipeline_kind="catalog_3d",
    )

    jobs = await job_service.list_jobs_for_subject(
        async_session, "garment", subject_id,
    )
    assert len(jobs) == 2
    assert {j.id for j in jobs} == {job1.id, job2.id}


@pytest.mark.asyncio
async def test_advance_stage(async_session: AsyncSession):
    """단계를 전진시키면 stage와 public_status가 갱신된다."""
    job = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=uuid.uuid4(),
        pipeline_kind="catalog_3d",
        current_stage="trellis",
    )

    updated = await job_service.advance_stage(
        async_session, job.id, stage="unirig", stage_status="running",
        external_task_id="ext-123",
    )
    assert updated is not None
    assert updated.current_stage == "unirig"
    assert updated.current_stage_status == "running"
    assert updated.public_status == "processing"
    assert updated.external_task_id == "ext-123"


@pytest.mark.asyncio
async def test_update_stage_status(async_session: AsyncSession):
    """현재 단계의 상태만 갱신할 수 있다."""
    job = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=uuid.uuid4(),
        pipeline_kind="catalog_3d",
    )
    await job_service.advance_stage(
        async_session, job.id, stage="unirig", stage_status="running",
    )

    updated = await job_service.update_stage_status(
        async_session, job.id, stage_status="completed",
        output_manifest={"rigged_path": "/path/to/rigged.glb"},
    )
    assert updated.current_stage_status == "completed"
    assert updated.output_manifest == {"rigged_path": "/path/to/rigged.glb"}


@pytest.mark.asyncio
async def test_update_stage_status_failed(async_session: AsyncSession):
    """실패 상태로 갱신하면 attempt_count가 증가하고 finished_at이 설정된다."""
    job = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=uuid.uuid4(),
        pipeline_kind="catalog_3d",
    )
    updated = await job_service.update_stage_status(
        async_session, job.id,
        stage_status="failed",
        error_detail="UniRig timeout",
    )
    assert updated.current_stage_status == "failed"
    assert updated.public_status == "failed"
    assert updated.attempt_count == 1
    assert updated.finished_at is not None
    assert updated.error_detail == "UniRig timeout"


@pytest.mark.asyncio
async def test_complete_job(async_session: AsyncSession):
    """작업을 성공 완료 처리한다."""
    job = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=uuid.uuid4(),
        pipeline_kind="catalog_3d",
    )
    completed = await job_service.complete_job(
        async_session, job.id,
        output_manifest={"model_url": "/static/rigged/abc.glb"},
    )
    assert completed.public_status == "completed"
    assert completed.current_stage_status == "completed"
    assert completed.finished_at is not None
    assert completed.output_manifest["model_url"] == "/static/rigged/abc.glb"


@pytest.mark.asyncio
async def test_fail_job(async_session: AsyncSession):
    """작업을 실패 처리한다."""
    job = await job_service.create_job(
        async_session,
        subject_type="garment",
        subject_id=uuid.uuid4(),
        pipeline_kind="catalog_3d",
    )
    failed = await job_service.fail_job(
        async_session, job.id, error_detail="Masking fail-closed",
    )
    assert failed.public_status == "failed"
    assert failed.error_detail == "Masking fail-closed"
    assert failed.attempt_count == 1
    assert failed.finished_at is not None
