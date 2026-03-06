import json
from pathlib import Path

from fastapi.testclient import TestClient

from contract_api.main import app


FIXTURE_ROOT = (
    Path(__file__).resolve().parents[2]
    / "docs"
    / "archive"
    / "day4-2026-02-27"
    / "fixtures"
)


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_valid_capture_quality_fixtures_pass() -> None:
    client = TestClient(app)
    fixture_dir = FIXTURE_ROOT / "valid" / "capture_quality"
    fixture_paths = sorted(fixture_dir.glob("*.json"))

    assert len(fixture_paths) == 8

    for fixture_path in fixture_paths:
        payload = load_json(fixture_path)
        response = client.post(
            "/api/v1/contracts/capture-quality/validate", json=payload
        )

        assert response.status_code == 200, fixture_path.name
        body = response.json()
        assert body["code"] == "OK"
        assert body["normalized"]["capture_quality"]["contract_version"] == "v1"
        assert (
            body["normalized"]["capture_quality"]["metadata"]["source_log"]
            == payload["metadata"]["source_log"]
        )


def test_invalid_capture_quality_fixtures_fail_fast_schema_mismatch() -> None:
    client = TestClient(app)
    fixture_dir = FIXTURE_ROOT / "invalid" / "capture_quality"
    fixture_paths = sorted(fixture_dir.glob("*.json"))

    assert len(fixture_paths) == 5

    for fixture_path in fixture_paths:
        payload = load_json(fixture_path)
        response = client.post(
            "/api/v1/contracts/capture-quality/validate", json=payload
        )

        assert response.status_code == 422, fixture_path.name
        body = response.json()
        assert body["code"] == "SCHEMA_MISMATCH"
        assert body["message"] == "Contract schema mismatch"
        assert len(body["details"]) > 0


def test_capture_quality_returns_normalized_next_stage_objects() -> None:
    client = TestClient(app)
    payload = load_json(
        FIXTURE_ROOT
        / "valid"
        / "capture_quality"
        / "capture_day2_chrome_s1_pass_trigger_v1.json"
    )

    response = client.post("/api/v1/contracts/capture-quality/validate", json=payload)

    assert response.status_code == 200
    body = response.json()

    fallback = body["normalized"]["fallback_decision"]
    preprocess = body["normalized"]["preprocess_bundle"]

    assert fallback["contract_version"] == "v1"
    assert preprocess["contract_version"] == "v1"
    assert preprocess["sample_id"] == "day2_chrome_s1_pass_trigger"
    assert (
        preprocess["artifacts"]["video_path"]
        == "videos/day2_chrome_s1_pass_trigger.mp4"
    )
