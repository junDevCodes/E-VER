from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, model_validator


class GateStatus(str, Enum):
    WAITING = "waiting"
    REJECT = "reject"
    PASS = "pass"


class RejectCode(str, Enum):
    NONE = "NONE"
    LOW_LIGHT = "LOW_LIGHT"
    MOTION_BLUR = "MOTION_BLUR"
    UNSTABLE_POSE = "UNSTABLE_POSE"


class TriggerType(str, Enum):
    QUALITY_GATE_PASS = "QUALITY_GATE_PASS"


class RuleHit(str, Enum):
    """Capture quality rules (R1~R4). NOT related to garment segmentation R1~R4 (deprecated)."""

    R1 = "R1"
    R2 = "R2"
    R3 = "R3"
    R4 = "R4"


class FallbackReasonCode(str, Enum):
    LOW_LIGHT = "LOW_LIGHT"
    MOTION_BLUR = "MOTION_BLUR"
    UNSTABLE_POSE = "UNSTABLE_POSE"
    RULE_R1 = "RULE_R1"
    RULE_R2 = "RULE_R2"
    RULE_R3 = "RULE_R3"
    RULE_R4 = "RULE_R4"


class CaptureGateV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: GateStatus
    reject_code: RejectCode
    stable_pass_count: int = Field(ge=0, strict=True)
    threshold_n: int = Field(ge=1, strict=True)

    @model_validator(mode="after")
    def validate_gate_consistency(self) -> "CaptureGateV1":
        if self.status == GateStatus.PASS:
            if self.reject_code != RejectCode.NONE:
                raise ValueError("pass status requires reject_code=NONE")
            if self.stable_pass_count < self.threshold_n:
                raise ValueError(
                    "pass status requires stable_pass_count >= threshold_n"
                )
        if self.status == GateStatus.REJECT and self.reject_code == RejectCode.NONE:
            raise ValueError("reject status requires reject_code != NONE")
        return self


class CaptureQualityV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kp_conf_mean: float = Field(ge=0.0, le=1.0, strict=True)
    motion_score: float = Field(ge=0.0, strict=True)
    luma_mean: float = Field(ge=0.0, le=255.0, strict=True)
    blur_score: float = Field(ge=0.0, strict=True)


class CaptureTriggerV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fired: bool
    trigger_type: TriggerType | None = None
    fired_at: str | None = None

    @model_validator(mode="after")
    def validate_trigger_consistency(self) -> "CaptureTriggerV1":
        if self.fired:
            if self.trigger_type is None:
                raise ValueError("fired=true requires trigger_type")
            if self.fired_at is None:
                raise ValueError("fired=true requires fired_at")
        if not self.fired and (
            self.trigger_type is not None or self.fired_at is not None
        ):
            raise ValueError("fired=false requires trigger_type/fired_at to be null")
        return self


class CaptureMetadataV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_log: str = Field(min_length=1)
    exported_at: str = Field(min_length=1)
    observed_at: str = Field(min_length=1)
    browser_label: str = Field(min_length=1)
    user_agent: str = Field(min_length=1)
    resolution: str = Field(pattern=r"^[0-9]+x[0-9]+$")
    runtime_schema_version: str = Field(min_length=1)
    scenario: str = Field(min_length=1)


class CaptureQualityResultV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contract_version: str = Field(pattern=r"^v1$")
    gate: CaptureGateV1
    quality: CaptureQualityV1
    trigger: CaptureTriggerV1
    metadata: CaptureMetadataV1

    @model_validator(mode="after")
    def validate_capture_consistency(self) -> "CaptureQualityResultV1":
        if self.gate.status == GateStatus.PASS and not self.trigger.fired:
            raise ValueError("pass status requires trigger.fired=true")
        if self.gate.status == GateStatus.REJECT and self.trigger.fired:
            raise ValueError("reject status requires trigger.fired=false")
        return self


class FallbackDecisionV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contract_version: str = Field(pattern=r"^v1$")
    fallback: bool
    rule_hits: list[RuleHit] = Field(default_factory=list)
    reason_codes: list[FallbackReasonCode] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0, strict=True)

    @model_validator(mode="after")
    def validate_fallback_consistency(self) -> "FallbackDecisionV1":
        if len(set(self.rule_hits)) != len(self.rule_hits):
            raise ValueError("rule_hits must be unique")
        if self.fallback and len(self.rule_hits) < 2:
            raise ValueError("fallback=true requires at least two rule_hits")
        if not self.fallback and len(self.rule_hits) >= 2:
            raise ValueError("fallback=false cannot include two or more rule_hits")
        return self


