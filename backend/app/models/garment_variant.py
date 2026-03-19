"""의류 변형 (색상·패턴) ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKeyConstraint,
    ForeignKey,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class GarmentVariant(Base):
    """의류 변형 (색상·패턴·3D 모델) 테이블이다.

    ERD v3.2 기준: Composite FK로 variant이 같은 garment의 size만 참조하도록 강제.
    """

    __tablename__ = "garment_variants"
    __table_args__ = (
        UniqueConstraint(
            "garment_size_id", "color", "pattern", name="uq_variant"
        ),
        # Composite FK 참조 대상: fitting_sessions에서 (garment_id, id) 참조
        UniqueConstraint("garment_id", "id", name="uq_garment_variants_garment_id"),
        # Composite FK: variant이 같은 garment의 size만 참조하도록 강제
        ForeignKeyConstraint(
            ["garment_id", "garment_size_id"],
            ["garment_sizes.garment_id", "garment_sizes.id"],
            name="fk_variants_garment_size_composite",
            ondelete="CASCADE",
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
    garment: Mapped["Garment"] = relationship(  # noqa: F821
        back_populates="variants",
        foreign_keys=[garment_id],
    )
    garment_size: Mapped["GarmentSize"] = relationship(  # noqa: F821
        back_populates="variants",
        foreign_keys=[garment_size_id],
    )
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="variant",
    )
