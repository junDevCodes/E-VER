"""의류 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Garment(Base):
    """의류 테이블이다.

    ERD v3.2 기준: brand_id NOT NULL, category NOT NULL + CHECK 5종,
    asset_status CHECK 4종. 레거시 필드(original_image_url 등) 삭제됨.
    """

    __tablename__ = "garments"
    __table_args__ = (
        CheckConstraint(
            "category IN ('top', 'bottom', 'dress', 'outer', 'accessory')",
            name="ck_garments_category",
        ),
        CheckConstraint(
            "asset_status IN ("
            "'uploaded', 'trellis_pending', 'trellis_complete', "
            "'rigging_pending', 'rigging_in_progress', 'rigging_complete', "
            "'rigging_failed', 'rigging_fallback', 'ready')",
            name="ck_garments_asset_status",
        ),
        CheckConstraint(
            "price IS NULL OR price >= 0",
            name="ck_garments_price_positive",
        ),
        CheckConstraint(
            "asset_status NOT IN ('rigging_failed', 'rigging_fallback') "
            "OR asset_error_message IS NOT NULL",
            name="ck_garments_failed_has_error",
        ),
        CheckConstraint(
            "occlusion_hint IS NULL OR occlusion_hint IN ("
            "'none', 'upper_body', 'hooded_outer', 'headwear', 'accessory'"
            ")",
            name="ck_garments_occlusion_hint",
        ),
        CheckConstraint(
            "pipeline_mode IN ('legacy_split', 'fullbody_uppermask')",
            name="ck_garments_pipeline_mode",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    brand_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("brands.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(50), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    material: Mapped[str | None] = mapped_column(String(100))
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    external_url: Mapped[str | None] = mapped_column(String(500))
    occlusion_hint: Mapped[str | None] = mapped_column(String(30))
    thumbnail_url: Mapped[str | None] = mapped_column(String(500))
    model_url: Mapped[str | None] = mapped_column(String(500))

    asset_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="uploaded",
    )
    asset_error_message: Mapped[str | None] = mapped_column(Text)
    pipeline_mode: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="legacy_split",
        server_default="legacy_split",
    )
    pipeline_retry_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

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
    brand: Mapped["Brand"] = relationship(back_populates="garments")  # noqa: F821
    images: Mapped[list["GarmentImage"]] = relationship(  # noqa: F821
        back_populates="garment",
        cascade="all, delete-orphan",
    )
    sizes: Mapped[list["GarmentSize"]] = relationship(  # noqa: F821
        back_populates="garment",
        cascade="all, delete-orphan",
    )
    variants: Mapped[list["GarmentVariant"]] = relationship(  # noqa: F821
        back_populates="garment",
        cascade="all, delete-orphan",
        foreign_keys="[GarmentVariant.garment_id]",
    )
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="garment",
    )
    tags: Mapped[list["Tag"]] = relationship(  # noqa: F821
        secondary="garment_tags",
        back_populates="garments",
    )
    favorited_by_users: Mapped[list["User"]] = relationship(  # noqa: F821
        secondary="favorites",
        back_populates="favorite_garments",
    )
