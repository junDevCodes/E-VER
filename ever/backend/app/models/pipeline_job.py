"""파이프라인 작업 내부 상태 추적 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.sqlite import JSON
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class PipelineJob(Base):
    """파이프라인 작업 테이블이다.

    garments.asset_status 8종만으로는 VTON 단계까지 표현할 수 없어,
    내부 작업 추적을 위해 별도 테이블로 분리한다.

    subject_type: 'garment' 또는 'fitting_session'
    pipeline_kind: 'catalog_3d' (garment 카탈로그) 또는 'personal_vton' (사용자 사진 기반)
    current_stage: vton | trellis | unirig | masking
    current_stage_status: pending | running | completed | failed
    """

    __tablename__ = "pipeline_jobs"
    __table_args__ = (
        CheckConstraint(
            "subject_type IN ('garment', 'fitting_session')",
            name="ck_pipeline_jobs_subject_type",
        ),
        CheckConstraint(
            "pipeline_kind IN ('catalog_3d', 'personal_vton', 'catalog_fixed_model_vton')",
            name="ck_pipeline_jobs_pipeline_kind",
        ),
        CheckConstraint(
            "current_stage IN ('vton', 'trellis', 'unirig', 'masking')",
            name="ck_pipeline_jobs_current_stage",
        ),
        CheckConstraint(
            "current_stage_status IN ('pending', 'running', 'completed', 'failed')",
            name="ck_pipeline_jobs_current_stage_status",
        ),
        CheckConstraint(
            "attempt_count >= 0",
            name="ck_pipeline_jobs_attempt_positive",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    subject_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )
    subject_id: Mapped[uuid.UUID] = mapped_column(nullable=False)
    pipeline_kind: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    # 외부 노출용 요약 상태
    public_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="pending",
    )

    # 세밀한 단계 추적
    current_stage: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="trellis",
    )
    current_stage_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="pending",
    )

    # 외부 서비스 추적
    external_task_id: Mapped[str | None] = mapped_column(String(200))
    external_service_instance_id: Mapped[str | None] = mapped_column(String(200))

    # 재시도
    attempt_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    # JSON manifests
    input_manifest: Mapped[dict | None] = mapped_column(JSON)
    output_manifest: Mapped[dict | None] = mapped_column(JSON)

    # 에러
    error_detail: Mapped[str | None] = mapped_column(Text)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
    )
