"""내부 generate-3d 요청/상태 추적 스키마를 정의한다."""

from __future__ import annotations

import uuid
from enum import Enum

from pydantic import BaseModel, Field

from app.schemas.garment import AssetStatus


class Generate3DAssetStatus(str, Enum):
    """공개용 generate-3d 상태 4단계이다."""

    PENDING = "pending"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"


class Generate3DRequest(BaseModel):
    """내부 generate-3d 요청 입력이다.

    VTON 전신 이미지가 이미 업로드된 상태에서 3D 생성을 트리거한다.
    """

    pass


class Generate3DStatusResponse(BaseModel):
    """내부 generate-3d 상태 응답이다."""

    garment_id: uuid.UUID
    asset_status: Generate3DAssetStatus
    internal_status: AssetStatus
    model_url: str | None = None
    error_message: str | None = None
    pipeline_retry_count: int = Field(default=0, ge=0)
    status_url: str
