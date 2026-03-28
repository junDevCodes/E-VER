"""SDK 설정 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


ALLOWED_SDK_PERMISSIONS = frozenset({
    "fit_evaluation",
    "body_measurement",
    "garment_catalog",
    "garment_manage",
})


class SdkConfigCreate(BaseModel):
    """SDK 설정 생성 입력 모델이다."""

    brand_id: uuid.UUID | None = Field(default=None)
    client_name: str = Field(..., min_length=1, max_length=200)
    permissions: list[str] = Field(
        default=["fit_evaluation", "body_measurement"],
    )
    rate_limit: int = Field(default=1000, gt=0)
    allowed_origins: list[str] = Field(default=["*"])

    @field_validator("permissions")
    @classmethod
    def validate_permissions(cls, value: list[str]) -> list[str]:
        invalid = set(value) - ALLOWED_SDK_PERMISSIONS
        if invalid:
            raise ValueError(
                f"허용되지 않는 권한입니다: {', '.join(sorted(invalid))}. "
                f"사용 가능: {', '.join(sorted(ALLOWED_SDK_PERMISSIONS))}"
            )
        return value

    @field_validator("allowed_origins")
    @classmethod
    def validate_origins(cls, value: list[str]) -> list[str]:
        if not value:
            raise ValueError("allowed_origins는 최소 1개 이상이어야 합니다.")
        return value


class SdkConfigUpdate(BaseModel):
    """SDK 설정 수정 입력 모델이다."""

    client_name: str | None = Field(default=None, min_length=1, max_length=200)
    permissions: list[str] | None = Field(default=None)
    rate_limit: int | None = Field(default=None, gt=0)
    allowed_origins: list[str] | None = Field(default=None)
    is_active: bool | None = Field(default=None)

    @field_validator("permissions")
    @classmethod
    def validate_permissions(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        invalid = set(value) - ALLOWED_SDK_PERMISSIONS
        if invalid:
            raise ValueError(
                f"허용되지 않는 권한입니다: {', '.join(sorted(invalid))}"
            )
        return value

    @field_validator("allowed_origins")
    @classmethod
    def validate_origins(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        if not value:
            raise ValueError("allowed_origins는 최소 1개 이상이어야 합니다.")
        return value


class SdkConfigCreatedResponse(BaseModel):
    """SDK 설정 생성 응답 (api_key 평문 1회 반환)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    brand_id: uuid.UUID
    api_key: str  # 평문 — 이 응답에서만 반환됨
    api_key_prefix: str
    client_name: str
    permissions: list[str]
    rate_limit: int
    allowed_origins: list[str]
    is_active: bool
    created_at: datetime


class SdkConfigResponse(BaseModel):
    """SDK 설정 응답 (api_key 미포함)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    brand_id: uuid.UUID
    api_key_prefix: str
    client_name: str
    permissions: list[str]
    rate_limit: int
    allowed_origins: list[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime


class SdkKeyRegenerateResponse(BaseModel):
    """API 키 재생성 응답."""

    api_key: str
    api_key_prefix: str


class SdkValidateResponse(BaseModel):
    """SDK API 키 검증 응답."""

    valid: bool
    brand_id: uuid.UUID
    brand_name: str
    client_name: str
    permissions: list[str]
    rate_limit: int


# ── 사용량 통계 스키마 ─────────────────────────────────────────────


class DailyUsageStat(BaseModel):
    """일별 요청 수 통계."""

    date: date
    count: int


class EndpointUsageStat(BaseModel):
    """엔드포인트별 요청 수 통계."""

    endpoint: str
    method: str
    count: int


class SdkUsageResponse(BaseModel):
    """SDK 사용량 집계 응답."""

    range: str
    total_requests: int
    daily: list[DailyUsageStat]
    by_endpoint: list[EndpointUsageStat]
