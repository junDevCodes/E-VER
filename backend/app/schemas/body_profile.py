"""사용자 바디 프로필 요청/응답 스키마를 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class UserBodyProfileCreate(BaseModel):
    """바디 프로필 생성 요청 모델이다."""

    profile_name: str = Field(
        default="기본 프로필",
        min_length=1,
        max_length=100,
        description="프로필 이름",
    )
    height_cm: float | None = Field(None, gt=0, le=300, description="키 (cm)")
    weight_kg: float | None = Field(None, gt=0, le=500, description="체중 (kg)")
    shoulder_width_cm: float | None = Field(None, gt=0, le=100, description="어깨 너비 (cm)")
    chest_circumference_cm: float | None = Field(None, gt=0, le=200, description="가슴 둘레 (cm)")
    waist_circumference_cm: float | None = Field(None, gt=0, le=200, description="허리 둘레 (cm)")
    hip_circumference_cm: float | None = Field(None, gt=0, le=200, description="엉덩이 둘레 (cm)")
    arm_length_left_cm: float | None = Field(None, gt=0, le=120, description="왼팔 길이 (cm)")
    arm_length_right_cm: float | None = Field(None, gt=0, le=120, description="오른팔 길이 (cm)")
    inseam_left_cm: float | None = Field(None, gt=0, le=120, description="왼쪽 인심 (cm)")
    inseam_right_cm: float | None = Field(None, gt=0, le=120, description="오른쪽 인심 (cm)")
    torso_length_cm: float | None = Field(None, gt=0, le=100, description="상체 길이 (cm)")
    neck_to_hip_cm: float | None = Field(None, gt=0, le=100, description="목-엉덩이 길이 (cm)")
    is_default: bool = Field(False, description="기본 프로필 여부")


class UserBodyProfileUpdate(BaseModel):
    """바디 프로필 수정 요청 모델이다.

    전달된 필드만 업데이트한다 (partial update).
    """

    profile_name: str | None = Field(None, min_length=1, max_length=100)
    height_cm: float | None = Field(None, gt=0, le=300)
    weight_kg: float | None = Field(None, gt=0, le=500)
    shoulder_width_cm: float | None = Field(None, gt=0, le=100)
    chest_circumference_cm: float | None = Field(None, gt=0, le=200)
    waist_circumference_cm: float | None = Field(None, gt=0, le=200)
    hip_circumference_cm: float | None = Field(None, gt=0, le=200)
    arm_length_left_cm: float | None = Field(None, gt=0, le=120)
    arm_length_right_cm: float | None = Field(None, gt=0, le=120)
    inseam_left_cm: float | None = Field(None, gt=0, le=120)
    inseam_right_cm: float | None = Field(None, gt=0, le=120)
    torso_length_cm: float | None = Field(None, gt=0, le=100)
    neck_to_hip_cm: float | None = Field(None, gt=0, le=100)
    is_default: bool | None = None


class UserBodyProfileResponse(BaseModel):
    """바디 프로필 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    profile_name: str
    height_cm: float | None = None
    weight_kg: float | None = None
    shoulder_width_cm: float | None = None
    chest_circumference_cm: float | None = None
    waist_circumference_cm: float | None = None
    hip_circumference_cm: float | None = None
    arm_length_left_cm: float | None = None
    arm_length_right_cm: float | None = None
    inseam_left_cm: float | None = None
    inseam_right_cm: float | None = None
    torso_length_cm: float | None = None
    neck_to_hip_cm: float | None = None
    is_default: bool
    created_at: datetime
    updated_at: datetime
