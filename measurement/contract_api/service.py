from __future__ import annotations

import math
from pathlib import Path
from typing import cast
from uuid import NAMESPACE_URL, uuid5

from pydantic import BaseModel, ValidationError

from contract_api.contracts import (
    BodyScaleInputV1,
    BodyScaleMeasurementV1,
    BodyScaleRejectCode,
    BodyScaleStatus,
    CaptureQualityResultV1,
    FallbackDecisionV1,
    FallbackReasonCode,
    GateStatus,
    MEASUREMENT_MODE_LIVE,
    PreprocessBundleV1,
    RejectCode,
    RuleHit,
    SCALE_SOURCE_PINHOLE_FALLBACK,
    SCALE_SOURCE_USER_INPUT,
    SCALE_SOURCE_WORLD_LANDMARK,
    WEBCAM_ACCURACY_GRADE_ESTIMATE,
    WEBCAM_ACCURACY_GRADE_PREMIUM,
    WEBCAM_ACCURACY_GRADE_STANDARD,
    WEBCAM_BETA_FALLBACK_DISTANCE_MM,
    WEBCAM_BETA_FALLBACK_FOCAL_PX,
    WEBCAM_BETA_WARNING,
    WEBCAM_CLOTHING_OUTLINE_MODE_LANDMARK_PROXY_EXPERIMENTAL,
    WEBCAM_ENV_EXTREME,
    WEBCAM_ENV_STANDARD_INDOOR,
    WEBCAM_ENV_VARIED_INDOOR,
    WebcamBodyScaleAlignmentInputV1,
    WebcamBodyScaleEstimateV1,
    WebcamBodyScaleInputV1,
    WebcamBodyScaleMeasurementV1,
    WebcamBodyScaleMetaV1,
)
from contract_api.errors import SchemaMismatchError, format_pydantic_errors


QUALITY_THRESHOLDS = {
    "kp_conf_min": 0.60,
    "motion_max": 0.015,
    "luma_min": 60.0,
    "luma_max": 200.0,
    "blur_min": 80.0,
}


BODY_SCALE_THRESHOLDS = {
    "top_band_ratio": 0.08,
    "bottom_band_ratio": 0.08,
    "alignment_threshold_n": 15,
    "distance_min_mm": 1200,
    "distance_max_mm": 3000,
    "sensor_timeout_ms": 1000,
    "confidence_min": 0.70,
}


def validate_contract(
    payload: dict[str, object], model_type: type[BaseModel]
) -> BaseModel:
    try:
        return model_type.model_validate(payload)
    except ValidationError as exc:
        raise SchemaMismatchError(format_pydantic_errors(exc.errors())) from exc


def _rule_hits_from_capture(capture: CaptureQualityResultV1) -> list[RuleHit]:
    hits: list[RuleHit] = []

    if capture.quality.kp_conf_mean < QUALITY_THRESHOLDS["kp_conf_min"]:
        hits.append(RuleHit.R1)
    if capture.quality.motion_score >= QUALITY_THRESHOLDS["motion_max"]:
        hits.append(RuleHit.R2)
    if not (
        QUALITY_THRESHOLDS["luma_min"]
        <= capture.quality.luma_mean
        <= QUALITY_THRESHOLDS["luma_max"]
    ):
        hits.append(RuleHit.R3)
    if capture.quality.blur_score < QUALITY_THRESHOLDS["blur_min"]:
        hits.append(RuleHit.R4)

    return hits


def _reason_codes_from_capture(
    capture: CaptureQualityResultV1, rule_hits: list[RuleHit]
) -> list[FallbackReasonCode]:
    reason_codes: list[FallbackReasonCode] = []
    if capture.gate.reject_code == RejectCode.LOW_LIGHT:
        reason_codes.append(FallbackReasonCode.LOW_LIGHT)
    if capture.gate.reject_code == RejectCode.MOTION_BLUR:
        reason_codes.append(FallbackReasonCode.MOTION_BLUR)
    if capture.gate.reject_code == RejectCode.UNSTABLE_POSE:
        reason_codes.append(FallbackReasonCode.UNSTABLE_POSE)

    rule_reason_map = {
        RuleHit.R1: FallbackReasonCode.RULE_R1,
        RuleHit.R2: FallbackReasonCode.RULE_R2,
        RuleHit.R3: FallbackReasonCode.RULE_R3,
        RuleHit.R4: FallbackReasonCode.RULE_R4,
    }
    for hit in rule_hits:
        reason_codes.append(rule_reason_map[hit])

    return reason_codes


def derive_fallback_decision(capture: CaptureQualityResultV1) -> FallbackDecisionV1:
    rule_hits = _rule_hits_from_capture(capture)
    fallback_required = len(rule_hits) >= 2
    reason_codes = _reason_codes_from_capture(capture, rule_hits)

    confidence = 0.35 + 0.15 * len(rule_hits)
    if capture.gate.status == GateStatus.REJECT:
        confidence += 0.10
    if capture.gate.status == GateStatus.PASS and not rule_hits:
        confidence = 0.98
    confidence = max(0.0, min(0.99, confidence))

    return FallbackDecisionV1(
        contract_version="v1",
        fallback=fallback_required,
        rule_hits=rule_hits,
        reason_codes=reason_codes,
        confidence=round(confidence, 3),
    )


def derive_preprocess_bundle(capture: CaptureQualityResultV1) -> PreprocessBundleV1:
    source_name = Path(capture.metadata.source_log).name
    sample_id = source_name.rsplit(".", maxsplit=1)[0]
    trace_id = f"trace-{uuid5(NAMESPACE_URL, capture.metadata.source_log).hex[:12]}"

    return PreprocessBundleV1(
        contract_version="v1",
        trace_id=trace_id,
        sample_id=sample_id,
        artifacts={
            "video_path": f"videos/{sample_id}.mp4",
            "masked_video_path": f"videos_masked/{sample_id}.mp4",
            "mask_video_path": f"videos_mask/{sample_id}.mp4",
            "dwpose_video_path": f"videos_dwpose/{sample_id}.mp4",
            "test_pairs_path": "test_pairs.txt",
        },
        pose_meta={
            "fps": 30.0,
            "resolution": capture.metadata.resolution,
            "frame_count": None,
        },
        human_parse_uri=None,
        cloth_mask_uri=None,
    )


