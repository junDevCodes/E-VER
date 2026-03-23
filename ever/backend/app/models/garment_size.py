"""의류 사이즈별 치수 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class GarmentSize(Base):
    """의류 사이즈별 치수 (정규화 핵심) 테이블이다."""

    __tablename__ = "garment_sizes"
    __table_args__ = (
        UniqueConstraint("garment_id", "size", "fit_type", name="uq_garment_size"),
        # Composite FK 참조 대상: garment_variants에서 (garment_id, garment_size_id) 참조
        UniqueConstraint("garment_id", "id", name="uq_garment_sizes_garment_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    garment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garments.id", ondelete="CASCADE"),
        nullable=False,
    )
    size: Mapped[str] = mapped_column(String(10), nullable=False)
    fit_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="regular",
    )
    shoulder_width_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    chest_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    total_length_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    waist_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    hip_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    sleeve_length_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    inseam_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    rise_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    thigh_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    hem_cm: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))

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
    garment: Mapped["Garment"] = relationship(back_populates="sizes")  # noqa: F821
    variants: Mapped[list["GarmentVariant"]] = relationship(  # noqa: F821
        back_populates="garment_size",
        cascade="all, delete-orphan",
        foreign_keys="[GarmentVariant.garment_size_id]",
    )
    fit_evaluations: Mapped[list["FitEvaluation"]] = relationship(  # noqa: F821
        back_populates="garment_size",
        cascade="all, delete-orphan",
    )
