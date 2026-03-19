"""신체 측정 계산과 contract_api 연동을 처리한다."""

from __future__ import annotations

import logging
import importlib
import sys
from datetime import datetime, timezone
from math import dist
from typing import Any

from app.core.config import MEASUREMENT_DIR
from app.schemas.measurement import MeasurementInput, MeasurementResult

logger = logging.getLogger(__name__)

SIZE_CHART = {
    "S": {"shoulder": (40, 42), "chest": (86, 92), "waist": (72, 78)},
    "M": {"shoulder": (42, 44), "chest": (92, 98), "waist": (78, 84)},
    "L": {"shoulder": (44, 46), "chest": (98, 104), "waist": (84, 90)},
    "XL": {"shoulder": (46, 48), "chest": (104, 110), "waist": (90, 96)},
    "2XL": {"shoulder": (48, 50), "chest": (110, 118), "waist": (96, 104)},
}

FRAME_SCALE_PX = 1000.0
DEFAULT_HEAD_Y_RATIO = 0.1
DEFAULT_FOOT_Y_RATIO = 0.95

_CONTRACT_API_AVAILABLE = False
_CONTRACT_IMPORT_ERROR: Exception | None = None
_CONTRACT_IMPORT_WARNING_LOGGED = False

measurement_module_path = str(MEASUREMENT_DIR)
if measurement_module_path not in sys.path:
    sys.path.append(measurement_module_path)

WebcamBodyScaleInputV1: Any = None
derive_webcam_body_scale_measurement: Any = None
normalize_webcam_body_scale_measurement: Any = None

try:
    contracts_module = importlib.import_module("contract_api.contracts")
    service_module = importlib.import_module("contract_api.service")

    WebcamBodyScaleInputV1 = contracts_module.WebcamBodyScaleInputV1
    derive_webcam_body_scale_measurement = (
        service_module.derive_webcam_body_scale_measurement
    )
    normalize_webcam_body_scale_measurement = (
        service_module.normalize_webcam_body_scale_measurement
    )

    _CONTRACT_API_AVAILABLE = True
except Exception as error:  # pragma: no cover - 폴백 경로 보장을 위한 처리
    _CONTRACT_IMPORT_ERROR = error


def recommend_size(shoulder: float | None, chest: float | None) -> str:
    """측정값 기반 추천 사이즈를 반환한다."""
    reference_value = chest if chest is not None else shoulder
    reference_key = "chest" if chest is not None else "shoulder"

    if reference_value is None:
        return "M"

    for size, ranges in SIZE_CHART.items():
        low, high = ranges[reference_key]
        if low <= reference_value <= high:
            return size

    return "2XL" if reference_value > 110 else "S"


def process_measurement(input_data: MeasurementInput) -> MeasurementResult:
    """입력 데이터를 표준 측정 결과로 변환한다."""
    fallback_result = _process_with_fallback(input_data)
    contract_result = _process_with_contract_api(input_data)
    if contract_result is not None:
        return _merge_measurement_result(contract_result, fallback_result)

    return fallback_result


