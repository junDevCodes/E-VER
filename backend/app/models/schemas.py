"""백엔드 API 요청 및 응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator


class PipelineStage(str, Enum):
    """의류 파이프라인 단계를 나타낸다."""

    UPLOADED = "uploaded"
    TRELLIS_PENDING = "trellis_pending"
    TRELLIS_COMPLETE = "trellis_complete"
    RIGGING_PENDING = "rigging_pending"
    RIGGING_IN_PROGRESS = "rigging_in_progress"
    RIGGING_COMPLETE = "rigging_complete"
    RIGGING_FAILED = "rigging_failed"
    RIGGING_FALLBACK = "rigging_fallback"
    READY = "ready"


class GarmentCreate(BaseModel):
    """의류 생성 입력 모델이다."""

    name: str = Field(..., max_length=100)
    description: str = Field(default="", max_length=500)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """의류 이름이 공백만으로 구성되지 않았는지 검증한다."""
        normalized_value = value.strip()
        if not normalized_value:
            raise ValueError("의류 이름은 공백일 수 없습니다.")
        return normalized_value


class UserRegisterRequest(BaseModel):
    """회원가입 요청 모델이다."""

    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    nickname: str = Field(..., min_length=1, max_length=100)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        """이메일 형식을 간단히 검증하고 정규화한다."""
        normalized_value = value.strip().lower()
        if not normalized_value or "@" not in normalized_value:
            raise ValueError("올바른 이메일 주소를 입력해야 합니다.")
        return normalized_value

    @field_validator("nickname")
    @classmethod
    def validate_nickname(cls, value: str) -> str:
        """닉네임이 공백만으로 구성되지 않았는지 검증한다."""
        normalized_value = value.strip()
        if not normalized_value:
            raise ValueError("닉네임은 공백일 수 없습니다.")
        return normalized_value


class UserResponse(BaseModel):
    """사용자 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    nickname: str
    role: str
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None = None


class TokenResponse(BaseModel):
    """로그인 토큰 응답 모델이다."""

    access_token: str
    token_type: str = "bearer"


class GarmentResponse(BaseModel):
    """의류 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None = ""
    stage: PipelineStage
    original_image_url: str | None = None
    glb_url: str | None = None
    rigged_glb_url: str | None = None
    created_at: datetime
    updated_at: datetime


class GarmentUploadAcceptedResponse(BaseModel):
    """의류 업로드 접수 응답 모델이다."""

    id: uuid.UUID
    stage: PipelineStage


class GarmentListResponse(BaseModel):
    """의류 목록 응답 모델이다."""

    items: list[GarmentResponse]
    total: int


class RigRequest(BaseModel):
    """리깅 요청 모델이다."""

    use_blender: bool = Field(
        default=True,
        description=(
            "True면 Blender 기반 리깅을 시도하고, False면 브라우저 runtime "
            "fallback 경로를 사용한다."
        ),
    )


class RigResponse(BaseModel):
    """리깅 응답 모델이다."""

    status: str
    message: str
    rigged_glb_url: str | None = None


class MeasurementInput(BaseModel):
    """신체 측정 입력 모델이다."""

    height_cm: float = Field(..., gt=100, lt=250)
    weight_kg: float | None = Field(default=None, gt=20, lt=300)
    shoulder_width_px: float | None = Field(default=None, gt=0)
    hip_width_px: float | None = Field(default=None, gt=0)
    landmarks: list[dict[str, float | int | None]] | None = None


class MeasurementResult(BaseModel):
    """신체 측정 결과 모델이다."""

    shoulder_width_cm: float | None = None
    chest_circumference_cm: float | None = None
    waist_circumference_cm: float | None = None
    hip_width_cm: float | None = None
    arm_length_cm: float | None = None
    recommended_size: str | None = None


class TryOnConfig(BaseModel):
    """가상 피팅 설정 입력 모델이다."""

    garment_id: str
    measurement: MeasurementResult | None = None
    physics_enabled: bool = True
    debug_mode: bool = False


class PipelineStatus(BaseModel):
    """의류 파이프라인 상태 응답 모델이다."""

    garment_id: str
    stage: PipelineStage
    progress: int = Field(ge=0, le=100)
    message: str = ""


class HealthResponse(BaseModel):
    """헬스 체크 응답 모델이다."""

    status: str
    version: str
    timestamp: datetime
