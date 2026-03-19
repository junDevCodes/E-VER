"""신체 측정 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class BodyMeasurement(Base):
    """신체 측정 테이블이다.

    ERD v3.2 기준: 11개 치수 (좌우 분리), accuracy_grade 3종,
    measurement_method 4종.
    """

    __tablename__ = "body_measurements"
    __table_args__ = (
        CheckConstraint(
            "measurement_method IN "
            "('silhouette_depth', 'silhouette_bmi', 'keypoint', 'user_input')",
            name="ck_body_measurements_method",
        ),
        CheckConstraint(
            "accuracy_grade IN ('premium', 'standard', 'estimate')",
            name="ck_body_measurements_accuracy_grade",
        ),
        CheckConstraint(
            "confidence_score IS NULL OR "
            "(confidence_score >= 0 AND confidence_score <= 1)",
            name="ck_body_measurements_confidence",
        ),
        CheckConstraint(
            "camera_distance_m IS NULL OR camera_distance_m > 0",
            name="ck_body_measurements_camera_distance",
        ),
        CheckConstraint(
            "measurement_method <> 'silhouette_depth' "
            "OR camera_distance_m IS NOT NULL",
            name="ck_body_measurements_depth_needs_distance",
        ),
        # Composite FK 참조 대상: fitting_sessions에서 (session_id, id) 참조
        UniqueConstraint("session_id", "id", name="uq_body_measurements_session_id"),
    )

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
        default="silhouette_bmi",
    )
    camera_distance_m: Mapped[float | None] = mapped_column(Float)

    # 11개 치수 (ERD v3.2 기준, 좌우 분리 포함)
    shoulder_width_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    chest_circumference_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    waist_circumference_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    hip_circumference_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    height_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    arm_length_left_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    arm_length_right_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    inseam_left_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    inseam_right_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    torso_length_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    neck_to_hip_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))

    # 측정 품질
    accuracy_grade: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="estimate",
    )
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
        foreign_keys=[session_id],
    )
    fit_evaluations: Mapped[list["FitEvaluation"]] = relationship(  # noqa: F821
        back_populates="measurement",
        cascade="all, delete-orphan",
    )
