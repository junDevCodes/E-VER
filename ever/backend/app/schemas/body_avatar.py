"""Body avatar 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class BodyAvatarResponse(BaseModel):
    """Body avatar 생성 응답이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    status: str
    avatar_url: str | None = None
    vertices: int | None = None
    joints: int | None = None
    skinning_verified: bool | None = None
    method: str | None = None
    file_size_kb: float | None = None
    elapsed_seconds: float | None = None
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_avatar(cls, avatar) -> BodyAvatarResponse:
        """GeneratedAvatar ORM 모델에서 응답을 생성한다."""
        metadata = avatar.metadata_json or {}
        return cls(
            id=avatar.id,
            user_id=avatar.user_id,
            status=avatar.status,
            avatar_url=avatar.model_url,
            vertices=metadata.get("vertices"),
            joints=metadata.get("joints"),
            skinning_verified=metadata.get("skinning_verified"),
            method=metadata.get("method"),
            file_size_kb=metadata.get("file_size_kb"),
            elapsed_seconds=metadata.get("elapsed_seconds"),
            error_message=avatar.error_message,
            created_at=avatar.created_at,
            updated_at=avatar.updated_at,
        )
