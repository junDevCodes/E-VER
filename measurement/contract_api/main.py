from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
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
    Replace with real sensor distance once RPi4 sensor station is connected.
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


# ── Log save endpoint ──────────────────────────────────────────────────
_LOG_DIR = Path(__file__).resolve().parent.parent / "webcam-baseline" / "logs"


@app.post("/api/v1/logs/save")
def save_runtime_log(payload: dict[str, Any]) -> dict[str, Any]:
    """Save runtime log JSON to webcam-baseline/logs/ directory.

    If the payload contains a ``suggestedFilename`` key the value is used as
    the filename (after sanitisation). This lets the GT benchmark mode write
    descriptive names like ``gt-A-run1-<stamp>.json``.
    """
    import re
    _LOG_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%dT%H%M%S")

    suggested = payload.pop("suggestedFilename", None)
    if suggested and isinstance(suggested, str):
        # Sanitise: keep alphanumerics, hyphens, underscores, dots only
        safe = re.sub(r"[^A-Za-z0-9._-]", "_", suggested)
        # Ensure .json suffix and reasonable length
        if not safe.endswith(".json"):
            safe += ".json"
        filename = safe[:128]
    else:
        filename = f"capture-runtime-log-{stamp}.json"

    filepath = _LOG_DIR / filename
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    return {"code": "OK", "saved_path": str(filepath), "filename": filename}


# ── GT summary endpoint ──────────────────────────────────────────────
_DOCS_DIR = Path(__file__).resolve().parent.parent / "docs"


