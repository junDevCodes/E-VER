"""의류 Fashionpedia 속성 캐싱 ORM 모델을 정의한다.

ERD v3.3 Post-MVP: garment_attributes (1:1, VLM 인식 결과 사전 적재).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class GarmentAttribute(Base):
    """의류 Fashionpedia 속성 캐싱 테이블이다 (1:1)."""

    __tablename__ = "garment_attributes"
    __table_args__ = (
        CheckConstraint(
            "fashionpedia_category_id BETWEEN 0 AND 12",
            name="ck_garment_attrs_category_range",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    garment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("garments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    fashionpedia_category_id: Mapped[int] = mapped_column(Integer, nullable=False)
    category_name: Mapped[str] = mapped_column(String(100), nullable=False)
    category_confidence: Mapped[float | None] = mapped_column(Float)
    nickname: Mapped[str | None] = mapped_column(String(100))
    nickname_confidence: Mapped[float | None] = mapped_column(Float)
    silhouette: Mapped[str | None] = mapped_column(String(50))
    neckline: Mapped[str | None] = mapped_column(String(50))
    opening_type: Mapped[str | None] = mapped_column(String(50))
    textile_pattern: Mapped[str | None] = mapped_column(String(50))
    waistline: Mapped[str | None] = mapped_column(String(50))
    primary_color: Mapped[str | None] = mapped_column(String(50))
    is_stretch: Mapped[bool | None] = mapped_column(Boolean)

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
    garment: Mapped["Garment"] = relationship()  # noqa: F821
