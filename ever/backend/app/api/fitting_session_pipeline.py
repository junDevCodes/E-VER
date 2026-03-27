"""개인화 파이프라인 API 엔드포인트를 제공한다.

기존 garment 파이프라인과 완전 분리된 private 엔드포인트이다.
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Header, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, NotFoundError, ServiceUnavailableError
from app.database import get_db
from app.models.fitting_session import FittingSession
from app.models.fit_evaluation import FitEvaluation
from app.models.pipeline_job import PipelineJob
from app.schemas.fitting_session_pipeline import (
    ArtifactListResponse,
    ArtifactSummary,
    FitEvaluationSummary,
    PipelineStartResponse,
    PipelineStatusResponse,
)
from app.services import fitting_session_artifact as artifact_service
from app.services import fitting_session_pipeline as pipeline_svc
from app.services import pipeline_job as job_service

router = APIRouter(
    prefix="/api/v1/fitting-sessions",
    tags=["fitting-session-pipeline"],
)


def _artifact_download_url(session_id: uuid.UUID, artifact_id: uuid.UUID) -> str:
    return f"/api/v1/fitting-sessions/{session_id}/artifacts/{artifact_id}"


async def _verify_session_access(
    db: AsyncSession,
    session_id: uuid.UUID,
    viewer_token: str | None = None,
) -> FittingSession:
    """세션 접근 권한을 확인한다."""
    session = await db.get(FittingSession, session_id)
    if session is None:
        raise NotFoundError("세션을 찾을 수 없습니다.")

    # guest viewer token 검증
    if session.user_id is None and session.viewer_token_hash:
        if not viewer_token:
            raise ForbiddenError("접근 토큰이 필요합니다.")
        if not pipeline_svc.verify_viewer_token(viewer_token, session.viewer_token_hash):
            raise ForbiddenError("접근 토큰이 유효하지 않습니다.")

    return session


def _check_retention(session: FittingSession) -> None:
    """retention 만료 여부를 확인한다."""
    if session.retention_expires_at and session.retention_expires_at < datetime.now(timezone.utc):
        raise NotFoundError("세션 데이터가 만료되었습니다.")


@router.post("/{session_id}/pipeline/start", response_model=PipelineStartResponse, status_code=202)
async def start_personal_pipeline(
    session_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    person_image: UploadFile = File(...),
    height_cm: float = Form(...),
    weight_kg: float = Form(...),
    gender: str = Form(...),
    operation: str = Form("replace"),
    target_garment_size_ids: str = Form("[]"),
    primary_garment_size_id: uuid.UUID | None = Form(None),
):
    """개인화 파이프라인을 시작한다."""
    settings = get_settings()
    if not settings.personal_vton_pipeline_enabled:
        raise ServiceUnavailableError("개인화 파이프라인이 비활성화되어 있습니다.")

    session = await db.get(FittingSession, session_id)
    if session is None:
        raise NotFoundError("세션을 찾을 수 없습니다.")

    if session.garment_id is None:
        raise NotFoundError("세션에 연결된 의류가 없습니다.")

    # target size ids 파싱
    try:
        target_ids = [uuid.UUID(s) for s in json.loads(target_garment_size_ids)] if target_garment_size_ids != "[]" else None
    except Exception:
        target_ids = None

    # guest viewer token 발급
    viewer_token = None
    if session.user_id is None and not session.viewer_token_hash:
        token, token_hash = pipeline_svc.generate_viewer_token()
        session.viewer_token_hash = token_hash
        viewer_token = token

    # retention 설정
    if session.user_id is None or not session.body_data_consent:
        session.retention_expires_at = datetime.now(timezone.utc) + timedelta(
            hours=settings.fitting_session_retention_hours,
        )

    await db.flush()

    # 파이프라인 백그라운드 시작
    image_bytes = await person_image.read()
    pipeline_svc.start_personal_pipeline(
        session_id,
        image_bytes,
        height_cm=height_cm,
        weight_kg=weight_kg,
        gender=gender,
        target_garment_size_ids=target_ids,
        primary_garment_size_id=primary_garment_size_id,
    )

    return PipelineStartResponse(
        session_id=session_id,
        job_id=uuid.uuid4(),  # placeholder — 실제 job_id는 status에서 조회
        public_status="pending",
        status_url=f"/api/v1/fitting-sessions/{session_id}/pipeline/status",
        artifacts_url=f"/api/v1/fitting-sessions/{session_id}/artifacts",
        viewer_token=viewer_token,
        retention_expires_at=session.retention_expires_at,
    )


@router.get("/{session_id}/pipeline/status", response_model=PipelineStatusResponse)
async def get_pipeline_status(
    session_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    x_fitting_viewer_token: str | None = Header(None),
):
    """개인화 파이프라인 상태를 폴링한다."""
    session = await _verify_session_access(db, session_id, x_fitting_viewer_token)
    _check_retention(session)

    # 최신 pipeline_job 조회
    jobs = await job_service.list_jobs_for_subject(db, "fitting_session", session_id)
    latest_job = jobs[0] if jobs else None

    # fit evaluations 조회
    fit_evals: list[FitEvaluationSummary] = []
    if latest_job and latest_job.output_manifest:
        meas_id = latest_job.output_manifest.get("measurement_id")
        if meas_id:
            stmt = select(FitEvaluation).where(
                FitEvaluation.measurement_id == uuid.UUID(meas_id)
            )
            result = await db.execute(stmt)
            for ev in result.scalars().all():
                fit_evals.append(FitEvaluationSummary.model_validate(ev))

    # artifacts 조회
    artifacts_raw = await artifact_service.list_artifacts(db, session_id)
    artifacts = [
        ArtifactSummary(
            id=a.id,
            artifact_key=a.artifact_key,
            artifact_type=a.artifact_type,
            stage=a.stage,
            media_type=a.media_type,
            file_name=a.file_name,
            size_bytes=a.size_bytes,
            is_primary=a.is_primary,
            garment_size_id=a.garment_size_id,
            download_url=_artifact_download_url(session_id, a.id),
            created_at=a.created_at,
        )
        for a in artifacts_raw
    ]

    recommended_id = None
    if latest_job and latest_job.output_manifest:
        rid = latest_job.output_manifest.get("recommended_size_id")
        if rid:
            recommended_id = uuid.UUID(rid)

    return PipelineStatusResponse(
        session_id=session_id,
        job_id=latest_job.id if latest_job else None,
        public_status=latest_job.public_status if latest_job else "none",
        current_stage=latest_job.current_stage if latest_job else None,
        current_stage_status=latest_job.current_stage_status if latest_job else None,
        error_detail=latest_job.error_detail if latest_job else None,
        measurement_id=uuid.UUID(latest_job.output_manifest["measurement_id"]) if latest_job and latest_job.output_manifest and latest_job.output_manifest.get("measurement_id") else None,
        recommended_garment_size_id=recommended_id,
        fit_evaluations=fit_evals,
        artifacts=artifacts,
        retention_expires_at=session.retention_expires_at,
    )


@router.get("/{session_id}/artifacts", response_model=ArtifactListResponse)
async def list_artifacts(
    session_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    x_fitting_viewer_token: str | None = Header(None),
):
    """개인화 산출물 목록을 반환한다."""
    session = await _verify_session_access(db, session_id, x_fitting_viewer_token)
    _check_retention(session)

    artifacts_raw = await artifact_service.list_artifacts(db, session_id)
    items = [
        ArtifactSummary(
            id=a.id,
            artifact_key=a.artifact_key,
            artifact_type=a.artifact_type,
            stage=a.stage,
            media_type=a.media_type,
            file_name=a.file_name,
            size_bytes=a.size_bytes,
            is_primary=a.is_primary,
            garment_size_id=a.garment_size_id,
            download_url=_artifact_download_url(session_id, a.id),
            created_at=a.created_at,
        )
        for a in artifacts_raw
    ]

    return ArtifactListResponse(
        session_id=session_id,
        items=items,
        total=len(items),
    )


@router.get("/{session_id}/artifacts/{artifact_id}")
async def download_artifact(
    session_id: uuid.UUID,
    artifact_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    x_fitting_viewer_token: str | None = Header(None),
):
    """private 산출물을 다운로드한다."""
    session = await _verify_session_access(db, session_id, x_fitting_viewer_token)
    _check_retention(session)

    artifact = await artifact_service.get_by_id(db, artifact_id)
    if artifact is None or artifact.fitting_session_id != session_id:
        raise NotFoundError("산출물을 찾을 수 없습니다.")

    file_path = artifact_service.resolve_artifact_path(artifact)
    if file_path is None:
        raise NotFoundError("파일이 존재하지 않습니다.")

    return FileResponse(
        str(file_path),
        media_type=artifact.media_type,
        filename=artifact.file_name,
        headers={"Cache-Control": "no-store"},
    )