def normalize_capture_contract(capture: CaptureQualityResultV1) -> dict[str, object]:
    return capture.model_dump(mode="json")


def _build_body_alignment_state(body_input: BodyScaleInputV1) -> dict[str, object]:
    alignment = body_input.alignment
    top_band_ratio = BODY_SCALE_THRESHOLDS["top_band_ratio"]
    bottom_band_ratio = BODY_SCALE_THRESHOLDS["bottom_band_ratio"]
    threshold_n = BODY_SCALE_THRESHOLDS["alignment_threshold_n"]

    head_in_top_band = alignment.head_y_ratio <= top_band_ratio
    foot_in_bottom_band = alignment.foot_y_ratio >= (1.0 - bottom_band_ratio)
    alignment_ready = (
        head_in_top_band
        and foot_in_bottom_band
        and alignment.stable_pass_count >= threshold_n
    )

    return {
        "top_band_ratio": top_band_ratio,
        "bottom_band_ratio": bottom_band_ratio,
        "threshold_n": threshold_n,
        "stable_pass_count": alignment.stable_pass_count,
        "head_y_ratio": alignment.head_y_ratio,
        "foot_y_ratio": alignment.foot_y_ratio,
        "head_in_top_band": head_in_top_band,
        "foot_in_bottom_band": foot_in_bottom_band,
        "alignment_ready": alignment_ready,
    }


def _build_body_sensor_state(body_input: BodyScaleInputV1) -> dict[str, object]:
    sensor = body_input.sensor
    timeout_ms = BODY_SCALE_THRESHOLDS["sensor_timeout_ms"]
    age_ms = max(0, body_input.frame_ts_ms - sensor.ts_ms)

    status_ok = sensor.status.upper() == "OK"
    sensor_available = (
        status_ok
        and age_ms <= timeout_ms
        and sensor.distance_mm is not None
        and sensor.quality is not None
    )

    distance_in_range = False
    if sensor_available and sensor.distance_mm is not None:
        distance_in_range = (
            BODY_SCALE_THRESHOLDS["distance_min_mm"]
            <= sensor.distance_mm
            <= BODY_SCALE_THRESHOLDS["distance_max_mm"]
        )

    return {
        "ts_ms": sensor.ts_ms,
        "frame_ts_ms": body_input.frame_ts_ms,
        "age_ms": age_ms,
        "timeout_ms": timeout_ms,
        "status": sensor.status,
        "sensor_available": sensor_available,
        "distance_mm": sensor.distance_mm if sensor_available else None,
        "quality": sensor.quality if sensor_available else None,
        "distance_in_range": distance_in_range,
    }


def _compute_body_confidence(
    stable_pass_count: int, sensor_quality: float, distance_mm: int
) -> float:
    threshold_n = BODY_SCALE_THRESHOLDS["alignment_threshold_n"]
    distance_min = BODY_SCALE_THRESHOLDS["distance_min_mm"]
    distance_max = BODY_SCALE_THRESHOLDS["distance_max_mm"]

    alignment_factor = min(1.0, stable_pass_count / float(threshold_n))
    distance_mid = (distance_min + distance_max) / 2.0
    distance_half_span = (distance_max - distance_min) / 2.0
    distance_factor = 0.0
    if distance_half_span > 0:
        distance_factor = max(
            0.0, 1.0 - (abs(distance_mm - distance_mid) / distance_half_span)
        )

    confidence = (
        (0.50 * sensor_quality) + (0.30 * alignment_factor) + (0.20 * distance_factor)
    )
    return round(max(0.0, min(0.99, confidence)), 3)


def derive_body_scale_measurement(
    body_input: BodyScaleInputV1,
) -> BodyScaleMeasurementV1:
    alignment_state = _build_body_alignment_state(body_input)
    sensor_state = _build_body_sensor_state(body_input)

    estimate_distance_mm = (
        sensor_state["distance_mm"] if sensor_state["sensor_available"] else None
    )
    estimate_height_cm: float | None = None
    confidence = 0.0

    prerequisites_ready = (
        alignment_state["alignment_ready"]
        and sensor_state["sensor_available"]
        and sensor_state["distance_in_range"]
    )
    if prerequisites_ready:
        assert isinstance(estimate_distance_mm, int)
        pixel_height_px = body_input.alignment.pixel_height_px
        estimate_height_cm = round(
            ((estimate_distance_mm * pixel_height_px) / body_input.calibration.focal_px)
            / 10.0,
            2,
        )
        sensor_quality = cast(float, sensor_state["quality"])
        confidence = _compute_body_confidence(
            body_input.alignment.stable_pass_count,
            sensor_quality,
            estimate_distance_mm,
        )

    status = BodyScaleStatus.REJECT
    reject_code = BodyScaleRejectCode.BODY_OUT_OF_FRAME

    if not alignment_state["alignment_ready"]:
        reject_code = BodyScaleRejectCode.BODY_OUT_OF_FRAME
    elif not sensor_state["sensor_available"]:
        reject_code = BodyScaleRejectCode.DISTANCE_SENSOR_UNAVAILABLE
    elif not sensor_state["distance_in_range"]:
        reject_code = BodyScaleRejectCode.DISTANCE_OUT_OF_RANGE
    elif confidence < BODY_SCALE_THRESHOLDS["confidence_min"]:
        reject_code = BodyScaleRejectCode.BODY_SCALE_LOW_CONFIDENCE
    else:
        status = BodyScaleStatus.PASS
        reject_code = BodyScaleRejectCode.NONE

    if (
        reject_code != BodyScaleRejectCode.BODY_SCALE_LOW_CONFIDENCE
        and status == BodyScaleStatus.REJECT
    ):
        confidence = 0.0

    return BodyScaleMeasurementV1(
        contract_version="v1",
        sample_id=body_input.sample_id,
        observed_at=body_input.observed_at,
        status=status,
        reject_code=reject_code,
        alignment=alignment_state,
        sensor=sensor_state,
        estimate={
            "focal_px": body_input.calibration.focal_px,
            "pixel_height_px": body_input.alignment.pixel_height_px,
            "distance_mm": estimate_distance_mm,
            "height_cm": estimate_height_cm,
            "confidence": confidence,
            "confidence_threshold": BODY_SCALE_THRESHOLDS["confidence_min"],
        },
    )


