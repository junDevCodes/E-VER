"""카탈로그 고정모델 파이프라인 산출물 ORM 모델을 정의한다."""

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
    UniqueConstraint,
)
from sqlalchemy.dialects.sqlite import JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class GarmentGeneratedArtifact(Base):
    """카탈로그 파이프라인 산출물 테이블이다.

    garment + garment_size 별로 VTON 착장 이미지, 최종 리깅 GLB 등
    고정모델 파이프라인 결과물의 메타데이터를 저장한다.
    실제 파일은 CATALOG_GENERATED_DIR/{garment_id}/{garment_size_id}/ 아래에 저장.
    """

    __tablename__ = "garment_generated_artifacts"
    __table_args__ = (
        UniqueConstraint(
            "garment_id", "garment_size_id", "artifact_type",
            name="uq_gga_garment_size_type",
        ),
        CheckConstraint(
            "artifact_type IN ('vton_image', 'glb')",
            name="ck_gga_artifact_type",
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
    pipeline_job_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("pipeline_jobs.id", ondelete="SET NULL"),
    )

    artifact_type: Mapped[str] = mapped_column(
        String(30), nullable=False,
    )
    model_gender: Mapped[str] = mapped_column(
        String(10), nullable=False,
    )
    relative_path: Mapped[str] = mapped_column(
        Text, nullable=False,
    )
    media_type: Mapped[str] = mapped_column(
        String(100), nullable=False,
    )
    file_name: Mapped[str] = mapped_column(
        String(255), nullable=False,
    )
    size_bytes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0,
    )
    metadata_json: Mapped[dict | None] = mapped_column(JSON)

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
    garment_size: Mapped["GarmentSize"] = relationship()  # noqa: F821