def _process_with_contract_api(
    input_data: MeasurementInput,
) -> MeasurementResult | None:
    """contract_api 사용 가능 시 측정 결과를 생성한다."""
    global _CONTRACT_IMPORT_WARNING_LOGGED

    if not _CONTRACT_API_AVAILABLE:
        if _CONTRACT_IMPORT_ERROR is not None and not _CONTRACT_IMPORT_WARNING_LOGGED:
            logger.warning(
                "contract_api를 불러오지 못해 폴백 측정을 사용합니다: %s",
                _CONTRACT_IMPORT_ERROR,
            )
            _CONTRACT_IMPORT_WARNING_LOGGED = True
        return None

    if not _can_build_contract_payload(input_data):
        return None

    try:
        payload = _build_contract_payload(input_data)
        measurement_input = WebcamBodyScaleInputV1.model_validate(payload)
        measurement = derive_webcam_body_scale_measurement(
            measurement_input,
            measurement_mode=payload["measurement_mode"],
        )
        normalized = normalize_webcam_body_scale_measurement(measurement)
        estimate = normalized["estimate"]
    except Exception as error:
        logger.warning("contract_api 측정에 실패해 폴백 계산으로 전환합니다: %s", error)
        return None

    shoulder_width_cm = _round_or_none(estimate.get("shoulder_width_cm"))
    waist_circumference_cm = _round_or_none(estimate.get("waist_circumference_cm"))
    hip_width_cm = _round_or_none(estimate.get("waist_width_cm"))
    arm_length_cm = _average_optional(
        _to_float(estimate.get("arm_left_length_cm")),
        _to_float(estimate.get("arm_right_length_cm")),
    )
    chest_circumference_cm = _derive_chest_circumference(
        estimate=estimate,
        height_cm=input_data.height_cm,
        waist_circumference_cm=waist_circumference_cm,
    )

    return MeasurementResult(
        shoulder_width_cm=shoulder_width_cm,
        chest_circumference_cm=chest_circumference_cm,
        waist_circumference_cm=waist_circumference_cm,
        hip_width_cm=hip_width_cm,
        arm_length_cm=arm_length_cm,
        recommended_size=recommend_size(shoulder_width_cm, chest_circumference_cm),
    )


def _merge_measurement_result(
    primary: MeasurementResult,
    fallback: MeasurementResult,
) -> MeasurementResult:
    """contract_api 결과의 빈 값을 폴백 계산으로 보완한다."""
    shoulder_width_cm = primary.shoulder_width_cm or fallback.shoulder_width_cm
    chest_circumference_cm = (
        primary.chest_circumference_cm or fallback.chest_circumference_cm
    )
    waist_circumference_cm = (
        primary.waist_circumference_cm or fallback.waist_circumference_cm
    )
    hip_width_cm = primary.hip_width_cm or fallback.hip_width_cm
    arm_length_cm = primary.arm_length_cm or fallback.arm_length_cm

    return MeasurementResult(
        shoulder_width_cm=shoulder_width_cm,
        chest_circumference_cm=chest_circumference_cm,
        waist_circumference_cm=waist_circumference_cm,
        hip_width_cm=hip_width_cm,
        arm_length_cm=arm_length_cm,
        recommended_size=recommend_size(shoulder_width_cm, chest_circumference_cm),
    )


def _process_with_fallback(input_data: MeasurementInput) -> MeasurementResult:
    """간단한 비율 기반 추정으로 측정 결과를 생성한다."""
    height_cm = input_data.height_cm
    shoulder_width_cm = round(height_cm * 0.25, 1)
    chest_circumference_cm = round(height_cm * 0.55, 1)
    waist_circumference_cm = round(height_cm * 0.45, 1)
    hip_width_cm = round(height_cm * 0.19, 1)
    arm_length_cm = round(height_cm * 0.33, 1)

    if input_data.weight_kg is not None:
        body_mass_index = input_data.weight_kg / ((height_cm / 100) ** 2)
        if body_mass_index > 25:
            adjustment_factor = 1 + (body_mass_index - 25) * 0.01
            chest_circumference_cm = round(
                chest_circumference_cm * adjustment_factor, 1
            )
            waist_circumference_cm = round(
                waist_circumference_cm * adjustment_factor, 1
            )

    return MeasurementResult(
        shoulder_width_cm=shoulder_width_cm,
        chest_circumference_cm=chest_circumference_cm,
        waist_circumference_cm=waist_circumference_cm,
        hip_width_cm=hip_width_cm,
        arm_length_cm=arm_length_cm,
        recommended_size=recommend_size(shoulder_width_cm, chest_circumference_cm),
    )


def _can_build_contract_payload(input_data: MeasurementInput) -> bool:
    """contract_api 입력으로 변환 가능한지 확인한다."""
    return (
        bool(input_data.landmarks)
        or input_data.shoulder_width_px is not None
        or input_data.hip_width_px is not None
    )