def normalize_body_scale_measurement(
    measurement: BodyScaleMeasurementV1,
) -> dict[str, object]:
    return measurement.model_dump(mode="json")


# ---------------------------------------------------------------------------
# Webcam-only beta track
# ---------------------------------------------------------------------------

WEBCAM_BODY_SCALE_THRESHOLDS = {
    # h_cam=1200mm, d=3000mm, tilt=0° 환경 기준:
    # head_y_ratio ≈0.31 (FoV_v=50° 계산값) → top 8% 게이트 절대 통과 불가
    # head_max_ratio=0.40: 코 landmark이 화면 상단 40% 이내이면 유효
    "head_max_ratio": 0.40,
    "bottom_band_ratio": 0.08,  # 여전 하단 8%
    "body_span_min": 0.50,       # foot_y - head_y ≥ 50% (body 감지 최소 스팬)
    "alignment_threshold_n": 15,
    "confidence_min": 0.55,
    "confidence_min_strict": 0.90,
    "strict_min_temporal_window": 7,
    "distance_min_mm": 500,
    "distance_max_mm": 5000,
    "depth_latency_budget_ms": 1500.0,
    "depth_confidence_min": 0.60,
}

# Depth ratios calibrated against anthropometric data:
# - Chest depth / biacromial breadth ≈ 0.60 (British adults 50th%ile, RoyMech)
# - Abdominal depth / hip breadth ≈ 0.71 (same source)
# - Normal thorax AP:Lateral = 1:2 (medical standard, soft tissue adds ~0.10)
WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS = {
    "shoulder": 0.60,  # was 0.65; actual biacromial ratio ~0.60
    "waist": 0.71,     # was 0.75; actual abdominal ratio ~0.71
}
# Silhouette-based depth ratios — silhouette widths include soft tissue but
# may include clothing. Ratios kept slightly below measured body surface ratios.
WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE = {
    "shoulder": 0.58,  # was 0.55; silhouette wider than biacromial, ratio ~0.58
    "waist": 0.65,     # was 0.40 (CRITICAL FIX); actual ~0.71, conservatively 0.65
}
DEFAULT_BMI_CIRCUMFERENCE_FACTOR = 0.88  # was 0.80; BMI 22 normal midpoint


def _build_webcam_alignment_state(
    alignment: WebcamBodyScaleAlignmentInputV1,
) -> dict[str, object]:
    """Evaluate head/foot/span framing for h_cam=1200mm tilt=0° environment.

    Gate conditions (AND):
      1. head_y_ratio <= 0.40  (nose landmark in upper 40% of frame)
      2. foot_y_ratio >= 0.92  (foot in lower 8% of frame)
      3. body_span   >= 0.50  (foot_y - head_y >= 50% frame height)
      4. stable_pass_count >= 15
    """
    if alignment is None:
        raise ValueError("alignment is required")
    head_max_ratio = WEBCAM_BODY_SCALE_THRESHOLDS["head_max_ratio"]
    bottom_band_ratio = WEBCAM_BODY_SCALE_THRESHOLDS["bottom_band_ratio"]
    body_span_min = WEBCAM_BODY_SCALE_THRESHOLDS["body_span_min"]
    threshold_n = WEBCAM_BODY_SCALE_THRESHOLDS["alignment_threshold_n"]

    head_in_band = alignment.head_y_ratio <= head_max_ratio
    foot_in_bottom_band = alignment.foot_y_ratio >= (1.0 - bottom_band_ratio)
    body_span = alignment.foot_y_ratio - alignment.head_y_ratio
    body_span_ok = body_span >= body_span_min

    alignment_ready = (
        head_in_band
        and foot_in_bottom_band
        and body_span_ok
        and alignment.stable_pass_count >= threshold_n
    )

    return {
        "head_max_ratio": head_max_ratio,
        "bottom_band_ratio": bottom_band_ratio,
        "body_span_min": body_span_min,
        "threshold_n": threshold_n,
        "stable_pass_count": alignment.stable_pass_count,
        "head_y_ratio": alignment.head_y_ratio,
        "foot_y_ratio": alignment.foot_y_ratio,
        "body_span": round(body_span, 4),
        "head_in_band": head_in_band,
        "foot_in_bottom_band": foot_in_bottom_band,
        "body_span_ok": body_span_ok,
        "alignment_ready": alignment_ready,
    }


def _resolve_webcam_alignments(
    body_input: WebcamBodyScaleInputV1,
) -> tuple[WebcamBodyScaleAlignmentInputV1, WebcamBodyScaleAlignmentInputV1 | None]:
    front_alignment = body_input.alignment_front or body_input.alignment
    side_alignment = body_input.alignment_side
    return front_alignment, side_alignment


def _lerp_bmi_factor(bmi: float, breakpoints: list[tuple[float, float]]) -> float:
    """Linearly interpolate a BMI-based factor from breakpoint pairs.

    Each breakpoint is (bmi_value, factor). Values outside the range are
    clamped to the nearest endpoint.
    """
    if bmi <= breakpoints[0][0]:
        return breakpoints[0][1]
    if bmi >= breakpoints[-1][0]:
        return breakpoints[-1][1]
    for i in range(len(breakpoints) - 1):
        b0, f0 = breakpoints[i]
        b1, f1 = breakpoints[i + 1]
        if b0 <= bmi < b1:
            t = (bmi - b0) / (b1 - b0)
            return f0 + t * (f1 - f0)
    return breakpoints[-1][1]


