import json
from pathlib import Path

from fastapi.testclient import TestClient

from contract_api.main import app


FIXTURE_ROOT = (
    Path(__file__).resolve().parents[2]
    / "docs"
    / "archive"
    / "day6-2026-03-02"
    / "fixtures"
)


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_body_scale_measurement_fixture_matrix() -> None:
    client = TestClient(app)
    cases = [
        ("body_scale_input_pass_v1.json", "pass", "NONE"),
        (
            "body_scale_input_body_out_of_frame_v1.json",
            "reject",
            "BODY_OUT_OF_FRAME",
        ),
        (
            "body_scale_input_sensor_unavailable_timeout_v1.json",
            "reject",
            "DISTANCE_SENSOR_UNAVAILABLE",
        ),
        (
            "body_scale_input_distance_out_of_range_v1.json",
            "reject",
            "DISTANCE_OUT_OF_RANGE",
        ),
        (
            "body_scale_input_low_confidence_v1.json",
            "reject",
            "BODY_SCALE_LOW_CONFIDENCE",
        ),
    ]

    fixture_dir = FIXTURE_ROOT / "valid" / "body_scale_input"
    for fixture_name, expected_status, expected_reject_code in cases:
        payload = load_json(fixture_dir / fixture_name)
        response = client.post("/api/v1/contracts/body-scale/measure", json=payload)

        assert response.status_code == 200, fixture_name
        body = response.json()
        assert body["code"] == "OK"

        measurement = body["normalized"]["body_scale_measurement"]
        assert measurement["status"] == expected_status
        assert measurement["reject_code"] == expected_reject_code

        if expected_status == "pass":
            assert measurement["estimate"]["height_cm"] is not None
            assert (
                measurement["estimate"]["confidence"]
                >= measurement["estimate"]["confidence_threshold"]
            )

        if expected_reject_code == "BODY_SCALE_LOW_CONFIDENCE":
            assert measurement["estimate"]["height_cm"] is not None
            assert (
                measurement["estimate"]["confidence"]
                < measurement["estimate"]["confidence_threshold"]
            )


def test_body_scale_invalid_input_fails_fast_schema_mismatch() -> None:
    client = TestClient(app)
    fixture_dir = FIXTURE_ROOT / "invalid" / "body_scale_input"
    fixture_paths = sorted(fixture_dir.glob("*.json"))

    assert len(fixture_paths) == 1

    for fixture_path in fixture_paths:
        payload = load_json(fixture_path)
        response = client.post("/api/v1/contracts/body-scale/measure", json=payload)

        assert response.status_code == 422, fixture_path.name
        body = response.json()
        assert body["code"] == "SCHEMA_MISMATCH"
        assert body["message"] == "Contract schema mismatch"
        assert len(body["details"]) > 0


def test_body_scale_measurement_validate_endpoint() -> None:
    client = TestClient(app)

    valid_payload = load_json(
        FIXTURE_ROOT
        / "valid"
        / "body_scale_measurement"
        / "body_scale_measurement_pass_v1.json"
    )
    valid_response = client.post(
        "/api/v1/contracts/body-scale/validate", json=valid_payload
    )
    assert valid_response.status_code == 200
    assert valid_response.json()["normalized"]["status"] == "pass"

    invalid_payload = load_json(
        FIXTURE_ROOT
        / "invalid"
        / "body_scale_measurement"
        / "body_scale_measurement_pass_without_height.json"
    )
    invalid_response = client.post(
        "/api/v1/contracts/body-scale/validate", json=invalid_payload
    )
    assert invalid_response.status_code == 422
    invalid_body = invalid_response.json()
    assert invalid_body["code"] == "SCHEMA_MISMATCH"
    assert any(
        "height_cm" in detail["reason"] or "pass status" in detail["reason"]
        for detail in invalid_body["details"]
    )