class PreprocessArtifactsV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    video_path: str = Field(pattern=r"^videos/[^/]+\.mp4$")
    masked_video_path: str = Field(pattern=r"^videos_masked/[^/]+\.mp4$")
    mask_video_path: str = Field(pattern=r"^videos_mask/[^/]+\.mp4$")
    dwpose_video_path: str = Field(pattern=r"^videos_dwpose/[^/]+\.mp4$")
    test_pairs_path: str = Field(pattern=r"^test_pairs\.txt$")


class PoseMetaV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fps: float = Field(gt=0, strict=True)
    resolution: str = Field(pattern=r"^[0-9]+x[0-9]+$")
    frame_count: int | None = Field(default=None, ge=1, strict=True)


class PreprocessBundleV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contract_version: str = Field(pattern=r"^v1$")
    trace_id: str = Field(min_length=8)
    sample_id: str = Field(min_length=1)
    artifacts: PreprocessArtifactsV1
    pose_meta: PoseMetaV1
    human_parse_uri: str | None = None
    cloth_mask_uri: str | None = None

    @model_validator(mode="after")
    def validate_sample_id_alignment(self) -> "PreprocessBundleV1":
        sample_filename = f"{self.sample_id}.mp4"
        artifact_paths = (
            self.artifacts.video_path,
            self.artifacts.masked_video_path,
            self.artifacts.mask_video_path,
            self.artifacts.dwpose_video_path,
        )
        if not all(path.endswith(sample_filename) for path in artifact_paths):
            raise ValueError("all mp4 artifact paths must match sample_id")
        return self


class BodyScaleStatus(str, Enum):
    PASS = "pass"
    REJECT = "reject"


class BodyScaleRejectCode(str, Enum):
    NONE = "NONE"
    BODY_OUT_OF_FRAME = "BODY_OUT_OF_FRAME"
    DISTANCE_SENSOR_UNAVAILABLE = "DISTANCE_SENSOR_UNAVAILABLE"
    DISTANCE_OUT_OF_RANGE = "DISTANCE_OUT_OF_RANGE"
    BODY_SCALE_LOW_CONFIDENCE = "BODY_SCALE_LOW_CONFIDENCE"
    NOT_MEASURABLE = "NOT_MEASURABLE"


class BodyScaleAlignmentInputV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    head_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    foot_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    pixel_height_px: float = Field(gt=0.0, strict=True)
    stable_pass_count: int = Field(ge=0, strict=True)

    @model_validator(mode="after")
    def validate_alignment_positions(self) -> "BodyScaleAlignmentInputV1":
        if self.foot_y_ratio <= self.head_y_ratio:
            raise ValueError("foot_y_ratio must be greater than head_y_ratio")
        return self


class BodyScaleSensorInputV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ts_ms: int = Field(ge=0, strict=True)
    distance_mm: int | None = Field(default=None, ge=0, strict=True)
    quality: float | None = Field(default=None, ge=0.0, le=1.0, strict=True)
    status: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_sensor_payload(self) -> "BodyScaleSensorInputV1":
        if self.status.upper() == "OK":
            if self.distance_mm is None:
                raise ValueError("status=OK requires distance_mm")
            if self.quality is None:
                raise ValueError("status=OK requires quality")
        return self


class BodyScaleCalibrationV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    focal_px: float = Field(gt=0.0, strict=True)


class BodyScaleInputV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contract_version: str = Field(pattern=r"^v1$")
    sample_id: str = Field(min_length=1)
    observed_at: str = Field(min_length=1)
    frame_ts_ms: int = Field(ge=0, strict=True)
    alignment: BodyScaleAlignmentInputV1
    sensor: BodyScaleSensorInputV1
    calibration: BodyScaleCalibrationV1


class BodyScaleAlignmentStateV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    top_band_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    bottom_band_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    threshold_n: int = Field(ge=1, strict=True)
    stable_pass_count: int = Field(ge=0, strict=True)
    head_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    foot_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    head_in_top_band: bool
    foot_in_bottom_band: bool
    alignment_ready: bool

    @model_validator(mode="after")
    def validate_alignment_state(self) -> "BodyScaleAlignmentStateV1":
        expected_head = self.head_y_ratio <= self.top_band_ratio
        expected_foot = self.foot_y_ratio >= (1.0 - self.bottom_band_ratio)
        if self.head_in_top_band != expected_head:
            raise ValueError("head_in_top_band is inconsistent with head_y_ratio")
        if self.foot_in_bottom_band != expected_foot:
            raise ValueError("foot_in_bottom_band is inconsistent with foot_y_ratio")
        if self.alignment_ready:
            if not (self.head_in_top_band and self.foot_in_bottom_band):
                raise ValueError("alignment_ready=true requires head/foot band pass")
            if self.stable_pass_count < self.threshold_n:
                raise ValueError(
                    "alignment_ready=true requires stable_pass_count >= threshold_n"
                )
        return self


