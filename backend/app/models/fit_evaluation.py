"""핏 평가 ORM 모델을 정의한다."""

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
from sqlalchemy import JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class FitEvaluation(Base):
    """핏 평가 테이블이다.

    ERD v3.2 기준: body_measurements와 garment_sizes를 비교하여
    종합 적합도(suitability_pct)와 항목별 차이(diff)를 산출한다.
    측정당 사이즈별 평가 1개만 허용.
    """

    __tablename__ = "fit_evaluations"
    __table_args__ = (
        UniqueConstraint(
            "measurement_id",
            "garment_size_id",
            name="uq_fit_eval_measurement_size",
        ),
        CheckConstraint(
            "fit_type IN ('slim', 'regular', 'oversize')",
            name="ck_fit_evaluations_fit_type",
        ),
        CheckConstraint(
            "suitability_pct >= 0 AND suitability_pct <= 100",
            name="ck_fit_evaluations_suitability_range",
        ),
        CheckConstraint(
            "accuracy_grade IN ('premium', 'standard', 'estimate')",
            name="ck_fit_evaluations_accuracy_grade",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    measurement_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("body_measurements.id", ondelete="CASCADE"),
        nullable=False,
    )
    garment_size_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garment_sizes.id", ondelete="CASCADE"),
        nullable=False,
    )
    fit_type: Mapped[str] = mapped_column(String(20), nullable=False)
    suitability_pct: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy_grade: Mapped[str] = mapped_column(String(20), nullable=False)

    # 항목별 차이 (양수=여유, 음수=타이트)
    shoulder_diff_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    chest_diff_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    waist_diff_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    hip_diff_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))

    # 항목별 상세 평가 (JSON)
    evaluation_details: Mapped[dict | None] = mapped_column(JSON)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    # 관계
    measurement: Mapped["BodyMeasurement"] = relationship(  # noqa: F821
        back_populates="fit_evaluations",
    )
    garment_size: Mapped["GarmentSize"] = relationship(  # noqa: F821
        back_populates="fit_evaluations",
    )
