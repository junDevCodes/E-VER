"""신체 측정 서비스 단위 테스트이다."""

from __future__ import annotations

import pytest

from app.schemas.measurement import MeasurementInput, MeasurementResult
from app.services import measurement as measurement_service


def _랜드마크_샘플() -> list[dict[str, float]]:
    """테스트용 랜드마크 세트를 생성한다."""
    landmarks = [{"x": 0.5, "y": 0.1} for _ in range(33)]
    landmarks[0] = {"x": 0.5, "y": 0.08}
    landmarks[11] = {"x": 0.4, "y": 0.2}
    landmarks[12] = {"x": 0.6, "y": 0.2}
    landmarks[23] = {"x": 0.42, "y": 0.5}
    landmarks[24] = {"x": 0.58, "y": 0.5}
    landmarks[27] = {"x": 0.44, "y": 0.9}
    landmarks[28] = {"x": 0.56, "y": 0.9}
    landmarks[31] = {"x": 0.44, "y": 0.95}
    landmarks[32] = {"x": 0.56, "y": 0.95}
    return landmarks


def test_랜드마크_기반_신체_측정() -> None:
    """랜드마크에서 의류 추천에 필요한 픽셀 측정을 계산해야 한다."""
    input_data = MeasurementInput(
        height_cm=175,
        weight_kg=70,
        landmarks=_랜드마크_샘플(),
    )

    front_alignment = measurement_service._build_front_alignment(input_data)

    assert front_alignment["pixel_height_px"] == 870.0
    assert front_alignment["shoulder_dist_px"] == 200.0
    assert front_alignment["waist_dist_px"] == 160.0
    assert front_alignment["torso_center_px"] == 300.7


def test_BMI_보정_계수_계산() -> None:
    """BMI가 기준을 넘으면 가슴과 허리 둘레가 보정되어야 한다."""
    result = measurement_service.process_measurement(
        MeasurementInput(height_cm=180, weight_kg=97.2)
    )

    assert result.chest_circumference_cm == 104.0
    assert result.waist_circumference_cm == 85.0
    assert result.recommended_size == "L"


def test_사이즈_추천_로직() -> None:
    """기준 측정값에 맞는 추천 사이즈를 반환해야 한다."""
    assert measurement_service.recommend_size(41.0, None) == "S"
    assert measurement_service.recommend_size(43.0, None) == "M"
    assert measurement_service.recommend_size(None, 100.0) == "L"
    assert measurement_service.recommend_size(None, 112.0) == "2XL"
    assert measurement_service.recommend_size(None, None) == "M"


def test_contract_api_미사용_시_fallback_결과_반환(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """contract_api를 사용할 수 없으면 fallback 계산을 반환해야 한다."""
    monkeypatch.setattr(measurement_service, "_CONTRACT_API_AVAILABLE", False)
    monkeypatch.setattr(
        measurement_service, "_CONTRACT_IMPORT_ERROR", RuntimeError("import error")
    )
    monkeypatch.setattr(measurement_service, "_CONTRACT_IMPORT_WARNING_LOGGED", False)

    result = measurement_service.process_measurement(
        MeasurementInput(height_cm=175, weight_kg=70, shoulder_width_px=200)
    )

    assert result.shoulder_width_cm == 43.8
    assert result.recommended_size == "M"


def test_contract_api_예외_시_fallback_전환(monkeypatch: pytest.MonkeyPatch) -> None:
    """contract_api 계산 중 예외가 나면 fallback으로 전환해야 한다."""

    class _가짜_입력모델:
        @staticmethod
        def model_validate(payload: dict[str, object]) -> dict[str, object]:
            return payload

    monkeypatch.setattr(measurement_service, "_CONTRACT_API_AVAILABLE", True)
    monkeypatch.setattr(measurement_service, "WebcamBodyScaleInputV1", _가짜_입력모델)
    monkeypatch.setattr(
        measurement_service,
        "derive_webcam_body_scale_measurement",
        lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError("contract failure")),
    )

    result = measurement_service.process_measurement(
        MeasurementInput(height_cm=175, weight_kg=70, shoulder_width_px=200)
    )

    assert result.shoulder_width_cm == 43.8
    assert result.waist_circumference_cm == 78.8


