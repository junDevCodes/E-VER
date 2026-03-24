"""2D 이미지 핏 분석 결과 ORM 모델을 정의한다.

ERD v3.3 Post-MVP: image_fit_analyses (Ease 기반 부위별 핏 분석).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ImageFitAnalysis(Base):
    """2D 핏 분석 결과 테이블이다 (사이즈 x 부위별)."""

    __tablename__ = "image_fit_analyses"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("image_fitting_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    garment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garments.id", ondelete="CASCADE"),
        nullable=False,
    )
    garment_size_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garment_sizes.id", ondelete="CASCADE"),
        nullable=False,
    )
    is_wearable: Mapped[bool] = mapped_column(Boolean, nullable=False)
    overall_fit_label: Mapped[str | None] = mapped_column(String(30))
    shoulder_ease_cm: Mapped[float | None] = mapped_column(Float)
    chest_ease_cm: Mapped[float | None] = mapped_column(Float)
    waist_ease_cm: Mapped[float | None] = mapped_column(Float)
    hip_ease_cm: Mapped[float | None] = mapped_column(Float)
    thigh_ease_cm: Mapped[float | None] = mapped_column(Float)
    shoulder_fit_label: Mapped[str | None] = mapped_column(String(30))
    chest_fit_label: Mapped[str | None] = mapped_column(String(30))
    waist_fit_label: Mapped[str | None] = mapped_column(String(30))
    hip_fit_label: Mapped[str | None] = mapped_column(String(30))
    sleeve_length_label: Mapped[str | None] = mapped_column(String(30))
    garment_length_label: Mapped[str | None] = mapped_column(String(30))
    unwearable_reason: Mapped[str | None] = mapped_column(Text)
    prompt: Mapped[str | None] = mapped_column(Text)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    # 관계
    session: Mapped["ImageFittingSession"] = relationship(  # noqa: F821
        back_populates="analyses",
    )
    garment: Mapped["Garment"] = relationship()  # noqa: F821
    garment_size: Mapped["GarmentSize"] = relationship()  # noqa: F821
