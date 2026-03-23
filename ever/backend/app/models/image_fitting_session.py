"""2D 이미지 피팅 세션 ORM 모델을 정의한다.

ERD v3.3 Post-MVP: image_fitting_sessions (3D fitting_sessions와 분리).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ImageFittingSession(Base):
    """2D 이미지 피팅 세션 테이블이다."""

    __tablename__ = "image_fitting_sessions"
    __table_args__ = (
        UniqueConstraint("id", "garment_id", name="uq_img_fit_session_garment"),
        CheckConstraint(
            "status IN ('pending', 'analyzing', 'generating', 'completed', 'failed')",
            name="ck_img_fit_session_status",
        ),
        CheckConstraint(
            "accuracy_grade IS NULL OR accuracy_grade IN ('premium', 'standard', 'estimate')",
            name="ck_img_fit_session_accuracy",
        ),
        CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0",
            name="ck_img_fit_session_duration",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
    )
    garment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garments.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pending",
    )
    height_cm: Mapped[float] = mapped_column(Float, nullable=False)
    weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    gender: Mapped[str] = mapped_column(String(10), nullable=False)
    operation: Mapped[str] = mapped_column(
        String(20), nullable=False, default="replace",
    )
    measurement_method: Mapped[str | None] = mapped_column(String(30))
    accuracy_grade: Mapped[str | None] = mapped_column(String(20))
    recommended_size: Mapped[str | None] = mapped_column(String(10))
    recommended_score: Mapped[float | None] = mapped_column(Float)
    prompt: Mapped[str | None] = mapped_column(Text)
    generated_image_url: Mapped[str | None] = mapped_column(String(500))
    colab_task_id: Mapped[str | None] = mapped_column(String(100))
    error_message: Mapped[str | None] = mapped_column(Text)
    duration_seconds: Mapped[int | None] = mapped_column(Integer)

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
    user: Mapped["User | None"] = relationship()  # noqa: F821
    garment: Mapped["Garment"] = relationship()  # noqa: F821
    analyses: Mapped[list["ImageFitAnalysis"]] = relationship(  # noqa: F821
        back_populates="session",
        cascade="all, delete-orphan",
    )