def bmi_circumference_factor(weight_kg: float, height_cm: float) -> float:
    """Return a BMI-based correction factor for keypoint circumference.

    Continuous linear interpolation between calibrated breakpoints.
    Pure ellipse overestimates real circumference by ~7% (cross-section is
    not a perfect ellipse), so the factor accounts for that geometry offset
    plus BMI-dependent body composition.

    Breakpoints (BMI → factor):
      15.0 → 0.80,  18.5 → 0.84,  22.0 → 0.88,
      25.0 → 0.91,  30.0 → 0.94,  40.0 → 0.96
    """
    if height_cm < 1.0:
        return 1.0
    bmi = weight_kg / ((height_cm / 100.0) ** 2)
    return round(_lerp_bmi_factor(bmi, [
        (15.0, 0.80), (18.5, 0.84), (22.0, 0.88),
        (25.0, 0.91), (30.0, 0.94), (40.0, 0.96),
    ]), 4)


def bmi_circumference_factor_silhouette(weight_kg: float, height_cm: float) -> float:
    """Return a BMI-based correction factor for silhouette-based circumference.

    Silhouette widths already include soft-tissue extent, so the correction
    range is narrower (0.88–0.95) compared to keypoint-based (0.80–0.96).

    Breakpoints (BMI → factor):
      15.0 → 0.88,  18.5 → 0.90,  22.0 → 0.91,
      25.0 → 0.92,  30.0 → 0.93,  40.0 → 0.95
    """
    if height_cm < 1.0:
        return 1.0
    bmi = weight_kg / ((height_cm / 100.0) ** 2)
    return round(_lerp_bmi_factor(bmi, [
        (15.0, 0.88), (18.5, 0.90), (22.0, 0.91),
        (25.0, 0.92), (30.0, 0.93), (40.0, 0.95),
    ]), 4)


def _estimate_ellipse_circumference(
    width_cm: float, depth_ratio: float, bmi_factor: float
) -> float:
    """Estimate body-part circumference from front width using an ellipse model."""
    semi_major = width_cm / 2.0
    semi_minor = (width_cm * depth_ratio) / 2.0
    if semi_major <= 0.0 or semi_minor <= 0.0:
        return 0.0

    # Ramanujan's second approximation for ellipse circumference.
    h = ((semi_major - semi_minor) ** 2) / ((semi_major + semi_minor) ** 2)
    circumference = math.pi * (semi_major + semi_minor) * (
        1.0 + (3.0 * h) / (10.0 + math.sqrt(4.0 - (3.0 * h)))
    )
    return round(circumference * bmi_factor, 2)


def _estimate_ellipse_circumference_from_width_depth(
    width_cm: float, depth_cm: float, bmi_factor: float
) -> float:
    semi_major = width_cm / 2.0
    semi_minor = depth_cm / 2.0
    if semi_major <= 0.0 or semi_minor <= 0.0:
        return 0.0
    h = ((semi_major - semi_minor) ** 2) / ((semi_major + semi_minor) ** 2)
    circumference = math.pi * (semi_major + semi_minor) * (
        1.0 + (3.0 * h) / (10.0 + math.sqrt(4.0 - (3.0 * h)))
    )
    return round(circumference * bmi_factor, 2)


def _scale_px_to_cm(length_px: float | None, scale_cm_per_px: float) -> float | None:
    if length_px is None:
        return None
    return round(length_px * scale_cm_per_px, 2)


def _sum_optional(a: float | None, b: float | None) -> float | None:
    if a is None or b is None:
        return None
    return round(a + b, 2)


def _clamp01(value: float) -> float:
    return max(0.0, min(1.0, value))


def _resolve_webcam_policy(body_input: WebcamBodyScaleInputV1) -> dict[str, object]:
    policy = body_input.policy
    accuracy_grade = (
        policy.accuracy_grade if policy is not None else WEBCAM_ACCURACY_GRADE_STANDARD
    )
    return {
        "accuracy_grade": accuracy_grade,
    }


def _resolve_quality_gate(body_input: WebcamBodyScaleInputV1) -> dict[str, object]:
    if body_input.quality_gate is None:
        return {
            "measurable": True,
            "environment_grade": WEBCAM_ENV_STANDARD_INDOOR,
            "hard_gate_passed": True,
            "stale_landmark_ok": True,
            "quality_gate_passed": True,
            "front_side_ready": True,
            "reasons": [],
        }
    gate = body_input.quality_gate
    return {
        "measurable": gate.measurable,
        "environment_grade": gate.environment_grade,
        "hard_gate_passed": gate.hard_gate_passed,
        "stale_landmark_ok": gate.stale_landmark_ok,
        "quality_gate_passed": gate.quality_gate_passed,
        "front_side_ready": gate.front_side_ready,
        "reasons": list(gate.reasons),
    }


def _compute_part_confidence(
    *,
    base_confidence: float,
    scale_source: str,
    temporal_window_size: int | None,
    observed_values: list[float | None],
    outline_confidence: float | None = None,
) -> float:
    source_factor = {
        SCALE_SOURCE_USER_INPUT: 1.00,
        SCALE_SOURCE_WORLD_LANDMARK: 0.92,
        SCALE_SOURCE_PINHOLE_FALLBACK: 0.78,
    }.get(scale_source, 0.75)
    observed_count = sum(1 for value in observed_values if value is not None)
    expected = max(1, len(observed_values))
    availability = observed_count / float(expected)
    temporal_factor = 1.0
    if temporal_window_size is not None:
        temporal_factor = 0.85 + (
            0.15 * min(1.0, temporal_window_size / WEBCAM_BODY_SCALE_THRESHOLDS["strict_min_temporal_window"])
        )
    confidence = base_confidence * (0.65 + (0.35 * availability)) * source_factor * temporal_factor
    if outline_confidence is not None:
        confidence *= 0.90 + (0.10 * _clamp01(outline_confidence))
    return round(_clamp01(confidence), 3)


def _compute_webcam_confidence(
    stable_pass_count: int,
    scale_source: str,
) -> float:
    """
    Confidence breakdown (webcam scale-factor mode):
      60% — source weight (user_input=1.00, world_landmark=0.75, pinhole_fallback=0.40)
      40% — alignment stability (stable_pass_count / threshold_n)
    """
    source_weights: dict[str, float] = {
        SCALE_SOURCE_USER_INPUT:       1.00,
        SCALE_SOURCE_WORLD_LANDMARK:   0.75,
        SCALE_SOURCE_PINHOLE_FALLBACK: 0.40,
    }
    source_factor = source_weights.get(scale_source, 0.40)
    threshold_n = WEBCAM_BODY_SCALE_THRESHOLDS["alignment_threshold_n"]
    alignment_factor = min(1.0, stable_pass_count / float(threshold_n))

    confidence = 0.60 * source_factor + 0.40 * alignment_factor
    return round(max(0.0, min(0.99, confidence)), 3)


