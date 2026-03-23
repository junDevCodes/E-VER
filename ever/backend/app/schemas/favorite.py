"""즐겨찾기 Pydantic 스키마를 정의한다."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class FavoriteCreate(BaseModel):
    """즐겨찾기 추가 요청 스키마."""

    garment_id: UUID


class FavoriteResponse(BaseModel):
    """즐겨찾기 응답 스키마."""

    model_config = ConfigDict(from_attributes=True)

    garment_id: UUID
    created_at: datetime


class FavoriteListResponse(BaseModel):
    """즐겨찾기 목록 응답 스키마."""

    items: list[FavoriteResponse]
    total: int
    page: int
    per_page: int