def _build_contract_payload(input_data: MeasurementInput) -> dict[str, Any]:
    """간소화된 입력을 contract_api 형식으로 변환한다."""
    front_alignment = _build_front_alignment(input_data)
    side_alignment = _build_side_alignment(front_alignment)

    return {
        "contract_version": "v1",
        "source": "webcam_beta",
        "sample_id": f"measurement-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}",
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "frame_ts_ms": int(datetime.now(timezone.utc).timestamp() * 1000),
        "measurement_mode": "live",
        "alignment_front": front_alignment,
        "alignment_side": side_alignment,
        "calibration": {
            "ref_height_cm": round(input_data.height_cm, 2),
            "weight_kg": round(input_data.weight_kg, 2)
            if input_data.weight_kg is not None
            else None,
        },
    }


def _build_front_alignment(input_data: MeasurementInput) -> dict[str, Any]:
    """정면 정렬 입력을 구성한다."""
    landmarks = input_data.landmarks or []
    head_y_ratio, foot_y_ratio = _extract_body_vertical_span(landmarks)
    pixel_height_px = max((foot_y_ratio - head_y_ratio) * FRAME_SCALE_PX, 1.0)

    shoulder_dist_px = input_data.shoulder_width_px or _scaled_distance(
        landmarks, 11, 12
    )
    waist_dist_px = input_data.hip_width_px or _scaled_distance(landmarks, 23, 24)

    return {
        "head_y_ratio": head_y_ratio,
        "foot_y_ratio": foot_y_ratio,
        "pixel_height_px": round(pixel_height_px, 3),
        "shoulder_dist_px": shoulder_dist_px,
        "waist_dist_px": waist_dist_px,
        "upper_arm_left_px": _scaled_distance(landmarks, 11, 13),
        "upper_arm_right_px": _scaled_distance(landmarks, 12, 14),
        "forearm_left_px": _scaled_distance(landmarks, 13, 15),
        "forearm_right_px": _scaled_distance(landmarks, 14, 16),
        "thigh_left_px": _scaled_distance(landmarks, 23, 25),
        "thigh_right_px": _scaled_distance(landmarks, 24, 26),
        "lower_leg_left_px": _scaled_distance(landmarks, 25, 27),
        "lower_leg_right_px": _scaled_distance(landmarks, 26, 28),
        "torso_left_px": _scaled_distance(landmarks, 11, 23),
        "torso_right_px": _scaled_distance(landmarks, 12, 24),
        "torso_center_px": _average_optional(
            _scaled_distance(landmarks, 11, 23),
            _scaled_distance(landmarks, 12, 24),
        ),
        "inseam_left_px": _scaled_distance(landmarks, 23, 27),
        "inseam_right_px": _scaled_distance(landmarks, 24, 28),
        "clothing_shoulder_outline_px": shoulder_dist_px,
        "clothing_inseam_outline_px": _average_optional(
            _scaled_distance(landmarks, 23, 27),
            _scaled_distance(landmarks, 24, 28),
        ),
        "outline_confidence": 0.82,
        "temporal_window_size": 10,
        "temporal_fusion_method": "median",
        "stable_pass_count": 10,
        "silhouette_shoulder_px": shoulder_dist_px,
        "silhouette_waist_px": waist_dist_px,
        "silhouette_mask_available": shoulder_dist_px is not None
        or waist_dist_px is not None,
    }


def _build_side_alignment(front_alignment: dict[str, Any]) -> dict[str, Any]:
    """측면 정렬 입력을 추정값으로 구성한다."""
    shoulder_dist_px = _to_float(front_alignment.get("shoulder_dist_px"))
    waist_dist_px = _to_float(front_alignment.get("waist_dist_px"))

    side_shoulder = (
        round(shoulder_dist_px * 0.42, 3) if shoulder_dist_px is not None else None
    )
    side_waist = round(waist_dist_px * 0.55, 3) if waist_dist_px is not None else None

    return {
        "head_y_ratio": front_alignment["head_y_ratio"],
        "foot_y_ratio": front_alignment["foot_y_ratio"],
        "pixel_height_px": front_alignment["pixel_height_px"],
        "shoulder_dist_px": side_shoulder,
        "waist_dist_px": side_waist,
        "outline_confidence": 0.75,
        "temporal_window_size": 10,
        "temporal_fusion_method": "median",
        "stable_pass_count": 10,
    }