def test_contract_결과_빈_값을_fallback으로_보완() -> None:
    """contract_api 결과의 빈 값은 fallback 결과로 보완해야 한다."""
    primary = measurement_service.MeasurementResult(
        shoulder_width_cm=None,
        chest_circumference_cm=98.0,
        waist_circumference_cm=None,
        hip_width_cm=None,
        arm_length_cm=61.0,
    )
    fallback = measurement_service.MeasurementResult(
        shoulder_width_cm=43.8,
        chest_circumference_cm=96.3,
        waist_circumference_cm=78.8,
        hip_width_cm=33.2,
        arm_length_cm=57.8,
    )

    merged = measurement_service._merge_measurement_result(primary, fallback)

    assert merged.shoulder_width_cm == 43.8
    assert merged.chest_circumference_cm == 98.0
    assert merged.waist_circumference_cm == 78.8
    assert merged.hip_width_cm == 33.2
    assert merged.arm_length_cm == 61.0


def test_신규_측정_필드를_레거시_필드와_동기화한다() -> None:
    """신규 필드만 있어도 레거시 접근이 가능해야 한다."""
    result = MeasurementResult(
        hip_circumference_cm=92.0,
        arm_length_left_cm=57.0,
        arm_length_right_cm=59.0,
    )

    assert result.hip_width_cm == 92.0
    assert result.arm_length_cm == 58.0

    legacy_result = MeasurementResult(
        hip_width_cm=94.0,
        arm_length_cm=60.0,
    )

    assert legacy_result.hip_circumference_cm == 94.0
    assert legacy_result.arm_length_left_cm == 60.0
    assert legacy_result.arm_length_right_cm == 60.0
    assert legacy_result.size_recommendation is None
    assert legacy_result.measurements["hip_circumference_cm"] == 94.0


def test_레거시_프론트_호환_필드를_함께_노출한다() -> None:
    """프론트가 기대하는 size_recommendation/measurements 필드를 함께 제공해야 한다."""
    result = MeasurementResult(
        shoulder_width_cm=43.8,
        chest_circumference_cm=96.3,
        recommended_size="M",
    )

    assert result.size_recommendation == "M"
    assert result.measurements == {
        "shoulder_width_cm": 43.8,
        "chest_circumference_cm": 96.3,
    }


def test_비정상_세로_스팬_보정() -> None:
    """발 좌표가 머리보다 위면 세로 스팬을 보정해야 한다."""
    landmarks = [{"x": 0.5, "y": 0.8} for _ in range(33)]
    landmarks[0] = {"x": 0.5, "y": 0.7}
    landmarks[27] = {"x": 0.5, "y": 0.6}
    landmarks[28] = {"x": 0.5, "y": 0.6}
    landmarks[31] = {"x": 0.5, "y": 0.6}
    landmarks[32] = {"x": 0.5, "y": 0.6}

    head_y_ratio, foot_y_ratio = measurement_service._extract_body_vertical_span(
        landmarks
    )

    assert head_y_ratio == 0.7
    assert foot_y_ratio == 0.99


@pytest.mark.parametrize(
    ("estimate", "waist_circumference_cm", "expected_value"),
    [
        ({"shoulder_circumference_cm": 90}, 80.0, 97.2),
        ({"shoulder_circumference_cm": 90}, None, 97.2),
        ({}, 80.0, 93.6),
        ({}, None, 99.0),
    ],
)
def test_가슴둘레_추정_분기(
    estimate: dict[str, float],
    waist_circumference_cm: float | None,
    expected_value: float,
) -> None:
    """가슴 둘레 추정은 입력 조합에 따라 올바른 분기를 타야 한다."""
    assert (
        measurement_service._derive_chest_circumference(
            estimate=estimate,
            height_cm=180,
            waist_circumference_cm=waist_circumference_cm,
        )
        == expected_value
    )