def _gen_gt_markdown(data: dict[str, Any]) -> str:
    """Generate a GT benchmark markdown report from subject summary data."""
    sid = data.get("subjectId", "unknown")
    gt = data.get("groundTruth", {})
    runs = data.get("runs", [])
    measured_at = data.get("measuredAt", "")
    n = data.get("runsPerSubject", len(runs))

    lines: list[str] = []
    lines.append(f"# {sid.upper()} GT Benchmark Report")
    lines.append("")
    lines.append(f"> 측정일: {measured_at}")
    lines.append(f"> 피험자: {sid.upper()} | 측정 횟수: {len(runs)}/{n}")
    lines.append(f"> 시스템: webcam-baseline | accuracy_grade: standard")
    lines.append("")
    lines.append("---")
    lines.append("")

    # 1. Ground Truth table
    lines.append("## 1. 피험자 실측 (GT)")
    lines.append("")
    gt_items = [
        ("키", "height_cm"),
        ("어깨 너비", "shoulder_width_cm"),
        ("허리(골반) 너비", "hip_width_cm"),
        ("가슴 둘레", "chest_circumference_cm"),
        ("허리 둘레", "waist_circumference_cm"),
        ("왼팔 길이", "arm_left_cm"),
        ("오른팔 길이", "arm_right_cm"),
        ("왼다리 길이", "leg_left_cm"),
        ("오른다리 길이", "leg_right_cm"),
        ("몸통 길이", "torso_length_cm"),
        ("인심 길이", "inseam_length_cm"),
        ("체중", "weight_kg"),
    ]
    lines.append("| 항목 | GT 값 |")
    lines.append("|------|-------|")
    for label, key in gt_items:
        val = gt.get(key)
        unit = "kg" if key == "weight_kg" else "cm"
        lines.append(f"| {label} | {val} {unit} |" if val is not None else f"| {label} | - |")
    lines.append("")

    # 2. System measurement results table
    lines.append("---")
    lines.append("")
    lines.append("## 2. 시스템 측정 결과")
    lines.append("")
    lines.append("| # | 시각 | status | 어깨W | 허리W | 어깨C | 허리C | 팔L | 팔R | 다리L | 다리R | 몸통 | 인심 |")
    lines.append("|---|------|--------|-------|-------|-------|-------|-----|-----|-------|-------|------|------|")
    for r in runs:
        est = r.get("estimate") or {}
        ts_short = r.get("ts", "")
        if "T" in ts_short:
            ts_short = ts_short.split("T")[1][:8]
        rid = r.get("runId", "?")

        def _f(v):
            return f"{v:.2f}" if v is not None else "-"

        lines.append(
            f"| {rid} | {ts_short} | {r.get('status', '-')} "
            f"| {_f(est.get('shoulder_width_cm'))} "
            f"| {_f(est.get('waist_width_cm'))} "
            f"| {_f(est.get('shoulder_circumference_cm'))} "
            f"| {_f(est.get('waist_circumference_cm'))} "
            f"| {_f(est.get('arm_left_length_cm'))} "
            f"| {_f(est.get('arm_right_length_cm'))} "
            f"| {_f(est.get('leg_left_length_cm'))} "
            f"| {_f(est.get('leg_right_length_cm'))} "
            f"| {_f(est.get('torso_length_cm'))} "
            f"| {_f(est.get('inseam_length_cm'))} |"
        )
    lines.append("")

    # 3. Error analysis
    lines.append("---")
    lines.append("")
    lines.append("## 3. GT 대비 오차 분석")
    lines.append("")

    est_keys = [
        ("어깨 너비", "shoulder_width_cm", "shoulder_width_cm"),
        ("허리 너비", "waist_width_cm", "hip_width_cm"),
        ("어깨 둘레", "shoulder_circumference_cm", "chest_circumference_cm"),
        ("허리 둘레", "waist_circumference_cm", "waist_circumference_cm"),
        ("왼팔 길이", "arm_left_length_cm", "arm_left_cm"),
        ("오른팔 길이", "arm_right_length_cm", "arm_right_cm"),
        ("왼다리 길이", "leg_left_length_cm", "leg_left_cm"),
        ("오른다리 길이", "leg_right_length_cm", "leg_right_cm"),
        ("몸통 길이", "torso_length_cm", "torso_length_cm"),
        ("인심 길이", "inseam_length_cm", "inseam_length_cm"),
    ]

    lines.append("| 항목 | GT | 시스템 평균 | SD | 오차(cm) | 오차(%) | 등급 |")
    lines.append("|------|-----|-----------|-----|---------|---------|------|")

    for label, est_key, gt_key in est_keys:
        gt_val = gt.get(gt_key)
        if gt_val is None:
            lines.append(f"| {label} | - | - | - | - | - | - |")
            continue
        vals = []
        for r in runs:
            est = r.get("estimate") or {}
            v = est.get(est_key)
            if v is not None:
                vals.append(v)
        if not vals:
            lines.append(f"| {label} | {gt_val} | - | - | - | - | - |")
            continue
        avg = sum(vals) / len(vals)
        sd = (sum((x - avg) ** 2 for x in vals) / len(vals)) ** 0.5 if len(vals) > 1 else 0
        err = avg - gt_val
        err_pct = (err / gt_val * 100) if gt_val != 0 else 0
        grade = "PASS" if abs(err_pct) <= 3 else "WARN" if abs(err_pct) <= 10 else "FAIL"
        lines.append(
            f"| {label} | {gt_val:.1f} | {avg:.2f} | {sd:.2f} "
            f"| {err:+.2f} | {err_pct:+.1f}% | {grade} |"
        )
    lines.append("")

    # 4. Log file references
    lines.append("---")
    lines.append("")
    lines.append("## 4. 로그 파일 참조")
    lines.append("")
    lines.append("| # | 파일명 |")
    lines.append("|---|--------|")
    for r in runs:
        rid = r.get("runId", "?")
        lines.append(f"| {rid} | `{sid}_gt_log_{rid}.json` |")
    lines.append("")
    lines.append(f"저장 위치: `webcam-baseline/logs/`")

    return "\n".join(lines)


@app.post("/api/v1/gt/save-summary")
def save_gt_summary(payload: dict[str, Any]) -> dict[str, Any]:
    """Save GT benchmark summary as markdown + JSON for a subject.

    Generates:
      - docs/{subjectId}_gt.md  (human-readable report)
      - webcam-baseline/logs/{subjectId}_gt_data.json  (machine-readable)
    """
    import re

    subject_id = payload.get("subjectId", "unknown")
    safe_id = re.sub(r"[^a-z0-9]", "_", subject_id.lower())[:16]

    # Save JSON data
    _LOG_DIR.mkdir(parents=True, exist_ok=True)
    json_filename = f"{safe_id}_gt_data.json"
    json_path = _LOG_DIR / json_filename
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    # Generate and save markdown report
    _DOCS_DIR.mkdir(parents=True, exist_ok=True)
    md_filename = f"{safe_id}_gt.md"
    md_path = _DOCS_DIR / md_filename
    md_content = _gen_gt_markdown(payload)
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(md_content)

    return {
        "code": "OK",
        "md_file": md_filename,
        "json_file": json_filename,
        "md_path": str(md_path),
        "json_path": str(json_path),
    }
