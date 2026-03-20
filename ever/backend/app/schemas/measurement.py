"""신체 측정 도메인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

ALLOWED_MEASUREMENT_METHODS = frozenset(
    {"silhouette_depth", "silhouette_bmi", "keypoint", "user_input"}
)
ALLOWED_ACCURACY_GRADES = frozenset({"premium", "standard", "estimate"})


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
    hip_circumference_cm: float | None = None
    arm_length_cm: float | None = None
    arm_length_left_cm: float | None = None
    arm_length_right_cm: float | None = None
    inseam_left_cm: float | None = None
    inseam_right_cm: float | None = None
    torso_length_cm: float | None = None
    neck_to_hip_cm: float | None = None
    height_cm: float | None = None
    accuracy_grade: str | None = None
    confidence_score: float | None = None
    recommended_size: str | None = None

    @model_validator(mode="after")
    def sync_legacy_fields(self) -> "MeasurementResult":
        """레거시 필드와 신규 필드를 함께 유지한다."""
        if self.hip_circumference_cm is None and self.hip_width_cm is not None:
            self.hip_circumference_cm = self.hip_width_cm
        if self.hip_width_cm is None and self.hip_circumference_cm is not None:
            self.hip_width_cm = self.hip_circumference_cm

        if self.arm_length_cm is None:
            if (
                self.arm_length_left_cm is not None
                and self.arm_length_right_cm is not None
            ):
                self.arm_length_cm = (
                    self.arm_length_left_cm + self.arm_length_right_cm
                ) / 2
            else:
                self.arm_length_cm = self.arm_length_left_cm or self.arm_length_right_cm

        if self.arm_length_left_cm is None and self.arm_length_cm is not None:
            self.arm_length_left_cm = self.arm_length_cm
        if self.arm_length_right_cm is None and self.arm_length_cm is not None:
            self.arm_length_right_cm = self.arm_length_cm

        return self

    @computed_field(return_type=str | None)
    @property
    def size_recommendation(self) -> str | None:
        """프론트 레거시 계약과의 호환을 위해 추천 사이즈 별칭을 제공한다."""
        return self.recommended_size

    @computed_field(return_type=dict[str, float])
    @property
    def measurements(self) -> dict[str, float]:
        """프론트 레거시 계약과의 호환을 위해 측정값 묶음을 제공한다."""
        values = {
            "shoulder_width_cm": self.shoulder_width_cm,
            "chest_circumference_cm": self.chest_circumference_cm,
            "waist_circumference_cm": self.waist_circumference_cm,
            "hip_circumference_cm": self.hip_circumference_cm,
            "height_cm": self.height_cm,
            "arm_length_left_cm": self.arm_length_left_cm,
            "arm_length_right_cm": self.arm_length_right_cm,
            "inseam_left_cm": self.inseam_left_cm,
            "inseam_right_cm": self.inseam_right_cm,
            "torso_length_cm": self.torso_length_cm,
            "neck_to_hip_cm": self.neck_to_hip_cm,
        }
        return {
            field_name: field_value
            for field_name, field_value in values.items()
            if field_value is not None
        }


class BodyMeasurementCreate(BaseModel):
    """신체 측정 저장 요청 모델이다."""

    session_id: UUID
    measurement_method: str = Field(default="silhouette_bmi")
    camera_distance_m: float | None = Field(default=None, gt=0)
    shoulder_width_cm: float | None = Field(default=None, gt=0, le=200)
    chest_circumference_cm: float | None = Field(default=None, gt=0, le=200)
    waist_circumference_cm: float | None = Field(default=None, gt=0, le=200)
    hip_circumference_cm: float | None = Field(default=None, gt=0, le=200)
    height_cm: float | None = Field(default=None, gt=0, le=300)
    arm_length_left_cm: float | None = Field(default=None, gt=0, le=120)
    arm_length_right_cm: float | None = Field(default=None, gt=0, le=120)
    inseam_left_cm: float | None = Field(default=None, gt=0, le=120)
    inseam_right_cm: float | None = Field(default=None, gt=0, le=120)
    torso_length_cm: float | None = Field(default=None, gt=0, le=100)
    neck_to_hip_cm: float | None = Field(default=None, gt=0, le=100)
    accuracy_grade: str = Field(default="estimate")
    confidence_score: float | None = Field(default=None, ge=0, le=0.99)
    depth_model_version: str | None = Field(default="v2-metric-small", max_length=50)

    @field_validator("measurement_method")
    @classmethod
    def validate_measurement_method(cls, value: str) -> str:
        """허용된 측정 방식만 허용한다."""
        if value not in ALLOWED_MEASUREMENT_METHODS:
            raise ValueError(
                "measurement_method는 "
                f"{', '.join(sorted(ALLOWED_MEASUREMENT_METHODS))} 중 하나여야 합니다."
            )
        return value

    @field_validator("accuracy_grade")
    @classmethod
    def validate_accuracy_grade(cls, value: str) -> str:
        """허용된 정확도 등급만 허용한다."""
        if value not in ALLOWED_ACCURACY_GRADES:
            raise ValueError(
                "accuracy_grade는 "
                f"{', '.join(sorted(ALLOWED_ACCURACY_GRADES))} 중 하나여야 합니다."
            )
        return value

    @model_validator(mode="after")
    def validate_mvp_policy(self) -> "BodyMeasurementCreate":
        """MVP 범위에서 지원하지 않는 측정 경로를 차단한다."""
        if self.measurement_method == "silhouette_depth":
            raise ValueError(
                "현재 MVP에서는 silhouette_depth 측정을 지원하지 않습니다."
            )
        return self


class BodyMeasurementResponse(BaseModel):
    """신체 측정 저장/조회 응답 모델이다."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    session_id: UUID
    measurement_method: str
    camera_distance_m: float | None = None
    shoulder_width_cm: float | None = None
    chest_circumference_cm: float | None = None
    waist_circumference_cm: float | None = None
    hip_circumference_cm: float | None = None
    height_cm: float | None = None
    arm_length_left_cm: float | None = None
    arm_length_right_cm: float | None = None
    inseam_left_cm: float | None = None
    inseam_right_cm: float | None = None
    torso_length_cm: float | None = None
    neck_to_hip_cm: float | None = None
    accuracy_grade: str
    confidence_score: float | None = None
    depth_model_version: str | None = None
    created_at: datetime
