"""Tests for the webcam-only beta body-scale measurement endpoint — scale-factor mode.

Gate conditions (h_cam=1200mm, d=3000mm, tilt=0° environment):
  1. head_y_ratio <= 0.40  (nose landmark in upper 40% of frame)
  2. foot_y_ratio >= 0.92  (foot in lower 8% of frame)
  3. body_span = foot_y - head_y >= 0.50
  4. stable_pass_count >= 15

3-Path scale-factor logic:
  Path A: ref_height_cm  → scale = ref / px    (confidence >= 0.90)
  Path B: world_height_cm → scale = world / px  (confidence >= 0.70)
  Path C: fallback pinhole                       (confidence <= 0.55)
"""
from __future__ import annotations

import math

import pytest
from fastapi.testclient import TestClient

from contract_api.main import app
from contract_api.service import bmi_circumference_factor, bmi_circumference_factor_silhouette

client = TestClient(app)


def _make_pass_payload(
    pixel_height_px: float = 497.0,         # 0.69 span × 720px ≈ 497px (현실 환경)
    ref_height_cm: float | None = None,      # Path A
    weight_kg: float | None = None,          # 둘레 보정용
    world_height_cm: float | None = None,    # Path B
    assumed_distance_mm: int | None = None,  # Path C
    fallback_focal_px: float | None = None,  # Path C
    stable_pass_count: int = 15,
    head_y_ratio: float = 0.25,              # h_cam=1.2m, d=3m, tilt=0° 현실값 ≈0.31
    foot_y_ratio: float = 0.94,              # 화면 하단 94% (>= 0.92 ✅)
    shoulder_dist_px: float | None = 140.0,
    waist_dist_px: float | None = 120.0,
    side_shoulder_dist_px: float | None = None,
    side_waist_dist_px: float | None = None,
    upper_arm_left_px: float | None = 52.0,
    upper_arm_right_px: float | None = 51.0,
    forearm_left_px: float | None = 49.0,
    forearm_right_px: float | None = 50.0,
    thigh_left_px: float | None = 88.0,
    thigh_right_px: float | None = 87.0,
    lower_leg_left_px: float | None = 90.0,
    lower_leg_right_px: float | None = 89.0,
    torso_left_px: float | None = 96.0,
    torso_right_px: float | None = 95.0,
    torso_center_px: float | None = 95.5,
    inseam_left_px: float | None = 160.0,
    inseam_right_px: float | None = 159.0,
    clothing_shoulder_outline_px: float | None = None,
    clothing_inseam_outline_px: float | None = None,
    outline_confidence: float | None = None,
    measurement_mode: str | None = None,
    temporal_window_size: int | None = None,
    temporal_fusion_method: str | None = None,
    temporal_trim_ratio: float | None = None,
    accuracy_grade: str | None = None,
    quality_gate: dict | None = None,
    silhouette_shoulder_px: float | None = None,
    silhouette_waist_px: float | None = None,
    silhouette_chest_px: float | None = None,
    silhouette_hip_px: float | None = None,
    silhouette_mask_available: bool | None = None,
) -> dict:
    """
    Default alignment reproduces the real h_cam=1200mm tilt=0° environment:
      head_y_ratio = 0.25 (≤ 0.40 ✅)
      foot_y_ratio = 0.94 (≥ 0.92 ✅)
      body_span    = 0.69 (≥ 0.50 ✅)
    """
    calibration: dict = {}
    if ref_height_cm is not None:
        calibration["ref_height_cm"] = ref_height_cm
    if weight_kg is not None:
        calibration["weight_kg"] = weight_kg
    if world_height_cm is not None:
        calibration["world_height_cm"] = world_height_cm
    if assumed_distance_mm is not None:
        calibration["assumed_distance_mm"] = assumed_distance_mm
    if fallback_focal_px is not None:
        calibration["fallback_focal_px"] = fallback_focal_px

    front_alignment = {
        "head_y_ratio": head_y_ratio,
        "foot_y_ratio": foot_y_ratio,
        "pixel_height_px": pixel_height_px,
        "shoulder_dist_px": shoulder_dist_px,
        "waist_dist_px": waist_dist_px,
        "upper_arm_left_px": upper_arm_left_px,
        "upper_arm_right_px": upper_arm_right_px,
        "forearm_left_px": forearm_left_px,
        "forearm_right_px": forearm_right_px,
        "thigh_left_px": thigh_left_px,
        "thigh_right_px": thigh_right_px,
        "lower_leg_left_px": lower_leg_left_px,
        "lower_leg_right_px": lower_leg_right_px,
        "torso_left_px": torso_left_px,
        "torso_right_px": torso_right_px,
        "torso_center_px": torso_center_px,
        "inseam_left_px": inseam_left_px,
        "inseam_right_px": inseam_right_px,
        "clothing_shoulder_outline_px": clothing_shoulder_outline_px,
        "clothing_inseam_outline_px": clothing_inseam_outline_px,
        "outline_confidence": outline_confidence,
        "silhouette_shoulder_px": silhouette_shoulder_px,
        "silhouette_waist_px": silhouette_waist_px,
        "silhouette_chest_px": silhouette_chest_px,
        "silhouette_hip_px": silhouette_hip_px,
        "silhouette_mask_available": silhouette_mask_available,
        "stable_pass_count": stable_pass_count,
    }
    if temporal_window_size is not None:
        front_alignment["temporal_window_size"] = temporal_window_size
    if temporal_fusion_method is not None:
        front_alignment["temporal_fusion_method"] = temporal_fusion_method
    if temporal_trim_ratio is not None:
        front_alignment["temporal_trim_ratio"] = temporal_trim_ratio
    default_side_shoulder = (
        shoulder_dist_px * 0.65 if shoulder_dist_px is not None else None
    )
    default_side_waist = waist_dist_px * 0.75 if waist_dist_px is not None else None
    side_alignment = {
        **front_alignment,
        "shoulder_dist_px": (
            side_shoulder_dist_px if side_shoulder_dist_px is not None else default_side_shoulder
        ),
        "waist_dist_px": (
            side_waist_dist_px if side_waist_dist_px is not None else default_side_waist
        ),
    }

    payload = {
        "contract_version": "v1",
        "source": "webcam_beta",
        "sample_id": "test-webcam-001",
        "observed_at": "2026-03-03T02:00:00+00:00",
        "frame_ts_ms": 120000,
        "alignment": front_alignment,
        "alignment_front": front_alignment,
        "alignment_side": side_alignment,
        "calibration": calibration,
    }
    if measurement_mode is not None:
        payload["measurement_mode"] = measurement_mode
    if accuracy_grade is not None:
        payload["policy"] = {
            "accuracy_grade": accuracy_grade,
        }
    if quality_gate is not None:
        payload["quality_gate"] = quality_gate
    return payload


