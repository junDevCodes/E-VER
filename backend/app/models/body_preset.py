"""바디 프리셋 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class BodyPreset(Base):
    """바디 프리셋 (representative anchor) 테이블이다.

    ERD v3.2 기준: taxonomy 기반 12종(남녀 × 6 사이즈).
    시스템 공통 프리셋이며, 사용자 FK 없음.
    base_gender + size_band + upper_body_silhouette + torso_or_pelvis_profile
    조합으로 고유 식별.
    """

    __tablename__ = "body_presets"
    __table_args__ = (
        UniqueConstraint(
            "base_gender",
            "size_band",
            "upper_body_silhouette",
            "torso_or_pelvis_profile",
            name="uq_body_preset_taxonomy",
        ),
        CheckConstraint(
            "base_gender IN ('male', 'female')",
            name="ck_body_presets_gender",
        ),
        CheckConstraint(
            "size_band IN ('XS', 'S', 'M', 'L', 'XL', 'XXL')",
            name="ck_body_presets_size_band",
        ),
        CheckConstraint(
            "upper_body_silhouette IN ('narrow', 'balanced', 'broad')",
            name="ck_body_presets_upper_silhouette",
        ),
        CheckConstraint(
            "torso_or_pelvis_profile IN ('tapered', 'balanced', 'full')",
            name="ck_body_presets_torso_profile",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    preset_id: Mapped[str] = mapped_column(
        String(80),
        unique=True,
        nullable=False,
    )
    base_gender: Mapped[str] = mapped_column(String(10), nullable=False)
    size_band: Mapped[str] = mapped_column(String(10), nullable=False)
    upper_body_silhouette: Mapped[str] = mapped_column(String(20), nullable=False)
    torso_or_pelvis_profile: Mapped[str] = mapped_column(String(20), nullable=False)
    model_url: Mapped[str] = mapped_column(String(500), nullable=False)

    # 치수 (ERD v3.2 기준, _cm 접미사 통일)
    height_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    chest_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    waist_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    hip_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    shoulder_width_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    arm_length_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    inseam_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    torso_length_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)
    neck_to_hip_cm: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)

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
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="body_preset",
    )
