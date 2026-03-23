"""내부 generate-3d 요청/상태 추적 스키마를 정의한다."""

from __future__ import annotations

import uuid
from enum import Enum

from pydantic import BaseModel, Field, field_validator

from app.schemas.garment import ALLOWED_FIT_TYPES, AssetStatus


class Generate3DAssetStatus(str, Enum):
    """공개용 generate-3d 상태 4단계이다."""

    PENDING = "pending"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"


class Generate3DRequest(BaseModel):
    """내부 generate-3d 요청 입력이다."""

    include_measurements: bool = False
    target_fit_types: list[str] = Field(default_factory=lambda: ["regular"])

    @field_validator("target_fit_types")
    @classmethod
    def validate_target_fit_types(cls, value: list[str]) -> list[str]:
        """현재 구조 준비 단계에서 허용하는 fit type만 검증한다."""
        if not value:
            raise ValueError("target_fit_types는 최소 1개 이상이어야 합니다.")

        normalized = [item.strip() for item in value if item.strip()]
        if len(normalized) != len(value):
            raise ValueError("target_fit_types에 빈 값은 허용되지 않습니다.")

        invalid = sorted({item for item in normalized if item not in ALLOWED_FIT_TYPES})
        if invalid:
            raise ValueError(
                "target_fit_types는 "
                f"{', '.join(sorted(ALLOWED_FIT_TYPES))} 중 하나여야 합니다."
            )

        unsupported = sorted({item for item in normalized if item != "regular"})
        if unsupported:
            raise ValueError("현재 내부 generate-3d는 regular fit_type만 지원합니다.")

        return normalized


class Generate3DStatusResponse(BaseModel):
    """내부 generate-3d 상태 응답이다."""

    garment_id: uuid.UUID
    asset_status: Generate3DAssetStatus
    internal_status: AssetStatus
    model_url: str | None = None
    error_message: str | None = None
    pipeline_retry_count: int = Field(default=0, ge=0)
    status_url: str
