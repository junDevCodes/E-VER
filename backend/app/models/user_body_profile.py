"""사용자 바디 프로필 ORM 모델을 정의한다.

사용자가 저장한 영구 신체 측정 프로필이다.
자동 측정값 또는 사용자 직접 입력값을 프로필로 보관한다.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class UserBodyProfile(Base):
    """사용자 바디 프로필 테이블이다.

    ERD v3.2 기준: 사용자당 복수 프로필, 하나의 기본 프로필.
    모든 치수는 cm, 체중은 kg 단위이다.
    """

    __tablename__ = "user_body_profiles"
    __table_args__ = (
        UniqueConstraint("user_id", "profile_name", name="uq_user_body_profile_name"),
        UniqueConstraint("user_id", "id", name="uq_user_body_profiles_user_id_id"),
        Index("idx_user_body_profiles_user_id", "user_id"),
        CheckConstraint(
            "weight_kg IS NULL OR weight_kg > 0",
            name="ck_user_body_profiles_weight_positive",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    profile_name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        default="기본 프로필",
    )

    # 신체 치수 (모두 nullable — 점진적 입력 허용)
    height_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    weight_kg: Mapped[float | None] = mapped_column(Numeric(5, 1))
    shoulder_width_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    chest_circumference_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    waist_circumference_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    hip_circumference_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    arm_length_left_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    arm_length_right_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    inseam_left_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    inseam_right_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    torso_length_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    neck_to_hip_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))

    is_default: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # 관계
    user: Mapped["User"] = relationship(back_populates="body_profiles")  # noqa: F821
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="body_profile",
    )