class BodyScaleSensorStateV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ts_ms: int = Field(ge=0, strict=True)
    frame_ts_ms: int = Field(ge=0, strict=True)
    age_ms: int = Field(ge=0, strict=True)
    timeout_ms: int = Field(ge=1, strict=True)
    status: str = Field(min_length=1)
    sensor_available: bool
    distance_mm: int | None = Field(default=None, ge=0, strict=True)
    quality: float | None = Field(default=None, ge=0.0, le=1.0, strict=True)
    distance_in_range: bool

    @model_validator(mode="after")
    def validate_sensor_state(self) -> "BodyScaleSensorStateV1":
        expected_age = self.frame_ts_ms - self.ts_ms
        if expected_age < 0:
            expected_age = 0
        if self.age_ms != expected_age:
            raise ValueError("age_ms must be max(0, frame_ts_ms - ts_ms)")
        if self.sensor_available and self.age_ms > self.timeout_ms:
            raise ValueError("sensor_available=true requires age_ms <= timeout_ms")
        if self.sensor_available and (self.distance_mm is None or self.quality is None):
            raise ValueError("sensor_available=true requires distance_mm and quality")
        if not self.sensor_available and self.distance_in_range:
            raise ValueError("sensor_available=false requires distance_in_range=false")
        return self


class BodyScaleEstimateV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    focal_px: float = Field(gt=0.0, strict=True)
    pixel_height_px: float = Field(gt=0.0, strict=True)
    distance_mm: int | None = Field(default=None, ge=0, strict=True)
    height_cm: float | None = Field(default=None, gt=0.0, strict=True)
    confidence: float = Field(ge=0.0, le=1.0, strict=True)
    confidence_threshold: float = Field(gt=0.0, le=1.0, strict=True)

    @model_validator(mode="after")
    def validate_estimate_consistency(self) -> "BodyScaleEstimateV1":
        if self.height_cm is not None and self.distance_mm is None:
            raise ValueError("height_cm requires distance_mm")
        if self.distance_mm is None and self.confidence > 0.0:
            raise ValueError("distance_mm is null requires confidence=0")
        return self


class BodyScaleMeasurementV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contract_version: str = Field(pattern=r"^v1$")
    sample_id: str = Field(min_length=1)
    observed_at: str = Field(min_length=1)
    status: BodyScaleStatus
    reject_code: BodyScaleRejectCode
    alignment: BodyScaleAlignmentStateV1
    sensor: BodyScaleSensorStateV1
    estimate: BodyScaleEstimateV1

    @model_validator(mode="after")
    def validate_body_scale_consistency(self) -> "BodyScaleMeasurementV1":
        if abs(self.alignment.top_band_ratio - 0.08) > 1e-9:
            raise ValueError("top_band_ratio must be 0.08")
        if abs(self.alignment.bottom_band_ratio - 0.08) > 1e-9:
            raise ValueError("bottom_band_ratio must be 0.08")
        if self.alignment.threshold_n != 15:
            raise ValueError("threshold_n must be 15")
        if self.sensor.timeout_ms != 1000:
            raise ValueError("timeout_ms must be 1000")
        if abs(self.estimate.confidence_threshold - 0.70) > 1e-9:
            raise ValueError("confidence_threshold must be 0.70")

        if self.status == BodyScaleStatus.PASS:
            if self.reject_code != BodyScaleRejectCode.NONE:
                raise ValueError("pass status requires reject_code=NONE")
            if not self.alignment.alignment_ready:
                raise ValueError("pass status requires alignment_ready=true")
            if not self.sensor.sensor_available:
                raise ValueError("pass status requires sensor_available=true")
            if not self.sensor.distance_in_range:
                raise ValueError("pass status requires distance_in_range=true")
            if self.estimate.height_cm is None:
                raise ValueError("pass status requires height_cm")
            if self.estimate.confidence < self.estimate.confidence_threshold:
                raise ValueError("pass status requires confidence >= threshold")
        if self.status == BodyScaleStatus.REJECT:
            if self.reject_code == BodyScaleRejectCode.NONE:
                raise ValueError("reject status requires reject_code != NONE")
            if (
                self.reject_code == BodyScaleRejectCode.BODY_OUT_OF_FRAME
                and self.alignment.alignment_ready
            ):
                raise ValueError("BODY_OUT_OF_FRAME requires alignment_ready=false")
            if (
                self.reject_code == BodyScaleRejectCode.DISTANCE_SENSOR_UNAVAILABLE
                and self.sensor.sensor_available
            ):
                raise ValueError(
                    "DISTANCE_SENSOR_UNAVAILABLE requires sensor_available=false"
                )
            if self.reject_code == BodyScaleRejectCode.DISTANCE_OUT_OF_RANGE and (
                not self.sensor.sensor_available or self.sensor.distance_in_range
            ):
                raise ValueError(
                    "DISTANCE_OUT_OF_RANGE requires available sensor and invalid distance"
                )
            if self.reject_code == BodyScaleRejectCode.BODY_SCALE_LOW_CONFIDENCE:
                if not self.alignment.alignment_ready:
                    raise ValueError(
                        "BODY_SCALE_LOW_CONFIDENCE requires alignment_ready=true"
                    )
                if not self.sensor.sensor_available:
                    raise ValueError(
                        "BODY_SCALE_LOW_CONFIDENCE requires sensor_available=true"
                    )
                if not self.sensor.distance_in_range:
                    raise ValueError(
                        "BODY_SCALE_LOW_CONFIDENCE requires distance_in_range=true"
                    )
                if self.estimate.height_cm is None:
                    raise ValueError("BODY_SCALE_LOW_CONFIDENCE requires height_cm")
                if self.estimate.confidence >= self.estimate.confidence_threshold:
                    raise ValueError(
                        "BODY_SCALE_LOW_CONFIDENCE requires confidence < threshold"
                    )
        return self


