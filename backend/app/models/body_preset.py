"""바디 프리셋 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class BodyPreset(Base):
    """바디 프리셋 (12종: 남녀 × 6사이즈) 테이블이다."""

    __tablename__ = "body_presets"
    __table_args__ = (
        UniqueConstraint("gender", "size", name="uq_body_preset"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    # ERD에는 user_id FK 없음 (프리셋은 시스템 공통)
    # TASK 명세에 user_id FK 있으나, ERD 기준으로 생략
    gender: Mapped[str] = mapped_column(String(10), nullable=False)
    size: Mapped[str] = mapped_column(String(10), nullable=False)
    model_url: Mapped[str] = mapped_column(String(500), nullable=False)
    height_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    chest: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    waist: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    hip: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    shoulder_width: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    arm_length: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    inseam: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # TASK 명세의 user_id FK 대신, User 모델에서 body_presets 관계를 설정
    # (ERD 기준 body_presets는 시스템 프리셋이므로 user FK 없음)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
    )
    user: Mapped["User | None"] = relationship(back_populates="body_presets")  # noqa: F821

    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="body_preset",
    )
