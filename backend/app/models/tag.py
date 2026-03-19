"""태그 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, String, Table
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

# 의류-태그 매핑 (N:M) — 순수 연결 테이블
garment_tags = Table(
    "garment_tags",
    Base.metadata,
    Column(
        "garment_id",
        ForeignKey("garments.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "tag_id",
        ForeignKey("tags.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class Tag(Base):
    """태그 마스터 테이블이다.

    ERD v3.2 기준: lower(name) CI UNIQUE 인덱스.
    garment_tags를 통해 garments와 N:M 관계.
    """

    __tablename__ = "tags"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    name: Mapped[str] = mapped_column(String(50), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    # 관계 (garment_tags 연결 테이블 통해)
    garments: Mapped[list["Garment"]] = relationship(  # noqa: F821
        secondary=garment_tags,
        back_populates="tags",
    )