# ---------------------------------------------------------------------------
# Webcam-only beta track (RPi4 sensor station not yet connected)
# Replace assumed_distance_mm with real sensor reading once RPi4 HC-SR04 is active.
# ---------------------------------------------------------------------------

WEBCAM_BETA_SOURCE = "webcam_beta"
WEBCAM_BETA_FALLBACK_FOCAL_PX = 903.0   # 실측 역산값 (h_cam=1200mm, d=3000mm)
WEBCAM_BETA_FALLBACK_DISTANCE_MM = 2000  # Path C 폴백 assumed distance
WEBCAM_BETA_WARNING = (
    "webcam-only (scale-factor mode): provide ref_height_cm for ±0 cm accuracy. "
    "Without ref, world-landmark estimation (±3~5 cm) or pinhole fallback (±8~15 cm) is used."
)

# Scale source labels
SCALE_SOURCE_USER_INPUT = "user_input"
SCALE_SOURCE_WORLD_LANDMARK = "world_landmark"
SCALE_SOURCE_PINHOLE_FALLBACK = "pinhole_fallback"

# Measurement mode labels
MEASUREMENT_MODE_LIVE = "live"
MEASUREMENT_MODE_PHOTO = "photo"
WEBCAM_ACCURACY_MODE_BALANCED = "balanced"       # deprecated alias
WEBCAM_ACCURACY_MODE_STRICT_1PCT = "strict_1pct"  # deprecated alias

# --- accuracy_grade 등급 체계 (절대 오차 기반) ---
WEBCAM_ACCURACY_GRADE_PREMIUM = "premium"    # 매장 센서형: 핵심 ±1.0cm, 둘레 ±2.0cm
WEBCAM_ACCURACY_GRADE_STANDARD = "standard"  # 온라인 웹캠: 핵심 ±2.0cm, 둘레 ±3.5cm
WEBCAM_ACCURACY_GRADE_ESTIMATE = "estimate"  # 키 미입력: 핵심 ±5.0cm, 둘레 ±8.0cm
WEBCAM_ENV_STANDARD_INDOOR = "standard_indoor"
WEBCAM_ENV_VARIED_INDOOR = "varied_indoor"
WEBCAM_ENV_EXTREME = "extreme"
WEBCAM_CLOTHING_OUTLINE_MODE_LANDMARK_PROXY_EXPERIMENTAL = (
    "landmark_proxy_experimental"
)
WEBCAM_TEMPORAL_FUSION_MEDIAN = "median"
WEBCAM_TEMPORAL_FUSION_TRIMMED_MEAN = "trimmed_mean"
WEBCAM_TEMPORAL_FUSION_HYBRID = "median_trimmed_hybrid"


