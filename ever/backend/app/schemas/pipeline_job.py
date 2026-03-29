"""파이프라인 작업 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict


class SubjectType(str, Enum):
    GARMENT = "garment"
    FITTING_SESSION = "fitting_session"


class PipelineKind(str, Enum):
    CATALOG_3D = "catalog_3d"
    PERSONAL_VTON = "personal_vton"


class PipelineStageEnum(str, Enum):
    VTON = "vton"
    TRELLIS = "trellis"
    UNIRIG = "unirig"
    MASKING = "masking"


class StageStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class PipelineJobResponse(BaseModel):
    """파이프라인 작업 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    subject_type: str
    subject_id: uuid.UUID
    pipeline_kind: str
    public_status: str
    current_stage: str
    current_stage_status: str
    external_task_id: str | None = None
    attempt_count: int = 0
    input_manifest: dict[str, Any] | None = None
    output_manifest: dict[str, Any] | None = None
    error_detail: str | None = None
    created_at: datetime
    updated_at: datetime
    finished_at: datetime | None = None


class PipelineJobListResponse(BaseModel):
    """파이프라인 작업 목록 응답 모델이다."""

    items: list[PipelineJobResponse]
    total: int
