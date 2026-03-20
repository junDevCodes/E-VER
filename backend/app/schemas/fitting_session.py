"""피팅 세션 Pydantic 스키마를 정의한다.

API 명세 기준: POST /fitting-sessions, PUT /fitting-sessions/{id}, GET 응답.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class FittingSessionCreate(BaseModel):
    """피팅 세션 생성 요청 스키마.

    - garment_id: 시착 의류 ID (필수)
    - variant_id: 선택한 변형 ID (선택)
    - body_preset_id: 바디 프리셋 ID (선택)
    - body_profile_id: 저장된 사용자 바디 프로필 ID (선택, 로그인 사용자만)
    - depth_distance_m: 카메라-사용자 거리 (선택)
    - body_data_consent: 신체 데이터 저장 동의 (선택, 기본 False)
    """

    garment_id: UUID
    variant_id: UUID | None = None
    body_preset_id: UUID | None = None
    body_profile_id: UUID | None = None
    depth_distance_m: float | None = Field(default=None, gt=0)
    body_data_consent: bool = False

    @field_validator("depth_distance_m")
    @classmethod
    def _validate_depth(cls, v: float | None) -> float | None:
        """거리 값이 양수인지 검증한다."""
        if v is not None and v <= 0:
            msg = "depth_distance_m은 0보다 커야 합니다."
            raise ValueError(msg)
        return v


class FittingSessionUpdate(BaseModel):
    """피팅 세션 업데이트 요청 스키마.

    세션 종료 시 duration_seconds를 기록하거나
    body_data_consent를 변경할 때 사용한다.
    """

    duration_seconds: int | None = Field(default=None, ge=0)
    body_data_consent: bool | None = None
    variant_id: UUID | None = None
    body_preset_id: UUID | None = None
    body_profile_id: UUID | None = None
    measurement_id: UUID | None = None
    depth_distance_m: float | None = Field(default=None, gt=0)
    screenshot_url: str | None = Field(default=None, max_length=500)


class FittingSessionResponse(BaseModel):
    """피팅 세션 응답 스키마."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID | None
    garment_id: UUID | None
    variant_id: UUID | None
    body_preset_id: UUID | None
    body_profile_id: UUID | None
    measurement_id: UUID | None
    depth_distance_m: float | None
    duration_seconds: int | None
    body_data_consent: bool
    body_data_consented_at: datetime | None
    created_at: datetime
    updated_at: datetime


class FittingSessionListResponse(BaseModel):
    """피팅 세션 목록 응답 스키마."""

    items: list[FittingSessionResponse]
    total: int
    page: int
    per_page: int


# ── 관리자용 스키마 ──────────────────────────────────────────


class FittingSessionGarmentSummary(BaseModel):
    """세션에 연결된 의류 요약 정보."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str


class FittingSessionAdminResponse(BaseModel):
    """관리자용 피팅 세션 응답 스키마 (의류 정보 포함)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID | None
    garment: FittingSessionGarmentSummary | None
    variant_id: UUID | None
    duration_seconds: int | None
    body_data_consent: bool
    created_at: datetime
    updated_at: datetime


class FittingSessionAdminListResponse(BaseModel):
    """관리자용 피팅 세션 목록 응답 스키마."""

    items: list[FittingSessionAdminResponse]
    total: int
    page: int
    per_page: int