class WebcamBodyScalePolicyInputV1(BaseModel):
    """Runtime policy for accuracy grade operation."""

    model_config = ConfigDict(extra="forbid")

    accuracy_grade: str = Field(
        default=WEBCAM_ACCURACY_GRADE_STANDARD,
        pattern=r"^(premium|standard|estimate)$",
    )


class WebcamBodyScaleQualityGateInputV1(BaseModel):
    """Client-side hard gate snapshot for measurable/not-measurable decision."""

    model_config = ConfigDict(extra="forbid")

    measurable: bool = True
    environment_grade: str = Field(
        default=WEBCAM_ENV_STANDARD_INDOOR,
        pattern=r"^(standard_indoor|varied_indoor|extreme)$",
    )
    hard_gate_passed: bool = True
    stale_landmark_ok: bool = True
    quality_gate_passed: bool = True
    front_side_ready: bool = True
    reasons: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_quality_gate_consistency(self) -> "WebcamBodyScaleQualityGateInputV1":
        if self.measurable and not (
            self.hard_gate_passed
            and self.stale_landmark_ok
            and self.quality_gate_passed
            and self.front_side_ready
        ):
            raise ValueError("measurable=true requires all hard gate flags true")
        if self.environment_grade == WEBCAM_ENV_EXTREME and self.measurable:
            raise ValueError("environment_grade=extreme requires measurable=false")
        return self


class WebcamBodyScaleAlignmentInputV1(BaseModel):
    """Head/foot framing alignment from MediaPipe Pose (landmarks 0, 31/32)."""

    model_config = ConfigDict(extra="forbid")

    head_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    foot_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    pixel_height_px: float = Field(gt=0.0, strict=True)
    shoulder_dist_px: float | None = Field(default=None, ge=0.0, strict=True)
    # Waist is proxied by hip landmark distance (23, 24) in front-view 2D.
    waist_dist_px: float | None = Field(default=None, ge=0.0, strict=True)
    upper_arm_left_px: float | None = Field(default=None, ge=0.0, strict=True)
    upper_arm_right_px: float | None = Field(default=None, ge=0.0, strict=True)
    forearm_left_px: float | None = Field(default=None, ge=0.0, strict=True)
    forearm_right_px: float | None = Field(default=None, ge=0.0, strict=True)
    thigh_left_px: float | None = Field(default=None, ge=0.0, strict=True)
    thigh_right_px: float | None = Field(default=None, ge=0.0, strict=True)
    lower_leg_left_px: float | None = Field(default=None, ge=0.0, strict=True)
    lower_leg_right_px: float | None = Field(default=None, ge=0.0, strict=True)
    torso_left_px: float | None = Field(default=None, ge=0.0, strict=True)
    torso_right_px: float | None = Field(default=None, ge=0.0, strict=True)
    torso_center_px: float | None = Field(default=None, ge=0.0, strict=True)
    inseam_left_px: float | None = Field(default=None, ge=0.0, strict=True)
    inseam_right_px: float | None = Field(default=None, ge=0.0, strict=True)
    clothing_shoulder_outline_px: float | None = Field(default=None, ge=0.0, strict=True)
    clothing_inseam_outline_px: float | None = Field(default=None, ge=0.0, strict=True)
    outline_confidence: float | None = Field(default=None, ge=0.0, le=1.0, strict=True)
    temporal_window_size: int | None = Field(default=None, ge=1, le=120, strict=True)
    temporal_fusion_method: str | None = Field(
        default=None,
        pattern=r"^(median|trimmed_mean|median_trimmed_hybrid)$",
    )
    temporal_trim_ratio: float | None = Field(default=None, ge=0.0, le=0.49, strict=True)
    stable_pass_count: int = Field(ge=0, strict=True)

    # Silhouette-based widths from segmentation mask (body surface boundary).
    silhouette_shoulder_px: float | None = Field(default=None, ge=0.0, strict=True)
    silhouette_waist_px: float | None = Field(default=None, ge=0.0, strict=True)
    silhouette_chest_px: float | None = Field(default=None, ge=0.0, strict=True)
    silhouette_hip_px: float | None = Field(default=None, ge=0.0, strict=True)
    silhouette_mask_available: bool | None = Field(default=None)

    @model_validator(mode="after")
    def validate_positions(self) -> "WebcamBodyScaleAlignmentInputV1":
        if self.foot_y_ratio <= self.head_y_ratio:
            raise ValueError("foot_y_ratio must be greater than head_y_ratio")
        temporal_fields = (
            self.temporal_window_size,
            self.temporal_fusion_method,
            self.temporal_trim_ratio,
        )
        if any(field is not None for field in temporal_fields):
            if self.temporal_window_size is None:
                raise ValueError("temporal_window_size is required when temporal fusion is used")
            if self.temporal_fusion_method is None:
                raise ValueError("temporal_fusion_method is required when temporal fusion is used")
        return self


