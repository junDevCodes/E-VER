"""SDK 클라이언트 설정 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class SdkConfig(Base):
    """SDK 클라이언트 설정 테이블이다.

    업체(브랜드)별 API 키를 관리한다.
    api_key_hash: SHA-256 단방향 해시, 평문 미저장.
    api_key_prefix: UI 표시용 키 앞부분 (16자).
    permissions: JSON 배열 ["fit_evaluation", "body_measurement", "garment_catalog"]
    allowed_origins: JSON 배열 ["https://example.com"] 또는 ["*"]
    """

    __tablename__ = "sdk_configs"
    __table_args__ = (
        CheckConstraint("rate_limit > 0", name="ck_sdk_configs_rate_limit_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    brand_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("brands.id", ondelete="CASCADE"), nullable=False,
    )
    api_key_hash: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    api_key_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    client_name: Mapped[str] = mapped_column(String(200), nullable=False)
    permissions: Mapped[str] = mapped_column(
        Text, nullable=False, default='["fit_evaluation", "body_measurement"]',
    )
    rate_limit: Mapped[int] = mapped_column(Integer, nullable=False, default=1000)
    allowed_origins: Mapped[str] = mapped_column(
        Text, nullable=False, default='["*"]',
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # 관계
    brand: Mapped["Brand"] = relationship(back_populates="sdk_configs")  # noqa: F821
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="sdk_config",
    )
