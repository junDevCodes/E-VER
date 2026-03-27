"""피팅 세션 ORM 모델을 정의한다."""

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
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class FittingSession(Base):
    """피팅 세션 테이블이다.

    ERD v3.4 기준: body_data_consent 동의 필드,
    body_profile_id FK (사용자 저장 프로필 연결),
    measurement_id FK는 body_measurements 생성 후 ALTER TABLE로 추가.
    """

    __tablename__ = "fitting_sessions"
    __table_args__ = (
        CheckConstraint(
            "variant_id IS NULL OR garment_id IS NOT NULL",
            name="ck_fitting_sessions_variant_needs_garment",
        ),
        CheckConstraint(
            "body_data_consent = false OR user_id IS NOT NULL",
            name="ck_fitting_sessions_consent_needs_user",
        ),
        CheckConstraint(
            "body_data_consented_at IS NULL OR body_data_consent = true",
            name="ck_fitting_sessions_consent_at_needs_consent",
        ),
        CheckConstraint(
            "body_profile_id IS NULL OR user_id IS NOT NULL",
            name="ck_fitting_sessions_profile_needs_user",
        ),
        CheckConstraint(
            "depth_distance_m IS NULL OR depth_distance_m > 0",
            name="ck_fitting_sessions_depth_positive",
        ),
        CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0",
            name="ck_fitting_sessions_duration_positive",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    garment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("garments.id", ondelete="SET NULL"),
    )
    variant_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("garment_variants.id", ondelete="SET NULL"),
    )
    body_preset_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("body_presets.id", ondelete="SET NULL"),
    )
    body_profile_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("user_body_profiles.id", ondelete="SET NULL"),
    )
    sdk_config_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("sdk_configs.id", ondelete="SET NULL"),
    )
    # 순환 참조: body_measurements 생성 후 ALTER TABLE로 FK 추가 (use_alter=True)
    measurement_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("body_measurements.id", ondelete="SET NULL", use_alter=True),
    )

    depth_distance_m: Mapped[float | None] = mapped_column(Float)
    duration_seconds: Mapped[int | None] = mapped_column(Integer)
    screenshot_url: Mapped[str | None] = mapped_column(String(500))

    # 개인정보 동의 (ERD v3.2 필수)
    body_data_consent: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )
    body_data_consented_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
    )

    # Phase 8: 개인화 파이프라인
    viewer_token_hash: Mapped[str | None] = mapped_column(String(64))
    retention_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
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
    user: Mapped["User | None"] = relationship(back_populates="fitting_sessions")  # noqa: F821
    garment: Mapped["Garment | None"] = relationship(  # noqa: F821
        back_populates="fitting_sessions",
    )
    variant: Mapped["GarmentVariant | None"] = relationship(  # noqa: F821
        back_populates="fitting_sessions",
    )
    body_preset: Mapped["BodyPreset | None"] = relationship(  # noqa: F821
        back_populates="fitting_sessions",
    )
    body_profile: Mapped["UserBodyProfile | None"] = relationship(  # noqa: F821
        back_populates="fitting_sessions",
    )
    sdk_config: Mapped["SdkConfig | None"] = relationship(  # noqa: F821
        back_populates="fitting_sessions",
    )
    body_measurements: Mapped[list["BodyMeasurement"]] = relationship(  # noqa: F821
        back_populates="session",
        cascade="all, delete-orphan",
        foreign_keys="[BodyMeasurement.session_id]",
    )
    artifacts: Mapped[list["FittingSessionArtifact"]] = relationship(  # noqa: F821
        back_populates="fitting_session",
        cascade="all, delete-orphan",
    )