def derive_webcam_body_scale_measurement(
    body_input: WebcamBodyScaleInputV1,
    measurement_mode: str = MEASUREMENT_MODE_LIVE,
) -> WebcamBodyScaleMeasurementV1:
    """
    Webcam-only beta path — scale-factor method.

    3-Path priority:
      Path A: ref_height_cm provided  → scale = ref / px  (±0 cm)
      Path B: world_height_cm provided → scale = world / px (±3~5 cm)
      Path C: pinhole fallback         → scale = (assumed * px / focal) / px (±8~15 cm)
    """
    front_alignment, side_alignment = _resolve_webcam_alignments(body_input)
    if front_alignment is None:
        raise ValueError("front alignment is required")

    policy = _resolve_webcam_policy(body_input)
    quality_gate = _resolve_quality_gate(body_input)
    accuracy_grade = cast(str, policy["accuracy_grade"])
    environment_grade = cast(str, quality_gate["environment_grade"])
    quality_gate_reasons = cast(list[str], quality_gate["reasons"])

    alignment_front_state = _build_webcam_alignment_state(front_alignment)
    if side_alignment is not None:
        alignment_side_state = _build_webcam_alignment_state(side_alignment)
    else:
        alignment_side_state = {
            "head_max_ratio": WEBCAM_BODY_SCALE_THRESHOLDS["head_max_ratio"],
            "bottom_band_ratio": WEBCAM_BODY_SCALE_THRESHOLDS["bottom_band_ratio"],
            "body_span_min": WEBCAM_BODY_SCALE_THRESHOLDS["body_span_min"],
            "threshold_n": WEBCAM_BODY_SCALE_THRESHOLDS["alignment_threshold_n"],
            "stable_pass_count": 0,
            "head_y_ratio": 1.0,
            "foot_y_ratio": 0.0,
            "body_span": 0.0,
            "head_in_band": False,
            "foot_in_bottom_band": False,
            "body_span_ok": False,
            "alignment_ready": False,
        }
    calib = body_input.calibration
    pixel_height_px = front_alignment.pixel_height_px

    estimate_height_cm: float
    scale_source: str
    if calib.ref_height_cm is not None:
        estimate_height_cm = calib.ref_height_cm
        scale_source = SCALE_SOURCE_USER_INPUT
    elif calib.world_height_cm is not None:
        estimate_height_cm = round(calib.world_height_cm, 2)
        scale_source = SCALE_SOURCE_WORLD_LANDMARK
    else:
        assumed_dist = (
            calib.assumed_distance_mm
            if calib.assumed_distance_mm is not None
            else WEBCAM_BETA_FALLBACK_DISTANCE_MM
        )
        fallback_focal = (
            calib.fallback_focal_px
            if calib.fallback_focal_px is not None
            else WEBCAM_BETA_FALLBACK_FOCAL_PX
        )
        raw_h = assumed_dist * pixel_height_px / fallback_focal / 10.0
        estimate_height_cm = round(raw_h, 2)
        scale_source = SCALE_SOURCE_PINHOLE_FALLBACK

    temporal_window_candidates = [
        front_alignment.temporal_window_size,
        side_alignment.temporal_window_size if side_alignment is not None else None,
    ]
    temporal_window_values = [v for v in temporal_window_candidates if isinstance(v, int)]
    temporal_window_size = min(temporal_window_values) if temporal_window_values else None
    temporal_fusion_method = (
        front_alignment.temporal_fusion_method
        or (side_alignment.temporal_fusion_method if side_alignment is not None else None)
    )
    temporal_trim_ratio = (
        front_alignment.temporal_trim_ratio
        if front_alignment.temporal_trim_ratio is not None
        else (side_alignment.temporal_trim_ratio if side_alignment is not None else None)
    )

    scale_cm_per_px = round(estimate_height_cm / pixel_height_px, 6)
    if scale_cm_per_px > 10.0:
        quality_gate["measurable"] = False
        quality_gate_reasons.append("SCALE_CM_PER_PX_EXCEEDS_UPPER_BOUND")

    # --- accuracy_grade 등급별 confidence_threshold 및 gate 판정 ---
    GRADE_CONFIDENCE_THRESHOLDS = {
        WEBCAM_ACCURACY_GRADE_PREMIUM: 0.90,
        WEBCAM_ACCURACY_GRADE_STANDARD: 0.70,
        WEBCAM_ACCURACY_GRADE_ESTIMATE: 0.55,
    }
    confidence_threshold = GRADE_CONFIDENCE_THRESHOLDS.get(
        accuracy_grade, WEBCAM_BODY_SCALE_THRESHOLDS["confidence_min"]
    )

    # premium 등급은 ref_height + 센서 트랙 + 전체 게이트 통과를 요구
    # standard 등급은 ref_height + Depth 보조를 요구
    # estimate 등급은 항상 통과 (정확도 낮음)
    grade_gate_passed = bool(quality_gate["measurable"])
    if accuracy_grade == WEBCAM_ACCURACY_GRADE_PREMIUM:
        grade_gate_passed = (
            bool(quality_gate["measurable"])
            and bool(quality_gate["hard_gate_passed"])
            and bool(quality_gate["stale_landmark_ok"])
            and bool(quality_gate["quality_gate_passed"])
            and bool(quality_gate["front_side_ready"])
            and scale_source == SCALE_SOURCE_USER_INPUT
            and (
                temporal_window_size is not None
                and temporal_window_size
                >= WEBCAM_BODY_SCALE_THRESHOLDS["strict_min_temporal_window"]
            )
        )
    elif accuracy_grade == WEBCAM_ACCURACY_GRADE_STANDARD:
        grade_gate_passed = (
            bool(quality_gate["measurable"])
            and bool(quality_gate["hard_gate_passed"])
            and bool(quality_gate["quality_gate_passed"])
            and scale_source in (SCALE_SOURCE_USER_INPUT, SCALE_SOURCE_WORLD_LANDMARK)
        )

    height_cm_out: float | None = None
    shoulder_width_cm: float | None = None
    waist_width_cm: float | None = None
    shoulder_circumference_cm: float | None = None
    waist_circumference_cm: float | None = None
    upper_arm_left_cm: float | None = None
    upper_arm_right_cm: float | None = None
    forearm_left_cm: float | None = None
    forearm_right_cm: float | None = None
    arm_left_length_cm: float | None = None
    arm_right_length_cm: float | None = None
    thigh_left_cm: float | None = None
    thigh_right_cm: float | None = None
    lower_leg_left_cm: float | None = None
    lower_leg_right_cm: float | None = None
    leg_left_length_cm: float | None = None
    leg_right_length_cm: float | None = None
    torso_left_cm: float | None = None
    torso_right_cm: float | None = None
    torso_length_cm: float | None = None
    inseam_left_cm: float | None = None
    inseam_right_cm: float | None = None
    inseam_length_cm: float | None = None
    clothing_shoulder_width_cm: float | None = None
    clothing_inseam_length_cm: float | None = None
    outline_confidence: float | None = None
    shoulder_depth_cm: float | None = None
    waist_depth_cm: float | None = None
    body_parts: dict[str, dict[str, object]] = {}
    confidence = 0.0
    depth_assist_evaluated = False
    depth_assist_used = False

    depth_source = body_input.depth_meta.depth_source if body_input.depth_meta else None
    depth_model_variant = body_input.depth_meta.model_variant if body_input.depth_meta else None
    depth_latency_ms = body_input.depth_meta.latency_ms if body_input.depth_meta else None
    depth_confidence = body_input.depth_meta.confidence if body_input.depth_meta else None
    # Depth-model-derived body thickness (takes priority over side-alignment pixels).
    depth_meta_shoulder_cm = (
        body_input.depth_meta.shoulder_depth_cm if body_input.depth_meta else None
    )
    depth_meta_waist_cm = (
        body_input.depth_meta.waist_depth_cm if body_input.depth_meta else None
    )

    if alignment_front_state["alignment_ready"] and alignment_side_state["alignment_ready"]:
        height_cm_out = round(estimate_height_cm, 2)
        # Prefer silhouette (body surface boundary) over keypoint (joint center).
        _using_silhouette = front_alignment.silhouette_shoulder_px is not None
        shoulder_width_cm = (
            _scale_px_to_cm(front_alignment.silhouette_shoulder_px, scale_cm_per_px)
            if front_alignment.silhouette_shoulder_px is not None
            else _scale_px_to_cm(front_alignment.shoulder_dist_px, scale_cm_per_px)
        )
        waist_width_cm = (
            _scale_px_to_cm(front_alignment.silhouette_waist_px, scale_cm_per_px)
            if front_alignment.silhouette_waist_px is not None
            else _scale_px_to_cm(front_alignment.waist_dist_px, scale_cm_per_px)
        )
        shoulder_depth_cm = _scale_px_to_cm(
            side_alignment.shoulder_dist_px if side_alignment is not None else None,
            scale_cm_per_px,
        )
        waist_depth_cm = _scale_px_to_cm(
            side_alignment.waist_dist_px if side_alignment is not None else None,
            scale_cm_per_px,
        )
        # Prefer depth-model values when available (enables front-only measurement).
        if depth_meta_shoulder_cm is not None:
            shoulder_depth_cm = depth_meta_shoulder_cm
        if depth_meta_waist_cm is not None:
            waist_depth_cm = depth_meta_waist_cm

        upper_arm_left_cm = _scale_px_to_cm(front_alignment.upper_arm_left_px, scale_cm_per_px)
        upper_arm_right_cm = _scale_px_to_cm(front_alignment.upper_arm_right_px, scale_cm_per_px)
        forearm_left_cm = _scale_px_to_cm(front_alignment.forearm_left_px, scale_cm_per_px)
        forearm_right_cm = _scale_px_to_cm(front_alignment.forearm_right_px, scale_cm_per_px)
        arm_left_length_cm = _sum_optional(upper_arm_left_cm, forearm_left_cm)
        arm_right_length_cm = _sum_optional(upper_arm_right_cm, forearm_right_cm)

        thigh_left_cm = _scale_px_to_cm(front_alignment.thigh_left_px, scale_cm_per_px)
        thigh_right_cm = _scale_px_to_cm(front_alignment.thigh_right_px, scale_cm_per_px)
        lower_leg_left_cm = _scale_px_to_cm(front_alignment.lower_leg_left_px, scale_cm_per_px)
        lower_leg_right_cm = _scale_px_to_cm(front_alignment.lower_leg_right_px, scale_cm_per_px)
        leg_left_length_cm = _sum_optional(thigh_left_cm, lower_leg_left_cm)
        leg_right_length_cm = _sum_optional(thigh_right_cm, lower_leg_right_cm)

        torso_left_cm = _scale_px_to_cm(front_alignment.torso_left_px, scale_cm_per_px)
        torso_right_cm = _scale_px_to_cm(front_alignment.torso_right_px, scale_cm_per_px)
        torso_center_cm = _scale_px_to_cm(front_alignment.torso_center_px, scale_cm_per_px)
        if torso_center_cm is not None:
            torso_length_cm = torso_center_cm
        elif torso_left_cm is not None and torso_right_cm is not None:
            torso_length_cm = round((torso_left_cm + torso_right_cm) / 2.0, 2)
        elif torso_left_cm is not None:
            torso_length_cm = torso_left_cm
        elif torso_right_cm is not None:
            torso_length_cm = torso_right_cm

        inseam_left_cm = _scale_px_to_cm(front_alignment.inseam_left_px, scale_cm_per_px)
        inseam_right_cm = _scale_px_to_cm(front_alignment.inseam_right_px, scale_cm_per_px)
        if inseam_left_cm is not None and inseam_right_cm is not None:
            inseam_length_cm = round((inseam_left_cm + inseam_right_cm) / 2.0, 2)
        elif inseam_left_cm is not None:
            inseam_length_cm = inseam_left_cm
        elif inseam_right_cm is not None:
            inseam_length_cm = inseam_right_cm

        clothing_shoulder_width_cm = _scale_px_to_cm(
            front_alignment.clothing_shoulder_outline_px,
            scale_cm_per_px,
        )
        clothing_inseam_length_cm = _scale_px_to_cm(
            front_alignment.clothing_inseam_outline_px,
            scale_cm_per_px,
        )
        if (
            front_alignment.outline_confidence is not None
            and side_alignment is not None
            and side_alignment.outline_confidence is not None
        ):
            outline_confidence = round(
                (front_alignment.outline_confidence + side_alignment.outline_confidence)
                / 2.0,
                3,
            )
        elif front_alignment.outline_confidence is not None:
            outline_confidence = round(front_alignment.outline_confidence, 3)
        elif side_alignment is not None and side_alignment.outline_confidence is not None:
            outline_confidence = round(side_alignment.outline_confidence, 3)

        bmi_factor = DEFAULT_BMI_CIRCUMFERENCE_FACTOR
        if calib.weight_kg is not None:
            if _using_silhouette:
                bmi_factor = bmi_circumference_factor_silhouette(
                    calib.weight_kg, estimate_height_cm
                )
            else:
                bmi_factor = bmi_circumference_factor(calib.weight_kg, estimate_height_cm)

        # Select depth ratios based on silhouette availability.
        _depth_ratios = (
            WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS_SILHOUETTE
            if _using_silhouette
            else WEBCAM_CIRCUMFERENCE_DEPTH_RATIOS
        )

        if shoulder_width_cm is not None and shoulder_depth_cm is not None:
            shoulder_circumference_cm = _estimate_ellipse_circumference_from_width_depth(
                shoulder_width_cm,
                shoulder_depth_cm,
                bmi_factor,
            )
        elif shoulder_width_cm is not None:
            shoulder_circumference_cm = _estimate_ellipse_circumference(
                shoulder_width_cm,
                _depth_ratios["shoulder"],
                bmi_factor,
            )
        if waist_width_cm is not None and waist_depth_cm is not None:
            waist_circumference_cm = _estimate_ellipse_circumference_from_width_depth(
                waist_width_cm,
                waist_depth_cm,
                bmi_factor,
            )
        elif waist_width_cm is not None:
            waist_circumference_cm = _estimate_ellipse_circumference(
                waist_width_cm,
                _depth_ratios["waist"],
                bmi_factor,
            )

        confidence = _compute_webcam_confidence(
            min(
                front_alignment.stable_pass_count,
                side_alignment.stable_pass_count
                if side_alignment is not None
                else alignment_side_state["stable_pass_count"],
            ),
            scale_source,
        )
        if outline_confidence is not None:
            confidence = round(
                max(0.0, min(0.99, confidence * (0.9 + (outline_confidence * 0.1)))),
                3,
            )

        depth_assist_evaluated = (
            body_input.depth_meta is not None and confidence < confidence_threshold
        )
        depth_meta_pass = bool(
            body_input.depth_meta is not None
            and body_input.depth_meta.latency_ms
            <= WEBCAM_BODY_SCALE_THRESHOLDS["depth_latency_budget_ms"]
            and body_input.depth_meta.confidence
            >= WEBCAM_BODY_SCALE_THRESHOLDS["depth_confidence_min"]
        )
        if depth_assist_evaluated and depth_meta_pass:
            depth_assist_used = True
            depth_scale = 1.0 + ((body_input.depth_meta.confidence - 0.5) * 0.20)
            depth_scale = max(0.85, min(1.15, depth_scale))
            if shoulder_depth_cm is not None:
                shoulder_depth_cm = round(shoulder_depth_cm * depth_scale, 2)
            if waist_depth_cm is not None:
                waist_depth_cm = round(waist_depth_cm * depth_scale, 2)
            if shoulder_width_cm is not None and shoulder_depth_cm is not None:
                shoulder_circumference_cm = _estimate_ellipse_circumference_from_width_depth(
                    shoulder_width_cm,
                    shoulder_depth_cm,
                    bmi_factor,
                )
            if waist_width_cm is not None and waist_depth_cm is not None:
                waist_circumference_cm = _estimate_ellipse_circumference_from_width_depth(
                    waist_width_cm,
                    waist_depth_cm,
                    bmi_factor,
                )
            confidence = round(
                min(0.99, confidence + (0.06 * body_input.depth_meta.confidence)),
                3,
            )

        body_parts["shoulder"] = {
            "width_cm": shoulder_width_cm,
            "depth_cm": shoulder_depth_cm,
            "circumference_cm": shoulder_circumference_cm,
            "length_cm": None,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[shoulder_width_cm, shoulder_depth_cm, shoulder_circumference_cm],
            ),
        }
        body_parts["waist"] = {
            "width_cm": waist_width_cm,
            "depth_cm": waist_depth_cm,
            "circumference_cm": waist_circumference_cm,
            "length_cm": None,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[waist_width_cm, waist_depth_cm, waist_circumference_cm],
            ),
        }
        body_parts["arm_left"] = {
            "width_cm": None,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": arm_left_length_cm,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[arm_left_length_cm],
            ),
        }
        body_parts["arm_right"] = {
            "width_cm": None,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": arm_right_length_cm,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[arm_right_length_cm],
            ),
        }
        body_parts["leg_left"] = {
            "width_cm": None,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": leg_left_length_cm,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[leg_left_length_cm],
            ),
        }
        body_parts["leg_right"] = {
            "width_cm": None,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": leg_right_length_cm,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[leg_right_length_cm],
            ),
        }
        body_parts["torso"] = {
            "width_cm": None,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": torso_length_cm,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[torso_length_cm],
            ),
        }
        body_parts["inseam"] = {
            "width_cm": None,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": inseam_length_cm,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[inseam_length_cm],
            ),
        }
        body_parts["clothing_shoulder"] = {
            "width_cm": clothing_shoulder_width_cm,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": None,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[clothing_shoulder_width_cm],
                outline_confidence=outline_confidence,
            ),
        }
        body_parts["clothing_inseam"] = {
            "width_cm": None,
            "depth_cm": None,
            "circumference_cm": None,
            "length_cm": clothing_inseam_length_cm,
            "confidence": _compute_part_confidence(
                base_confidence=confidence,
                scale_source=scale_source,
                temporal_window_size=temporal_window_size,
                observed_values=[clothing_inseam_length_cm],
                outline_confidence=outline_confidence,
            ),
        }

    if environment_grade == WEBCAM_ENV_EXTREME:
        quality_gate_reasons.append("EXTREME_ENVIRONMENT")
    if accuracy_grade == WEBCAM_ACCURACY_GRADE_PREMIUM and not grade_gate_passed:
        quality_gate_reasons.append("PREMIUM_GRADE_GATE_NOT_MET")
    if accuracy_grade == WEBCAM_ACCURACY_GRADE_STANDARD and not grade_gate_passed:
        quality_gate_reasons.append("STANDARD_GRADE_GATE_NOT_MET")
    quality_gate_reasons = list(dict.fromkeys(quality_gate_reasons))

    if not quality_gate["measurable"] or environment_grade == WEBCAM_ENV_EXTREME:
        status = BodyScaleStatus.REJECT
        reject_code = BodyScaleRejectCode.NOT_MEASURABLE
        confidence = 0.0
        height_cm_out = None
        body_parts = {}
    elif accuracy_grade == WEBCAM_ACCURACY_GRADE_PREMIUM and not grade_gate_passed:
        status = BodyScaleStatus.REJECT
        reject_code = BodyScaleRejectCode.NOT_MEASURABLE
        confidence = 0.0
        height_cm_out = None
        body_parts = {}
    elif not alignment_front_state["alignment_ready"] or not alignment_side_state["alignment_ready"]:
        status = BodyScaleStatus.REJECT
        reject_code = BodyScaleRejectCode.BODY_OUT_OF_FRAME
        confidence = 0.0
        height_cm_out = None
        body_parts = {}
    elif confidence < confidence_threshold:
        status = BodyScaleStatus.REJECT
        reject_code = BodyScaleRejectCode.BODY_SCALE_LOW_CONFIDENCE
    else:
        status = BodyScaleStatus.PASS
        reject_code = BodyScaleRejectCode.NONE

    accuracy_grade_met = grade_gate_passed and (status == BodyScaleStatus.PASS)
    webcam_meta = WebcamBodyScaleMetaV1(
        source="webcam_beta",
        scale_cm_per_px=scale_cm_per_px,
        scale_source=scale_source,
        world_height_cm=calib.world_height_cm,
        depth_source=depth_source,
        depth_model_variant=depth_model_variant,
        depth_latency_ms=depth_latency_ms,
        depth_confidence=depth_confidence,
        depth_assist_evaluated=depth_assist_evaluated,
        depth_assist_used=depth_assist_used,
        accuracy_grade=accuracy_grade,
        accuracy_grade_met=accuracy_grade_met,
        environment_grade=environment_grade,
        temporal_window_size=temporal_window_size,
        temporal_fusion_method=temporal_fusion_method,
        temporal_trim_ratio=temporal_trim_ratio,
        clothing_outline_mode=WEBCAM_CLOTHING_OUTLINE_MODE_LANDMARK_PROXY_EXPERIMENTAL,
        beta_warning=WEBCAM_BETA_WARNING,
    )

    estimate = WebcamBodyScaleEstimateV1(
        scale_cm_per_px=scale_cm_per_px,
        pixel_height_px=pixel_height_px,
        scale_source=scale_source,
        measurement_mode=measurement_mode,
        height_cm=height_cm_out,
        shoulder_width_cm=shoulder_width_cm,
        waist_width_cm=waist_width_cm,
        shoulder_circumference_cm=shoulder_circumference_cm,
        waist_circumference_cm=waist_circumference_cm,
        upper_arm_left_cm=upper_arm_left_cm,
        upper_arm_right_cm=upper_arm_right_cm,
        forearm_left_cm=forearm_left_cm,
        forearm_right_cm=forearm_right_cm,
        arm_left_length_cm=arm_left_length_cm,
        arm_right_length_cm=arm_right_length_cm,
        thigh_left_cm=thigh_left_cm,
        thigh_right_cm=thigh_right_cm,
        lower_leg_left_cm=lower_leg_left_cm,
        lower_leg_right_cm=lower_leg_right_cm,
        leg_left_length_cm=leg_left_length_cm,
        leg_right_length_cm=leg_right_length_cm,
        torso_left_cm=torso_left_cm,
        torso_right_cm=torso_right_cm,
        torso_length_cm=torso_length_cm,
        inseam_left_cm=inseam_left_cm,
        inseam_right_cm=inseam_right_cm,
        inseam_length_cm=inseam_length_cm,
        clothing_shoulder_width_cm=clothing_shoulder_width_cm,
        clothing_inseam_length_cm=clothing_inseam_length_cm,
        outline_confidence=outline_confidence,
        body_parts=body_parts,
        views_completed=bool(
            alignment_front_state["alignment_ready"] and alignment_side_state["alignment_ready"]
        ),
        quality_gate_reasons=quality_gate_reasons,
        accuracy_grade_met=accuracy_grade_met,
        confidence=confidence,
        confidence_threshold=confidence_threshold,
    )

    return WebcamBodyScaleMeasurementV1(
        contract_version="v1",
        source="webcam_beta",
        sample_id=body_input.sample_id,
        observed_at=body_input.observed_at,
        status=status,
        reject_code=reject_code,
        alignment=alignment_front_state,  # backward-compatible
        alignment_front=alignment_front_state,  # type: ignore[arg-type]
        alignment_side=alignment_side_state,  # type: ignore[arg-type]
        webcam_meta=webcam_meta,
        estimate=estimate,
    )


def normalize_webcam_body_scale_measurement(
    measurement: WebcamBodyScaleMeasurementV1,
) -> dict[str, object]:
    return measurement.model_dump(mode="json")