class WebcamBodyScaleCalibrationV1(BaseModel):
    """Calibration inputs for the webcam-only scale-factor beta track.

    3-Path priority (front → back):
      Path A: ref_height_cm   — direct scale, no error
      Path B: world_height_cm — world landmark estimate, ±3~5 cm
      Path C: pinhole fallback — assumed_distance_mm + fallback_focal_px, ±8~15 cm
    """

    model_config = ConfigDict(extra="forbid")

    # Path A: user-provided real height (most accurate)
    ref_height_cm: float | None = Field(default=None, gt=0.0, le=250.0, strict=True)
    # Optional: for circumference BMI correction
    weight_kg: float | None = Field(default=None, gt=0.0, le=300.0, strict=True)
    # Path B: world landmark–derived height (pre-computed by client)
    world_height_cm: float | None = Field(default=None, gt=0.0, le=250.0, strict=True)
    # Path C: pinhole fallback params (optional; defaults used if None)
    assumed_distance_mm: int | None = Field(default=None, ge=500, le=5000, strict=True)
    fallback_focal_px: float | None = Field(default=None, gt=0.0, strict=True)


class WebcamBodyScaleDepthMetaInputV1(BaseModel):
    """Client-side depth inference metadata (browser benchmark/runtime).

    When depth_source is 'depth_anything_onnx', shoulder_depth_cm and
    waist_depth_cm carry metric-depth-derived body thickness values that
    can replace or supplement the side-alignment pixel-based estimates.
    """

    model_config = ConfigDict(extra="forbid")

    depth_source: str = Field(min_length=1)
    model_variant: str = Field(min_length=1)
    latency_ms: float = Field(ge=0.0, strict=True)
    confidence: float = Field(ge=0.0, le=1.0, strict=True)
    # Depth-model-derived body thickness (front-to-back) at keypoints.
    # Present only when the depth model actually ran (not benchmark-only).
    shoulder_depth_cm: float | None = Field(default=None, ge=0.0, le=100.0, strict=True)
    waist_depth_cm: float | None = Field(default=None, ge=0.0, le=100.0, strict=True)


class WebcamBodyScaleInputV1(BaseModel):
    """Input contract for the webcam-only beta body-scale measurement endpoint."""

    model_config = ConfigDict(extra="forbid")

    contract_version: str = Field(pattern=r"^v1$")
    source: str = Field(pattern=r"^webcam_beta$")
    sample_id: str = Field(min_length=1)
    observed_at: str = Field(min_length=1)
    frame_ts_ms: int = Field(ge=0, strict=True)
    measurement_mode: str | None = Field(default=None, pattern=r"^(live|photo)$")
    alignment: WebcamBodyScaleAlignmentInputV1 | None = None
    alignment_front: WebcamBodyScaleAlignmentInputV1 | None = None
    alignment_side: WebcamBodyScaleAlignmentInputV1 | None = None
    policy: WebcamBodyScalePolicyInputV1 | None = None
    quality_gate: WebcamBodyScaleQualityGateInputV1 | None = None
    depth_meta: WebcamBodyScaleDepthMetaInputV1 | None = None
    calibration: WebcamBodyScaleCalibrationV1

    @model_validator(mode="after")
    def validate_alignment_views(self) -> "WebcamBodyScaleInputV1":
        if self.alignment is None and self.alignment_front is None:
            raise ValueError("alignment_front (or legacy alignment) is required")
        return self


