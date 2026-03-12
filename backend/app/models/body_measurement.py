"""신체 측정 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import DateTime, Float, ForeignKey, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class BodyMeasurement(Base):
    """신체 측정 테이블이다."""

    __tablename__ = "body_measurements"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("fitting_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    measurement_method: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="user_input",
    )
    camera_distance_m: Mapped[float | None] = mapped_column(Float)
    shoulder_width_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    chest_circumference_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    waist_circumference_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    hip_circumference_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    height_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    arm_length_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    inseam_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    measurement_accuracy: Mapped[float | None] = mapped_column(Float)
    confidence_score: Mapped[float | None] = mapped_column(Float)
    depth_model_version: Mapped[str | None] = mapped_column(
        String(50),
        default="v2-metric-small",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    # 관계
    session: Mapped["FittingSession"] = relationship(  # noqa: F821
        back_populates="body_measurements",
    )