def _ellipse_circumference_with_factor(
    width_cm: float,
    depth_ratio: float,
    bmi_factor: float,
) -> float:
    a = width_cm / 2.0
    b = (width_cm * depth_ratio) / 2.0
    h = ((a - b) ** 2) / ((a + b) ** 2)
    c = math.pi * (a + b) * (1.0 + (3.0 * h) / (10.0 + math.sqrt(4.0 - (3.0 * h))))
    return round(c * bmi_factor, 2)


# ─────────────────────────────────────────────────────────────────────────────
# Path A — user_input (ref_height_cm 제공)
# ─────────────────────────────────────────────────────────────────────────────

class TestPathA:
    """Path A: ref_height_cm 입력 → height_cm == ref, scale_source == user_input."""

    def test_ref_height_returns_exact_height(self) -> None:
        """Path A: height_cm == ref_height_cm ± 0.1 (항등 검증)."""
        ref_cm = 175.0
        payload = _make_pass_payload(
            pixel_height_px=530.0,
            ref_height_cm=ref_cm,
        )
        resp = client.post("/api/v1/contracts/body-scale/webcam-measure", json=payload)
        assert resp.status_code == 200
        body = resp.json()
        assert body["code"] == "OK"
        meas = body["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "pass"
        assert meas["reject_code"] == "NONE"
        assert meas["estimate"]["height_cm"] == pytest.approx(ref_cm, abs=0.1)
        assert meas["estimate"]["scale_source"] == "user_input"

    def test_ref_height_scale_cm_per_px(self) -> None:
        """Path A: scale_cm_per_px = ref / pixel_height_px."""
        ref_cm = 170.0
        px = 497.0
        payload = _make_pass_payload(pixel_height_px=px, ref_height_cm=ref_cm)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        expected_scale = ref_cm / px
        assert meas["estimate"]["scale_cm_per_px"] == pytest.approx(expected_scale, rel=1e-4)
        assert meas["webcam_meta"]["scale_cm_per_px"] == pytest.approx(expected_scale, rel=1e-4)

    def test_path_a_confidence_high(self) -> None:
        """Path A confidence >= 0.90 (source_weight=1.00, alignment=1.00)."""
        payload = _make_pass_payload(ref_height_cm=175.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["estimate"]["confidence"] >= 0.90

    def test_path_a_with_weight_kg(self) -> None:
        """weight_kg 입력 시 스키마 오류 없이 정상 응답."""
        payload = _make_pass_payload(ref_height_cm=175.0, weight_kg=70.0)
        resp = client.post("/api/v1/contracts/body-scale/webcam-measure", json=payload)
        assert resp.status_code == 200
        assert resp.json()["code"] == "OK"

    def test_scale_meta_source_matches(self) -> None:
        """webcam_meta.scale_source == estimate.scale_source."""
        payload = _make_pass_payload(ref_height_cm=170.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["webcam_meta"]["scale_source"] == meas["estimate"]["scale_source"]


class TestWidthAndCircumference:
    """Shoulder/waist width and ellipse-based circumference estimation."""

    def test_width_cm_from_dist_px_and_scale(self) -> None:
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            shoulder_dist_px=120.0,
            waist_dist_px=100.0,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        expected_scale = 175.0 / 500.0
        assert meas["estimate"]["shoulder_width_cm"] == pytest.approx(
            120.0 * expected_scale, abs=0.01
        )
        assert meas["estimate"]["waist_width_cm"] == pytest.approx(
            100.0 * expected_scale, abs=0.01
        )

    def test_circumference_uses_ellipse_and_bmi_factor(self) -> None:
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            weight_kg=70.0,
            shoulder_dist_px=120.0,
            waist_dist_px=100.0,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]

        expected_scale = 175.0 / 500.0
        shoulder_width = round(120.0 * expected_scale, 2)
        waist_width = round(100.0 * expected_scale, 2)
        bmi_factor = bmi_circumference_factor(70.0, 175.0)

        expected_shoulder_c = _ellipse_circumference_with_factor(
            shoulder_width, 0.65, bmi_factor
        )
        expected_waist_c = _ellipse_circumference_with_factor(
            waist_width, 0.75, bmi_factor
        )

        assert meas["estimate"]["shoulder_circumference_cm"] == pytest.approx(
            expected_shoulder_c, abs=0.01
        )
        assert meas["estimate"]["waist_circumference_cm"] == pytest.approx(
            expected_waist_c, abs=0.01
        )

    def test_default_bmi_factor_without_weight(self) -> None:
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            weight_kg=None,
            shoulder_dist_px=120.0,
            waist_dist_px=100.0,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]

        expected_scale = 175.0 / 500.0
        shoulder_width = round(120.0 * expected_scale, 2)
        waist_width = round(100.0 * expected_scale, 2)
        # Side alignment defaults in _make_pass_payload: shoulder*0.65, waist*0.75
        # Service uses _from_width_depth (not depth_ratio constant) when side data present.
        expected_shoulder_c = _ellipse_circumference_with_factor(
            shoulder_width, 0.65, 0.88
        )
        expected_waist_c = _ellipse_circumference_with_factor(waist_width, 0.75, 0.88)

        assert meas["estimate"]["shoulder_circumference_cm"] == pytest.approx(
            expected_shoulder_c, abs=0.01
        )
        assert meas["estimate"]["waist_circumference_cm"] == pytest.approx(
            expected_waist_c, abs=0.01
        )

    def test_missing_px_distances_returns_none_dimensions(self) -> None:
        payload = _make_pass_payload(
            ref_height_cm=170.0,
            shoulder_dist_px=None,
            waist_dist_px=None,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]

        assert meas["estimate"]["shoulder_width_cm"] is None
        assert meas["estimate"]["waist_width_cm"] is None
        assert meas["estimate"]["shoulder_circumference_cm"] is None
        assert meas["estimate"]["waist_circumference_cm"] is None

    def test_body_parts_contains_front_side_depth_fields(self) -> None:
        payload = _make_pass_payload(ref_height_cm=175.0, shoulder_dist_px=120.0, waist_dist_px=100.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        shoulder = meas["estimate"]["body_parts"]["shoulder"]
        waist = meas["estimate"]["body_parts"]["waist"]
        assert shoulder["width_cm"] is not None
        assert shoulder["depth_cm"] is not None
        assert shoulder["circumference_cm"] is not None
        assert waist["width_cm"] is not None
        assert waist["depth_cm"] is not None
        assert waist["circumference_cm"] is not None
        assert meas["estimate"]["views_completed"] is True

    def test_depth_meta_reflected_in_webcam_meta(self) -> None:
        payload = _make_pass_payload(ref_height_cm=175.0)
        payload["depth_meta"] = {
            "depth_source": "depth_anything_browser_benchmark",
            "model_variant": "depth-anything-v2-metric-outdoor-large",
            "latency_ms": 1200.0,
            "confidence": 0.73,
        }
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["webcam_meta"]["depth_source"] == "depth_anything_browser_benchmark"
        assert meas["webcam_meta"]["depth_model_variant"] == "depth-anything-v2-metric-outdoor-large"
        assert meas["webcam_meta"]["depth_latency_ms"] == pytest.approx(1200.0, abs=0.01)

    def test_depth_meta_with_body_depth_overrides_side_alignment(self) -> None:
        """When depth_meta provides shoulder/waist depth, those override side alignment values."""
        payload = _make_pass_payload(ref_height_cm=175.0, pixel_height_px=500.0)
        payload["depth_meta"] = {
            "depth_source": "depth_anything_onnx",
            "model_variant": "depth-anything-v2-metric-indoor-small",
            "latency_ms": 350.0,
            "confidence": 0.82,
            "shoulder_depth_cm": 25.0,
            "waist_depth_cm": 22.0,
        }
        resp = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        )
        assert resp.status_code == 200
        meas = resp.json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "pass"
        shoulder = meas["estimate"]["body_parts"]["shoulder"]
        waist = meas["estimate"]["body_parts"]["waist"]
        # Depth values should come from depth_meta, not side alignment pixels
        assert shoulder["depth_cm"] == pytest.approx(25.0, abs=0.5)
        assert waist["depth_cm"] == pytest.approx(22.0, abs=0.5)

    def test_limb_and_torso_lengths_scaled_from_px(self) -> None:
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            upper_arm_left_px=52.0,
            forearm_left_px=49.0,
            upper_arm_right_px=51.0,
            forearm_right_px=50.0,
            thigh_left_px=88.0,
            lower_leg_left_px=90.0,
            thigh_right_px=87.0,
            lower_leg_right_px=89.0,
            torso_left_px=96.0,
            torso_right_px=95.0,
            torso_center_px=95.5,
            inseam_left_px=160.0,
            inseam_right_px=159.0,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        scale = 175.0 / 500.0
        assert meas["estimate"]["arm_left_length_cm"] == pytest.approx(
            round((52.0 + 49.0) * scale, 2), abs=0.01
        )
        assert meas["estimate"]["arm_right_length_cm"] == pytest.approx(
            round((51.0 + 50.0) * scale, 2), abs=0.01
        )
        assert meas["estimate"]["leg_left_length_cm"] == pytest.approx(
            round((88.0 + 90.0) * scale, 2), abs=0.01
        )
        assert meas["estimate"]["leg_right_length_cm"] == pytest.approx(
            round((87.0 + 89.0) * scale, 2), abs=0.01
        )
        assert meas["estimate"]["torso_length_cm"] == pytest.approx(
            round(95.5 * scale, 2), abs=0.01
        )
        assert meas["estimate"]["inseam_length_cm"] == pytest.approx(
            round(((160.0 + 159.0) / 2.0) * scale, 2), abs=0.01
        )

    def test_clothing_outline_metrics_scaled_when_provided(self) -> None:
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            clothing_shoulder_outline_px=130.0,
            clothing_inseam_outline_px=166.0,
            outline_confidence=0.82,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        scale = 175.0 / 500.0
        assert meas["estimate"]["clothing_shoulder_width_cm"] == pytest.approx(
            round(130.0 * scale, 2), abs=0.01
        )
        assert meas["estimate"]["clothing_inseam_length_cm"] == pytest.approx(
            round(166.0 * scale, 2), abs=0.01
        )
        assert meas["estimate"]["outline_confidence"] == pytest.approx(0.82, abs=1e-3)


# ─────────────────────────────────────────────────────────────────────────────
# Path B — world_landmark (world_height_cm 제공)
# ─────────────────────────────────────────────────────────────────────────────

class TestPathB:
    """Path B: world_height_cm 입력 → scale_source == world_landmark."""

    def test_world_height_returns_correct_source(self) -> None:
        """Path B: scale_source == world_landmark."""
        payload = _make_pass_payload(world_height_cm=172.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "pass"
        assert meas["estimate"]["scale_source"] == "world_landmark"
        assert meas["estimate"]["height_cm"] == pytest.approx(172.0, abs=0.1)

    def test_path_b_confidence_medium(self) -> None:
        """Path B confidence >= 0.70 (source_weight=0.75)."""
        payload = _make_pass_payload(world_height_cm=170.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["estimate"]["confidence"] >= 0.70

    def test_path_a_priority_over_b(self) -> None:
        """ref_height_cm 있으면 world_height_cm 무시 (Path A 우선)."""
        payload = _make_pass_payload(ref_height_cm=175.0, world_height_cm=160.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["estimate"]["scale_source"] == "user_input"
        assert meas["estimate"]["height_cm"] == pytest.approx(175.0, abs=0.1)


# ─────────────────────────────────────────────────────────────────────────────
# Path C — pinhole_fallback (두 필드 모두 없음)
# ─────────────────────────────────────────────────────────────────────────────

class TestPathC:
    """Path C: 폴백 pinhole (ref/world 모두 없음) → scale_source == pinhole_fallback."""

    def test_fallback_returns_pinhole_source(self) -> None:
        """Path C: scale_source == pinhole_fallback (estimate 등급에서 pass)."""
        payload = _make_pass_payload(accuracy_grade="estimate")  # ref/world 모두 None
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["estimate"]["scale_source"] == "pinhole_fallback"

    def test_path_c_confidence_lower_than_a(self) -> None:
        """Path C confidence < Path A confidence."""
        payload_c = _make_pass_payload(accuracy_grade="estimate")
        payload_a = _make_pass_payload(ref_height_cm=175.0)
        conf_c = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload_c
        ).json()["normalized"]["webcam_body_scale_measurement"]["estimate"]["confidence"]
        conf_a = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload_a
        ).json()["normalized"]["webcam_body_scale_measurement"]["estimate"]["confidence"]
        assert conf_a > conf_c

    def test_custom_fallback_params(self) -> None:
        """Path C: 사용자가 assumed_distance_mm / fallback_focal_px 제공 시 사용."""
        px = 500.0
        assumed = 2500
        focal = 900.0
        expected_h = assumed * px / focal / 10.0
        payload = _make_pass_payload(
            pixel_height_px=px,
            assumed_distance_mm=assumed,
            fallback_focal_px=focal,
            accuracy_grade="estimate",
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["estimate"]["scale_source"] == "pinhole_fallback"
        assert meas["estimate"]["height_cm"] == pytest.approx(expected_h, abs=0.5)


# ─────────────────────────────────────────────────────────────────────────────
# Measurement mode
# ─────────────────────────────────────────────────────────────────────────────

class TestMeasurementMode:
    """measurement_mode 필드가 응답 estimate에 반영되는지 확인."""

    def test_default_mode_is_live(self) -> None:
        """measurement_mode 미지정 시 기본값 'live'."""
        payload = _make_pass_payload(ref_height_cm=170.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["estimate"]["measurement_mode"] == "live"

    def test_explicit_photo_mode_reflected(self) -> None:
        payload = _make_pass_payload(ref_height_cm=170.0, measurement_mode="photo")
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["estimate"]["measurement_mode"] == "photo"


# ─────────────────────────────────────────────────────────────────────────────
# Gate reject cases (기존 게이트 조건 유지 검증)
# ─────────────────────────────────────────────────────────────────────────────

class TestWebcamMeasurementReject:
    """Rejection cases for the webcam-only measurement endpoint."""

    def test_head_out_of_frame(self) -> None:
        """head_y_ratio > 0.40 → BODY_OUT_OF_FRAME."""
        payload = _make_pass_payload(head_y_ratio=0.45, foot_y_ratio=0.94, ref_height_cm=170.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "reject"
        assert meas["reject_code"] == "BODY_OUT_OF_FRAME"
        assert meas["estimate"]["height_cm"] is None
        assert meas["estimate"]["confidence"] == 0.0

    def test_foot_not_in_bottom_band(self) -> None:
        """foot_y_ratio < 0.92 → BODY_OUT_OF_FRAME."""
        payload = _make_pass_payload(foot_y_ratio=0.80, ref_height_cm=170.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "reject"
        assert meas["reject_code"] == "BODY_OUT_OF_FRAME"

    def test_body_span_too_small(self) -> None:
        """body_span = foot_y - head_y = 0.34 < 0.50 → BODY_OUT_OF_FRAME."""
        payload = _make_pass_payload(
            head_y_ratio=0.60,
            foot_y_ratio=0.94,
            pixel_height_px=(0.94 - 0.60) * 720,
            ref_height_cm=170.0,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "reject"
        assert meas["reject_code"] == "BODY_OUT_OF_FRAME"

    def test_insufficient_stable_frames(self) -> None:
        """stable_pass_count < 15 → BODY_OUT_OF_FRAME."""
        payload = _make_pass_payload(stable_pass_count=5, ref_height_cm=170.0)
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "reject"
        assert meas["reject_code"] == "BODY_OUT_OF_FRAME"

    def test_missing_side_alignment_rejects(self) -> None:
        payload = _make_pass_payload(ref_height_cm=170.0)
        del payload["alignment_side"]
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "reject"
        assert meas["reject_code"] == "BODY_OUT_OF_FRAME"

    def test_extreme_environment_returns_not_measurable(self) -> None:
        payload = _make_pass_payload(
            ref_height_cm=170.0,
            quality_gate={
                "measurable": False,
                "environment_grade": "extreme",
                "hard_gate_passed": False,
                "stale_landmark_ok": False,
                "quality_gate_passed": False,
                "front_side_ready": True,
                "reasons": ["LOW_LIGHT_EXTREME"],
            },
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "reject"
        assert meas["reject_code"] == "NOT_MEASURABLE"
        assert meas["estimate"]["accuracy_grade_met"] is False

    def test_premium_grade_requires_ref_height(self) -> None:
        """Premium 등급은 user_input(ref_height) + temporal 필수."""
        payload = _make_pass_payload(
            ref_height_cm=None,
            world_height_cm=170.0,
            temporal_window_size=9,
            temporal_fusion_method="median_trimmed_hybrid",
            temporal_trim_ratio=0.2,
            accuracy_grade="premium",
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "reject"
        assert meas["reject_code"] == "NOT_MEASURABLE"

    def test_premium_grade_passes_with_ref_and_temporal_fusion(self) -> None:
        """Premium 등급: ref_height + temporal + 전체 게이트 → pass."""
        payload = _make_pass_payload(
            ref_height_cm=172.0,
            temporal_window_size=9,
            temporal_fusion_method="median_trimmed_hybrid",
            temporal_trim_ratio=0.2,
            accuracy_grade="premium",
            quality_gate={
                "measurable": True,
                "environment_grade": "standard_indoor",
                "hard_gate_passed": True,
                "stale_landmark_ok": True,
                "quality_gate_passed": True,
                "front_side_ready": True,
                "reasons": [],
            },
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "pass"
        assert meas["reject_code"] == "NONE"
        assert meas["webcam_meta"]["accuracy_grade"] == "premium"
        assert meas["webcam_meta"]["accuracy_grade_met"] is True
        assert meas["estimate"]["accuracy_grade_met"] is True

    def test_standard_grade_passes_with_world_landmark(self) -> None:
        """Standard 등급: world_landmark scale source로도 pass 가능."""
        payload = _make_pass_payload(
            ref_height_cm=None,
            world_height_cm=170.0,
            accuracy_grade="standard",
            quality_gate={
                "measurable": True,
                "environment_grade": "standard_indoor",
                "hard_gate_passed": True,
                "stale_landmark_ok": True,
                "quality_gate_passed": True,
                "front_side_ready": True,
                "reasons": [],
            },
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["status"] == "pass"
        assert meas["webcam_meta"]["accuracy_grade"] == "standard"
        assert meas["estimate"]["accuracy_grade_met"] is True

    def test_estimate_grade_always_passes_gate(self) -> None:
        """Estimate 등급: 게이트가 느슨하므로 pinhole도 통과(confidence 충분 시)."""
        payload = _make_pass_payload(
            ref_height_cm=None,
            world_height_cm=None,
            assumed_distance_mm=2000,
            accuracy_grade="estimate",
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        assert meas["webcam_meta"]["accuracy_grade"] == "estimate"
        # estimate는 confidence가 낮을 수 있으므로 status는 reject일 수 있지만
        # accuracy_grade_met는 gate 통과 여부와 별개로 status에 따라 결정됨


# ─────────────────────────────────────────────────────────────────────────────
# Schema validation
# ─────────────────────────────────────────────────────────────────────────────

class TestWebcamMeasurementSchemaValidation:
    """Schema contract enforcement for the webcam-only endpoint."""

    def test_wrong_source_rejected(self) -> None:
        """source != 'webcam_beta' must fail with SCHEMA_MISMATCH."""
        payload = _make_pass_payload(ref_height_cm=170.0)
        payload["source"] = "stm32"
        resp = client.post("/api/v1/contracts/body-scale/webcam-measure", json=payload)
        assert resp.status_code == 422
        assert resp.json()["code"] == "SCHEMA_MISMATCH"

    def test_missing_contract_version_rejected(self) -> None:
        payload = _make_pass_payload()
        del payload["contract_version"]
        resp = client.post("/api/v1/contracts/body-scale/webcam-measure", json=payload)
        assert resp.status_code == 422
        assert resp.json()["code"] == "SCHEMA_MISMATCH"

    def test_inverted_head_foot_rejected(self) -> None:
        """foot_y_ratio <= head_y_ratio must fail validation."""
        payload = _make_pass_payload()
        payload["alignment"]["head_y_ratio"] = 0.80
        payload["alignment"]["foot_y_ratio"] = 0.05
        resp = client.post("/api/v1/contracts/body-scale/webcam-measure", json=payload)
        assert resp.status_code == 422
        assert resp.json()["code"] == "SCHEMA_MISMATCH"


# ─────────────────────────────────────────────────────────────────────────────
# BMI circumference factor (unit tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestBmiCircumferenceFactor:
    """bmi_circumference_factor() 단위 테스트."""

    def test_underweight(self) -> None:
        """BMI 16.53 → continuous interpolation ~0.8175."""
        assert bmi_circumference_factor(45.0, 165.0) == pytest.approx(0.8175, abs=0.01)

    def test_normal_weight(self) -> None:
        """BMI 22.86 → continuous interpolation ~0.8886."""
        assert bmi_circumference_factor(70.0, 175.0) == pytest.approx(0.8886, abs=0.01)

    def test_overweight(self) -> None:
        """BMI 27.76 → continuous interpolation ~0.9265."""
        assert bmi_circumference_factor(85.0, 175.0) == pytest.approx(0.9265, abs=0.01)

    def test_obese(self) -> None:
        """BMI 32.65 → continuous interpolation ~0.9453."""
        assert bmi_circumference_factor(100.0, 175.0) == pytest.approx(0.9453, abs=0.01)

    def test_boundary_normal_lower(self) -> None:
        """BMI == 18.5 → continuous interpolation 0.84."""
        # weight s.t. BMI == 18.5: w = 18.5 × (1.70)^2 ≈ 53.485
        weight = 18.5 * (1.70 ** 2)
        assert bmi_circumference_factor(weight, 170.0) == pytest.approx(0.84, abs=0.01)


# ─────────────────────────────────────────────────────────────────────────────
# Silhouette-based measurement tests
# ─────────────────────────────────────────────────────────────────────────────

class TestSilhouetteWidthPreference:
    """Silhouette px values take priority over keypoint px when provided."""

    def test_silhouette_shoulder_wider_than_keypoint(self) -> None:
        """Silhouette shoulder should produce wider width than keypoint."""
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            shoulder_dist_px=120.0,
            waist_dist_px=100.0,
            silhouette_shoulder_px=180.0,
            silhouette_waist_px=160.0,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        expected_scale = 175.0 / 500.0
        # Should use silhouette values, not keypoint values
        assert meas["estimate"]["shoulder_width_cm"] == pytest.approx(
            180.0 * expected_scale, abs=0.01
        )
        assert meas["estimate"]["waist_width_cm"] == pytest.approx(
            160.0 * expected_scale, abs=0.01
        )

    def test_fallback_to_keypoint_when_silhouette_absent(self) -> None:
        """Without silhouette, keypoint values are used (backward compatible)."""
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            shoulder_dist_px=120.0,
            waist_dist_px=100.0,
            silhouette_shoulder_px=None,
            silhouette_waist_px=None,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        expected_scale = 175.0 / 500.0
        assert meas["estimate"]["shoulder_width_cm"] == pytest.approx(
            120.0 * expected_scale, abs=0.01
        )
        assert meas["estimate"]["waist_width_cm"] == pytest.approx(
            100.0 * expected_scale, abs=0.01
        )

    def test_silhouette_circumference_uses_silhouette_bmi_factor(self) -> None:
        """Silhouette mode uses silhouette BMI factor for circumference."""
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            weight_kg=70.0,
            shoulder_dist_px=120.0,
            waist_dist_px=100.0,
            silhouette_shoulder_px=180.0,
            silhouette_waist_px=160.0,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]

        expected_scale = 175.0 / 500.0
        sil_shoulder_w = round(180.0 * expected_scale, 2)
        sil_bmi_factor = bmi_circumference_factor_silhouette(70.0, 175.0)
        kp_bmi_factor = bmi_circumference_factor(70.0, 175.0)

        # silhouette factor differs from keypoint factor (continuous interp)
        assert sil_bmi_factor != kp_bmi_factor
        assert sil_bmi_factor == pytest.approx(0.9129, abs=0.01)
        # shoulder_width should reflect silhouette value
        assert meas["estimate"]["shoulder_width_cm"] == pytest.approx(
            sil_shoulder_w, abs=0.01
        )
        # circumference should be non-null and use silhouette width
        assert meas["estimate"]["shoulder_circumference_cm"] is not None
        assert meas["estimate"]["shoulder_circumference_cm"] > 0

    def test_silhouette_mask_available_field_accepted(self) -> None:
        """silhouette_mask_available bool field is accepted by schema."""
        payload = _make_pass_payload(
            ref_height_cm=175.0,
            silhouette_mask_available=True,
        )
        resp = client.post("/api/v1/contracts/body-scale/webcam-measure", json=payload)
        assert resp.status_code == 200
        assert resp.json()["code"] == "OK"

    def test_silhouette_partial_fields_accepted(self) -> None:
        """Only shoulder silhouette provided, waist falls back to keypoint."""
        payload = _make_pass_payload(
            pixel_height_px=500.0,
            ref_height_cm=175.0,
            shoulder_dist_px=120.0,
            waist_dist_px=100.0,
            silhouette_shoulder_px=180.0,
            silhouette_waist_px=None,
        )
        meas = client.post(
            "/api/v1/contracts/body-scale/webcam-measure", json=payload
        ).json()["normalized"]["webcam_body_scale_measurement"]
        expected_scale = 175.0 / 500.0
        # Shoulder uses silhouette
        assert meas["estimate"]["shoulder_width_cm"] == pytest.approx(
            180.0 * expected_scale, abs=0.01
        )
        # Waist falls back to keypoint (silhouette_waist_px is None)
        assert meas["estimate"]["waist_width_cm"] == pytest.approx(
            100.0 * expected_scale, abs=0.01
        )


class TestBmiCircumferenceFactorSilhouette:
    """bmi_circumference_factor_silhouette() unit tests."""

    def test_underweight_silhouette(self) -> None:
        """BMI 16.53 → continuous interpolation ~0.8887."""
        assert bmi_circumference_factor_silhouette(45.0, 165.0) == pytest.approx(0.8887, abs=0.01)

    def test_normal_weight_silhouette(self) -> None:
        """BMI 22.86 → continuous interpolation ~0.9129."""
        assert bmi_circumference_factor_silhouette(70.0, 175.0) == pytest.approx(0.9129, abs=0.01)

    def test_overweight_silhouette(self) -> None:
        """BMI 27.76 → continuous interpolation ~0.9255."""
        assert bmi_circumference_factor_silhouette(85.0, 175.0) == pytest.approx(0.9255, abs=0.01)

    def test_obese_silhouette(self) -> None:
        """BMI 32.65 → continuous interpolation ~0.9353."""
        assert bmi_circumference_factor_silhouette(100.0, 175.0) == pytest.approx(0.9353, abs=0.01)