class WebcamBodyScaleAlignmentStateV1(BaseModel):
    """Framing gate result for the webcam-only beta track.

    Uses body-span gate instead of top-8% head gate.
    Calibrated for h_cam=1200mm, d=3000mm, tilt=0° environment:
      - head_max_ratio = 0.40 (nose landmark in upper 40% of frame)
      - body_span_min  = 0.50 (foot_y - head_y >= 50% of frame)
    """

    model_config = ConfigDict(extra="forbid")

    head_max_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    bottom_band_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    body_span_min: float = Field(ge=0.0, le=1.0, strict=True)
    threshold_n: int = Field(ge=1, strict=True)
    stable_pass_count: int = Field(ge=0, strict=True)
    head_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    foot_y_ratio: float = Field(ge=0.0, le=1.0, strict=True)
    body_span: float = Field(ge=0.0, le=1.0, strict=True)
    head_in_band: bool
    foot_in_bottom_band: bool
    body_span_ok: bool
    alignment_ready: bool

    @model_validator(mode="after")
    def validate_webcam_alignment_state(self) -> "WebcamBodyScaleAlignmentStateV1":
        expected_head = self.head_y_ratio <= self.head_max_ratio
        expected_foot = self.foot_y_ratio >= (1.0 - self.bottom_band_ratio)
        expected_span = (self.foot_y_ratio - self.head_y_ratio) >= self.body_span_min
        if self.head_in_band != expected_head:
            raise ValueError("head_in_band is inconsistent with head_y_ratio")
        if self.foot_in_bottom_band != expected_foot:
            raise ValueError("foot_in_bottom_band is inconsistent with foot_y_ratio")
        if self.body_span_ok != expected_span:
            raise ValueError("body_span_ok is inconsistent with body_span")
        if self.alignment_ready:
            if not (self.head_in_band and self.foot_in_bottom_band and self.body_span_ok):
                raise ValueError(
                    "alignment_ready=true requires head_in_band, foot_in_bottom_band, body_span_ok"
                )
            if self.stable_pass_count < self.threshold_n:
                raise ValueError(
                    "alignment_ready=true requires stable_pass_count >= threshold_n"
                )
        return self


class WebcamBodyScaleMetaV1(BaseModel):
    """Runtime metadata for the webcam-only scale-factor path."""

    model_config = ConfigDict(extra="forbid")

    source: str = Field(pattern=r"^webcam_beta$")
    scale_cm_per_px: float = Field(gt=0.0, strict=True)
    scale_source: str = Field(min_length=1)  # user_input | world_landmark | pinhole_fallback
    world_height_cm: float | None = Field(default=None, gt=0.0, strict=True)
    depth_source: str | None = None
    depth_model_variant: str | None = None
    depth_latency_ms: float | None = Field(default=None, ge=0.0, strict=True)
    depth_confidence: float | None = Field(default=None, ge=0.0, le=1.0, strict=True)
    depth_assist_evaluated: bool = False
    depth_assist_used: bool = False
    accuracy_grade: str = Field(pattern=r"^(premium|standard|estimate)$")
    accuracy_grade_met: bool
    environment_grade: str = Field(pattern=r"^(standard_indoor|varied_indoor|extreme)$")
    temporal_window_size: int | None = Field(default=None, ge=1, le=120, strict=True)
    temporal_fusion_method: str | None = Field(
        default=None,
        pattern=r"^(median|trimmed_mean|median_trimmed_hybrid)$",
    )
    temporal_trim_ratio: float | None = Field(default=None, ge=0.0, le=0.49, strict=True)
    clothing_outline_mode: str = Field(min_length=1)
    beta_warning: str


class WebcamBodyPartEstimateV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    width_cm: float | None = Field(default=None, ge=0.0, strict=True)
    depth_cm: float | None = Field(default=None, ge=0.0, strict=True)
    circumference_cm: float | None = Field(default=None, ge=0.0, strict=True)
    length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    confidence: float = Field(ge=0.0, le=1.0, strict=True)


