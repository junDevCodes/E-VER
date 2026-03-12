"""의류 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Garment(Base):
    """의류 테이블이다.

    ERD의 garments 테이블을 기반으로 하되,
    기존 API 호환을 위한 필드(original_image_url, glb_url, rigged_glb_url)를 포함한다.
    """

    __tablename__ = "garments"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    # ERD: NOT NULL, 현재 API 호환을 위해 nullable
    brand_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("brands.id", ondelete="RESTRICT"),
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    # ERD: NOT NULL + CHECK, 현재 API 호환을 위해 nullable
    category: Mapped[str | None] = mapped_column(String(50))
    description: Mapped[str | None] = mapped_column(Text)
    material: Mapped[str | None] = mapped_column(String(100))
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    external_url: Mapped[str | None] = mapped_column(String(500))
    thumbnail_url: Mapped[str | None] = mapped_column(String(500))
    # ERD: model_url — 기본 3D 모델 URL
    model_url: Mapped[str | None] = mapped_column(String(500))

    # 기존 API 호환 필드 (ERD에 없음)
    original_image_url: Mapped[str | None] = mapped_column(String(500))
    glb_url: Mapped[str | None] = mapped_column(String(500))
    rigged_glb_url: Mapped[str | None] = mapped_column(String(500))

    # ERD: asset_status, Python 속성명은 stage로 유지 (API 호환)
    stage: Mapped[str] = mapped_column(
        "asset_status",
        String(30),
        nullable=False,
        default="uploaded",
    )
    asset_error_message: Mapped[str | None] = mapped_column(Text)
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
    brand: Mapped["Brand | None"] = relationship(back_populates="garments")  # noqa: F821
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
    )
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="garment",
    )
