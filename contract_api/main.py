from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from contract_api.contracts import (
    BodyScaleInputV1,
    BodyScaleMeasurementV1,
    CaptureQualityResultV1,
    FallbackDecisionV1,
    PreprocessBundleV1,
    WebcamBodyScaleInputV1,
    WebcamBodyScaleMeasurementV1,
)
from contract_api.errors import (
    SchemaMismatchError,
    request_validation_exception_handler,
    schema_mismatch_exception_handler,
)
from contract_api.service import (
    derive_body_scale_measurement,
    derive_fallback_decision,
    derive_preprocess_bundle,
    derive_webcam_body_scale_measurement,
    normalize_body_scale_measurement,
    normalize_capture_contract,
    normalize_webcam_body_scale_measurement,
    validate_contract,
)


app = FastAPI(title="FastAPI Contract Validation Layer", version="v1")
app.add_exception_handler(RequestValidationError, request_validation_exception_handler)
app.add_exception_handler(SchemaMismatchError, schema_mismatch_exception_handler)

# CORS: 로컬 개발 환경 — 모든 오리진 허용 (프로덕션 배포 시 restrict 필요)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,  # "*" origin과 credentials=True는 동시 불가
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/healthz")
def healthcheck() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/v1/contracts/capture-quality/validate")
def validate_capture_quality(payload: dict[str, Any]) -> dict[str, Any]:
    capture = validate_contract(payload, CaptureQualityResultV1)
    if not isinstance(capture, CaptureQualityResultV1):
        raise TypeError(f"Expected CaptureQualityResultV1, got {type(capture).__name__}")

    fallback_decision = derive_fallback_decision(capture)
    preprocess_bundle = derive_preprocess_bundle(capture)

    return {
        "code": "OK",
        "normalized": {
            "capture_quality": normalize_capture_contract(capture),
            "fallback_decision": fallback_decision.model_dump(mode="json"),
            "preprocess_bundle": preprocess_bundle.model_dump(mode="json"),
        },
    }


@app.post("/api/v1/contracts/fallback-decision/validate")
def validate_fallback_decision(payload: dict[str, Any]) -> dict[str, Any]:
    decision = validate_contract(payload, FallbackDecisionV1)
    if not isinstance(decision, FallbackDecisionV1):
        raise TypeError(f"Expected FallbackDecisionV1, got {type(decision).__name__}")
    return {
        "code": "OK",
        "normalized": decision.model_dump(mode="json"),
    }


@app.post("/api/v1/contracts/preprocess-bundle/validate")
def validate_preprocess_bundle(payload: dict[str, Any]) -> dict[str, Any]:
    bundle = validate_contract(payload, PreprocessBundleV1)
    if not isinstance(bundle, PreprocessBundleV1):
        raise TypeError(f"Expected PreprocessBundleV1, got {type(bundle).__name__}")
    return {
        "code": "OK",
        "normalized": bundle.model_dump(mode="json"),
    }


@app.post("/api/v1/contracts/body-scale/measure")
def measure_body_scale(payload: dict[str, Any]) -> dict[str, Any]:
    body_input = validate_contract(payload, BodyScaleInputV1)
    if not isinstance(body_input, BodyScaleInputV1):
        raise TypeError(f"Expected BodyScaleInputV1, got {type(body_input).__name__}")

    measurement = derive_body_scale_measurement(body_input)
    return {
        "code": "OK",
        "normalized": {
            "body_scale_measurement": normalize_body_scale_measurement(measurement),
        },
    }


@app.post("/api/v1/contracts/body-scale/validate")
def validate_body_scale(payload: dict[str, Any]) -> dict[str, Any]:
    measurement = validate_contract(payload, BodyScaleMeasurementV1)
    if not isinstance(measurement, BodyScaleMeasurementV1):
        raise TypeError(f"Expected BodyScaleMeasurementV1, got {type(measurement).__name__}")
    return {
        "code": "OK",
        "normalized": measurement.model_dump(mode="json"),
    }


@app.post("/api/v1/contracts/body-scale/webcam-measure")
def webcam_measure_body_scale(payload: dict[str, Any]) -> dict[str, Any]:
    """Webcam-only beta endpoint (no ToF sensor required).

    Uses pinhole formula with assumed_distance_mm=3000 by default (3 m).
    Replace with real sensor distance once STM32 hardware is connected.
    """
    body_input = validate_contract(payload, WebcamBodyScaleInputV1)
    if not isinstance(body_input, WebcamBodyScaleInputV1):
        raise TypeError(f"Expected WebcamBodyScaleInputV1, got {type(body_input).__name__}")

    measurement = derive_webcam_body_scale_measurement(
        body_input,
        measurement_mode=body_input.measurement_mode or "live",
    )
    if not isinstance(measurement, WebcamBodyScaleMeasurementV1):
        raise TypeError(f"Expected WebcamBodyScaleMeasurementV1, got {type(measurement).__name__}")

    return {
        "code": "OK",
        "normalized": {
            "webcam_body_scale_measurement": normalize_webcam_body_scale_measurement(
                measurement
            ),
        },
    }
