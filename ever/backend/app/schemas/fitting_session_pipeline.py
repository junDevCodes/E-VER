"""개인화 파이프라인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class PipelineStartResponse(BaseModel):
    """파이프라인 시작 응답."""
    session_id: uuid.UUID
    job_id: uuid.UUID
    public_status: str = "pending"
    status_url: str
    artifacts_url: str
    viewer_token: str | None = None
    retention_expires_at: datetime | None = None


class FitEvaluationSummary(BaseModel):
    """핏 평가 요약."""
    model_config = ConfigDict(from_attributes=True)

    garment_size_id: uuid.UUID
    fit_type: str
    suitability_pct: float
    shoulder_diff_cm: float | None = None
    chest_diff_cm: float | None = None
    waist_diff_cm: float | None = None
    hip_diff_cm: float | None = None


class ArtifactSummary(BaseModel):
    """산출물 요약."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    artifact_key: str
    artifact_type: str
    stage: str
    media_type: str
    file_name: str
    size_bytes: int
    is_primary: bool
    garment_size_id: uuid.UUID | None = None
    download_url: str
    created_at: datetime


class PipelineStatusResponse(BaseModel):
    """파이프라인 상태 응답."""
    session_id: uuid.UUID
    job_id: uuid.UUID | None = None
    public_status: str
    current_stage: str | None = None
    current_stage_status: str | None = None
    error_detail: str | None = None
    measurement_id: uuid.UUID | None = None
    recommended_garment_size_id: uuid.UUID | None = None
    fit_evaluations: list[FitEvaluationSummary] = []
    artifacts: list[ArtifactSummary] = []
    retention_expires_at: datetime | None = None


class ArtifactListResponse(BaseModel):
    """산출물 목록 응답."""
    session_id: uuid.UUID
    items: list[ArtifactSummary]
    total: int
