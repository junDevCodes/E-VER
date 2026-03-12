"""의류 변형 (색상·패턴) ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class GarmentVariant(Base):
    """의류 변형 (색상·패턴·3D 모델) 테이블이다."""

    __tablename__ = "garment_variants"
    __table_args__ = (
        UniqueConstraint(
            "garment_size_id", "color", "pattern", name="uq_variant"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    garment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garments.id", ondelete="CASCADE"),
        nullable=False,
    )
    garment_size_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garment_sizes.id", ondelete="CASCADE"),
        nullable=False,
    )
    color: Mapped[str] = mapped_column(String(50), nullable=False)
    pattern: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="solid",
    )
    model_url: Mapped[str | None] = mapped_column(String(500))
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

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
    garment: Mapped["Garment"] = relationship(back_populates="variants")  # noqa: F821
    garment_size: Mapped["GarmentSize"] = relationship(  # noqa: F821
        back_populates="variants",
    )
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="variant",
    )
