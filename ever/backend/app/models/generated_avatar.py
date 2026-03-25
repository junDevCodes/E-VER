"""사용자 생성 아바타 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

# PostgreSQL에서는 JSONB, SQLite(테스트)에서는 JSON으로 자동 분기
_JsonVariant = JSON().with_variant(JSONB(), "postgresql")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class GeneratedAvatar(Base):
    """SAM3D로 생성된 사용자별 리깅 아바타이다.

    user_id UNIQUE — 사용자당 1개만 존재한다.
    재생성 시 동일 row를 update한다.
    """

    __tablename__ = "generated_avatars"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_photo_url: Mapped[str] = mapped_column(
        String(500),
        nullable=False,
    )
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="pending",
    )
    method: Mapped[str | None] = mapped_column(String(20), nullable=True)
    shape_params: Mapped[dict | None] = mapped_column(_JsonVariant, nullable=True)
    vertices: Mapped[int | None] = mapped_column(Integer, nullable=True)
    joints: Mapped[int | None] = mapped_column(Integer, nullable=True)
    skinning_verified: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    file_size_kb: Mapped[int | None] = mapped_column(Integer, nullable=True)
    elapsed_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        onupdate=_utcnow,
    )

    # relationships
    user = relationship("User", back_populates="generated_avatar")

    __table_args__ = (
        UniqueConstraint("user_id", name="uq_generated_avatars_user_id"),
        CheckConstraint(
            "status IN ('pending', 'processing', 'ready', 'failed')",
            name="ck_generated_avatars_status",
        ),
        CheckConstraint(
            "method IS NULL OR method IN ('personalized', 'stock')",
            name="ck_generated_avatars_method",
        ),
        CheckConstraint(
            "status <> 'failed' OR error_message IS NOT NULL",
            name="ck_generated_avatars_failed_error",
        ),
    )