class WebcamBodyScaleEstimateV1(BaseModel):
    """Estimated body dimensions from webcam-only scale-factor measurement."""

    model_config = ConfigDict(extra="forbid")

    scale_cm_per_px: float = Field(gt=0.0, strict=True)
    pixel_height_px: float = Field(gt=0.0, strict=True)
    scale_source: str = Field(min_length=1)  # user_input | world_landmark | pinhole_fallback
    measurement_mode: str = Field(min_length=1)  # live | photo
    height_cm: float | None = Field(default=None, gt=0.0, strict=True)
    shoulder_width_cm: float | None = Field(default=None, ge=0.0, strict=True)
    waist_width_cm: float | None = Field(default=None, ge=0.0, strict=True)
    shoulder_circumference_cm: float | None = Field(default=None, ge=0.0, strict=True)
    waist_circumference_cm: float | None = Field(default=None, ge=0.0, strict=True)
    upper_arm_left_cm: float | None = Field(default=None, ge=0.0, strict=True)
    upper_arm_right_cm: float | None = Field(default=None, ge=0.0, strict=True)
    forearm_left_cm: float | None = Field(default=None, ge=0.0, strict=True)
    forearm_right_cm: float | None = Field(default=None, ge=0.0, strict=True)
    arm_left_length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    arm_right_length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    thigh_left_cm: float | None = Field(default=None, ge=0.0, strict=True)
    thigh_right_cm: float | None = Field(default=None, ge=0.0, strict=True)
    lower_leg_left_cm: float | None = Field(default=None, ge=0.0, strict=True)
    lower_leg_right_cm: float | None = Field(default=None, ge=0.0, strict=True)
    leg_left_length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    leg_right_length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    torso_left_cm: float | None = Field(default=None, ge=0.0, strict=True)
    torso_right_cm: float | None = Field(default=None, ge=0.0, strict=True)
    torso_length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    inseam_left_cm: float | None = Field(default=None, ge=0.0, strict=True)
    inseam_right_cm: float | None = Field(default=None, ge=0.0, strict=True)
    inseam_length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    clothing_shoulder_width_cm: float | None = Field(default=None, ge=0.0, strict=True)
    clothing_inseam_length_cm: float | None = Field(default=None, ge=0.0, strict=True)
    outline_confidence: float | None = Field(default=None, ge=0.0, le=1.0, strict=True)
    body_parts: dict[str, WebcamBodyPartEstimateV1] = Field(default_factory=dict)
    views_completed: bool = False
    quality_gate_reasons: list[str] = Field(default_factory=list)
    accuracy_grade_met: bool = False
    confidence: float = Field(ge=0.0, le=1.0, strict=True)
    confidence_threshold: float = Field(gt=0.0, le=1.0, strict=True)


class WebcamBodyScaleMeasurementV1(BaseModel):
    """Output contract for the webcam-only beta body-scale measurement."""

    model_config = ConfigDict(extra="forbid")

    contract_version: str = Field(pattern=r"^v1$")
    source: str = Field(pattern=r"^webcam_beta$")
    sample_id: str = Field(min_length=1)
    observed_at: str = Field(min_length=1)
    status: BodyScaleStatus
    reject_code: BodyScaleRejectCode
    alignment: WebcamBodyScaleAlignmentStateV1 | None = None  # backward-compatible
    alignment_front: WebcamBodyScaleAlignmentStateV1
    alignment_side: WebcamBodyScaleAlignmentStateV1
    webcam_meta: WebcamBodyScaleMetaV1
    estimate: WebcamBodyScaleEstimateV1

    @model_validator(mode="after")
    def validate_webcam_measurement_consistency(
        self,
    ) -> "WebcamBodyScaleMeasurementV1":
        if self.status == BodyScaleStatus.PASS:
            if self.reject_code != BodyScaleRejectCode.NONE:
                raise ValueError("pass status requires reject_code=NONE")
            if not self.alignment_front.alignment_ready:
                raise ValueError("pass status requires alignment_front_ready=true")
            if not self.alignment_side.alignment_ready:
                raise ValueError("pass status requires alignment_side_ready=true")
            if self.estimate.height_cm is None:
                raise ValueError("pass status requires height_cm")
            if self.estimate.confidence < self.estimate.confidence_threshold:
                raise ValueError("pass status requires confidence >= threshold")
        if self.status == BodyScaleStatus.REJECT:
            if self.reject_code == BodyScaleRejectCode.NONE:
                raise ValueError("reject status requires reject_code != NONE")
            if (
                self.reject_code == BodyScaleRejectCode.BODY_OUT_OF_FRAME
                and self.alignment_front.alignment_ready
                and self.alignment_side.alignment_ready
            ):
                raise ValueError(
                    "BODY_OUT_OF_FRAME requires at least one alignment_ready=false"
                )
            if (
                self.reject_code == BodyScaleRejectCode.BODY_SCALE_LOW_CONFIDENCE
            ):
                if not (
                    self.alignment_front.alignment_ready
                    or self.alignment_side.alignment_ready
                ):
                    raise ValueError(
                        "BODY_SCALE_LOW_CONFIDENCE requires at least one alignment_ready=true"
                    )
                if self.estimate.height_cm is None:
                    raise ValueError(
                        "BODY_SCALE_LOW_CONFIDENCE requires height_cm"
                    )
                if self.estimate.confidence >= self.estimate.confidence_threshold:
                    raise ValueError(
                        "BODY_SCALE_LOW_CONFIDENCE requires confidence < threshold"
                    )
            if self.reject_code == BodyScaleRejectCode.NOT_MEASURABLE:
                if self.estimate.accuracy_grade_met:
                    raise ValueError(
                        "NOT_MEASURABLE requires accuracy_grade_met=false"
                    )
        return self
