"""파이프라인/리깅 도메인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid

from pydantic import BaseModel, Field

from app.schemas.garment import AssetStatus
from app.schemas.generate_3d import Generate3DRequest as SharedGenerate3DRequest
from app.schemas.measurement import MeasurementResult

Generate3DRequest = SharedGenerate3DRequest


class PipelineStatus(BaseModel):
    """의류 파이프라인 상태 응답 모델이다."""

    garment_id: uuid.UUID
    asset_status: AssetStatus
    progress: int = Field(ge=0, le=100)
    message: str = ""


class RigRequest(BaseModel):
    """리깅 요청 모델이다."""

    use_blender: bool = Field(
        default=True,
        description=(
            "True면 Blender 기반 리깅을 시도하고, False면 브라우저 runtime "
            "fallback 경로를 사용한다."
        ),
    )


class RigResponse(BaseModel):
    """리깅 응답 모델이다."""

    status: str
    message: str
    rigged_glb_url: str | None = None


class TrellisJobResult(BaseModel):
    """TRELLIS API 작업 결과 모델이다."""

    job_id: str
    status: str  # completed, failed, timeout
    download_url: str | None = None
    error_message: str | None = None


class Generate3DAcceptedResponse(BaseModel):
    """내부 generate-3d 요청 접수 응답 모델이다."""

    garment_id: uuid.UUID
    asset_status: AssetStatus
    status_url: str
    message: str
    include_measurements: bool
    target_fit_types: list[str]


class TryOnConfig(BaseModel):
    """가상 피팅 설정 입력 모델이다."""

    garment_id: uuid.UUID
    measurement: MeasurementResult | None = None
    physics_enabled: bool = True
    debug_mode: bool = False
