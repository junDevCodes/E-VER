"""파이프라인 도메인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid

from pydantic import BaseModel, Field

from app.schemas.garment import AssetStatus
from app.schemas.generate_3d import Generate3DRequest as SharedGenerate3DRequest

Generate3DRequest = SharedGenerate3DRequest


class PipelineStatus(BaseModel):
    """의류 파이프라인 상태 응답 모델이다."""

    garment_id: uuid.UUID
    asset_status: AssetStatus
    progress: int = Field(ge=0, le=100)
    message: str = ""


class Generate3DAcceptedResponse(BaseModel):
    """내부 generate-3d 요청 접수 응답 모델이다."""

    garment_id: uuid.UUID
    asset_status: AssetStatus
    status_url: str
    message: str
