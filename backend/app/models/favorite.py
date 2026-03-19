"""즐겨찾기 ORM 모델을 정의한다."""

from __future__ import annotations

from sqlalchemy import Column, DateTime, ForeignKey, Table, func

from app.database import Base

# 즐겨찾기 (N:M) — Composite PK 연결 테이블
favorites = Table(
    "favorites",
    Base.metadata,
    Column(
        "user_id",
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "garment_id",
        ForeignKey("garments.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "created_at",
        DateTime(timezone=True),
        server_default=func.now(),
    ),
)
