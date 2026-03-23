"""에셋 업로드 관련 스키마를 정의한다."""

from __future__ import annotations

from datetime import datetime
from enum import Enum

from pydantic import BaseModel


class AssetCategory(str, Enum):
    """공용 업로드 에셋 카테고리다."""

    GARMENT = "garment"
    BODY_PRESET = "body_preset"
    THUMBNAIL = "thumbnail"


class PublicAssetUploadResponse(BaseModel):
    """공용 에셋 업로드 응답 모델이다."""

    asset_url: str
    file_size: int
    format: str
    uploaded_at: datetime
