"""개인화 파이프라인 산출물 ORM 모델을 정의한다."""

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


class FittingSessionArtifact(Base):
    """개인화 파이프라인 산출물 테이블이다.

    fitting_session에 종속되어, 입력 사진 · 사이즈별 VTON 이미지 ·
    최종 personalized GLB 등 모든 중간/최종 결과물의 메타데이터를 저장한다.

    실제 파일은 PRIVATE_FITTING_SESSION_DIR 아래에 격리 저장되며,
    garments/garment_images/static 경로로는 절대 노출되지 않는다.
    """

    __tablename__ = "fitting_session_artifacts"
    __table_args__ = (
        UniqueConstraint(
            "fitting_session_id", "artifact_key",
            name="uq_fsa_session_key",
        ),
        CheckConstraint(
            "artifact_type IN ('input_photo', 'vton_image', 'glb')",
            name="ck_fsa_artifact_type",
        ),
        CheckConstraint(
            "stage IN ('input', 'vton', 'trellis', 'unirig', 'masking', 'final')",
            name="ck_fsa_stage",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    fitting_session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("fitting_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    garment_size_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("garment_sizes.id", ondelete="SET NULL"),
    )

    artifact_key: Mapped[str] = mapped_column(
        String(200), nullable=False,
    )
    artifact_type: Mapped[str] = mapped_column(
        String(30), nullable=False,
    )
    stage: Mapped[str] = mapped_column(
        String(30), nullable=False,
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
    is_primary: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False,
    )
    metadata_json: Mapped[dict | None] = mapped_column(JSON)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    # 관계
    fitting_session: Mapped["FittingSession"] = relationship(  # noqa: F821
        back_populates="artifacts",
    )
    garment_size: Mapped["GarmentSize | None"] = relationship()  # noqa: F821
