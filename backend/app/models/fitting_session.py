"""피팅 세션 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class FittingSession(Base):
    """피팅 세션 테이블이다."""

    __tablename__ = "fitting_sessions"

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
    # 순환 참조: body_measurements 생성 후 FK 추가 필요
    measurement_id: Mapped[uuid.UUID | None] = mapped_column()
    depth_distance_m: Mapped[float | None] = mapped_column(Float)
    duration_seconds: Mapped[int | None] = mapped_column(Integer)
    screenshot_url: Mapped[str | None] = mapped_column(String(500))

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
    body_measurements: Mapped[list["BodyMeasurement"]] = relationship(  # noqa: F821
        back_populates="session",
        cascade="all, delete-orphan",
    )
