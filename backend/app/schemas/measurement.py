"""신체 측정 도메인 요청/응답 스키마를 정의한다."""

from __future__ import annotations

from pydantic import BaseModel, Field, model_validator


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
                self.arm_length_cm = (
                    self.arm_length_left_cm or self.arm_length_right_cm
                )

        if self.arm_length_left_cm is None and self.arm_length_cm is not None:
            self.arm_length_left_cm = self.arm_length_cm
        if self.arm_length_right_cm is None and self.arm_length_cm is not None:
            self.arm_length_right_cm = self.arm_length_cm

        return self