def _extract_body_vertical_span(
    landmarks: list[dict[str, float | int | None]],
) -> tuple[float, float]:
    """랜드마크에서 머리와 발 비율을 추출한다."""
    head_candidates = [
        _landmark_value(landmarks, 0, "y"),
        _landmark_value(landmarks, 11, "y"),
        _landmark_value(landmarks, 12, "y"),
    ]
    foot_candidates = [
        _landmark_value(landmarks, 31, "y"),
        _landmark_value(landmarks, 32, "y"),
        _landmark_value(landmarks, 27, "y"),
        _landmark_value(landmarks, 28, "y"),
    ]

    head_values = [value for value in head_candidates if value is not None]
    foot_values = [value for value in foot_candidates if value is not None]

    head_y_ratio = min(head_values) if head_values else DEFAULT_HEAD_Y_RATIO
    foot_y_ratio = max(foot_values) if foot_values else DEFAULT_FOOT_Y_RATIO

    if foot_y_ratio <= head_y_ratio:
        foot_y_ratio = min(head_y_ratio + 0.8, 0.99)

    return round(head_y_ratio, 4), round(foot_y_ratio, 4)


def _scaled_distance(
    landmarks: list[dict[str, float | int | None]],
    start_index: int,
    end_index: int,
) -> float | None:
    """정규화 랜드마크 좌표를 pseudo pixel 거리로 변환한다."""
    start = _landmark_point(landmarks, start_index)
    end = _landmark_point(landmarks, end_index)
    if start is None or end is None:
        return None

    return round(dist(start, end) * FRAME_SCALE_PX, 3)


def _landmark_point(
    landmarks: list[dict[str, float | int | None]],
    index: int,
) -> tuple[float, float] | None:
    """지정 인덱스의 랜드마크 좌표를 반환한다."""
    x_value = _landmark_value(landmarks, index, "x")
    y_value = _landmark_value(landmarks, index, "y")
    if x_value is None or y_value is None:
        return None

    return x_value, y_value


def _landmark_value(
    landmarks: list[dict[str, float | int | None]],
    index: int,
    key: str,
) -> float | None:
    """랜드마크 단일 값을 float으로 변환한다."""
    if index >= len(landmarks):
        return None

    value = landmarks[index].get(key)
    return _to_float(value)


def _derive_chest_circumference(
    estimate: dict[str, Any],
    height_cm: float,
    waist_circumference_cm: float | None,
) -> float:
    """contract_api 결과를 기반으로 가슴 둘레를 추정한다."""
    shoulder_circumference_cm = _to_float(estimate.get("shoulder_circumference_cm"))

    if shoulder_circumference_cm is not None and waist_circumference_cm is not None:
        return round(
            max(shoulder_circumference_cm * 1.08, waist_circumference_cm * 1.1), 1
        )

    if shoulder_circumference_cm is not None:
        return round(shoulder_circumference_cm * 1.08, 1)

    if waist_circumference_cm is not None:
        return round(max(waist_circumference_cm * 1.12, height_cm * 0.52), 1)

    return round(height_cm * 0.55, 1)


def _average_optional(first: float | None, second: float | None) -> float | None:
    """두 선택적 값의 평균을 반환한다."""
    values = [value for value in (first, second) if value is not None]
    if not values:
        return None

    return round(sum(values) / len(values), 1)


def _round_or_none(value: Any) -> float | None:
    """숫자 값을 소수점 한 자리까지 반올림한다."""
    number = _to_float(value)
    return round(number, 1) if number is not None else None


def _to_float(value: Any) -> float | None:
    """임의 값을 float으로 변환한다."""
    if value is None:
        return None

    try:
        return float(value)
    except (TypeError, ValueError):
        return None
