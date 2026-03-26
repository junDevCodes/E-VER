"""내부 에셋 랩 스키마를 정의한다.

저장용 모델(status.json)과 API 응답용 모델을 모두 포함한다.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, Field


# ── Enum ──────────────────────────────────────────────────────


class InternalLabJobType(str, Enum):
    GARMENT = "garment"
    AVATAR = "avatar"


class InternalLabJobStatusValue(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    PARTIAL = "partial"
    FAILED = "failed"


class InternalLabStageStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"


# ── 옵션 모델 (요청 파라미터) ─────────────────────────────────


class FluxTposeOptions(BaseModel):
    guidance: float = Field(2.5, ge=0.0, le=20.0)
    num_steps: int = Field(8, ge=1, le=100)
    seed: int = Field(42, ge=0, le=2_147_483_647)
    out_w: int = Field(1536, ge=256, le=4096)
    out_h: int = Field(1024, ge=256, le=4096)


class TrellisOptions(BaseModel):
    seed: int = Field(0, ge=0, le=2_147_483_647)
    randomize_seed: bool = True
    steps: int = Field(12, ge=1, le=100)
    ss_guidance: float = Field(7.5, ge=0.0, le=20.0)
    slat_guidance: float = Field(7.5, ge=0.0, le=20.0)
    tex_guidance: float = Field(1.0, ge=0.0, le=20.0)
    decimation_target: int = Field(300_000, ge=1000, le=1_000_000)
    texture_size: int = Field(2048, ge=256, le=4096)


class RiggingOptions(BaseModel):
    enabled: bool = False
    category: Literal["top", "bottom", "dress", "outer", "accessory"] = "dress"
    target_faces: int = Field(5000, ge=100, le=100_000)


# ── 요청 모델 ────────────────────────────────────────────────


class InternalGarmentJobCreate(BaseModel):
    flux: FluxTposeOptions = Field(default_factory=FluxTposeOptions)
    trellis: TrellisOptions = Field(default_factory=TrellisOptions)
    rigging: RiggingOptions = Field(default_factory=RiggingOptions)


class InternalAvatarJobCreate(BaseModel):
    pass


# ── 저장용 레코드 (status.json) ───────────────────────────────


class InternalLabArtifactRecord(BaseModel):
    key: str
    label: str
    relative_path: str
    media_type: str
    file_name: str
    size_bytes: int


class InternalLabStageRecord(BaseModel):
    key: str
    label: str
    status: InternalLabStageStatus = InternalLabStageStatus.PENDING
    message: str = ""
    started_at: datetime | None = None
    completed_at: datetime | None = None


class InternalLabJobRecord(BaseModel):
    schema_version: int = 1
    job_id: uuid.UUID
    job_type: InternalLabJobType
    status: InternalLabJobStatusValue = InternalLabJobStatusValue.QUEUED
    active_stage: str | None = None
    progress_percent: int = 0
    message: str = ""
    created_at: datetime
    updated_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    heartbeat_at: datetime | None = None
    runner_pid: int | None = None
    active_stage_started_at: datetime | None = None
    error_code: str | None = None
    error_detail: str | None = None
    workspace_path: str
    request_context: dict[str, Any] = Field(default_factory=dict)
    stages: list[InternalLabStageRecord] = Field(default_factory=list)
    artifacts: dict[str, InternalLabArtifactRecord] = Field(default_factory=dict)
    result_metadata: dict[str, Any] = Field(default_factory=dict)


# ── API 응답 모델 ────────────────────────────────────────────


class InternalLabArtifactView(BaseModel):
    key: str
    label: str
    media_type: str
    file_name: str
    size_bytes: int
    endpoint_path: str


class InternalLabJobStatusResponse(BaseModel):
    schema_version: int
    job_id: uuid.UUID
    job_type: InternalLabJobType
    status: InternalLabJobStatusValue
    active_stage: str | None = None
    progress_percent: int = 0
    message: str = ""
    created_at: datetime
    updated_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    heartbeat_at: datetime | None = None
    runner_pid: int | None = None
    active_stage_started_at: datetime | None = None
    error_code: str | None = None
    error_detail: str | None = None
    workspace_path: str
    request_context: dict[str, Any] = Field(default_factory=dict)
    stages: list[InternalLabStageRecord] = Field(default_factory=list)
    artifacts: dict[str, InternalLabArtifactView] = Field(default_factory=dict)
    result_metadata: dict[str, Any] = Field(default_factory=dict)


class InternalLabJobAcceptedResponse(BaseModel):
    job_id: uuid.UUID
    status: InternalLabJobStatusValue
    status_endpoint: str


# ── 런타임 응답 모델 ─────────────────────────────────────────


class InternalRuntimeServiceStatus(BaseModel):
    configured: bool
    label: str
    timeout_seconds: int | None = None


class InternalBlenderRuntimeStatus(BaseModel):
    available: bool
    label: str


class InternalAssetLabRuntimeResponse(BaseModel):
    enabled: bool
    garment_quick_generate_available: bool
    garment_auto_rigging_available: bool
    avatar_generate_available: bool
    flux_tpose: InternalRuntimeServiceStatus
    trellis: InternalRuntimeServiceStatus
    sam3d: InternalRuntimeServiceStatus
    blender: InternalBlenderRuntimeStatus
