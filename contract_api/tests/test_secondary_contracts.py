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


def test_fallback_decision_valid_fixture_passes() -> None:
    client = TestClient(app)
    payload = load_json(
        FIXTURE_ROOT / "valid" / "fallback_decision" / "fallback_decision_v1_valid.json"
    )

    response = client.post("/api/v1/contracts/fallback-decision/validate", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["code"] == "OK"
    assert body["normalized"]["fallback"] is True
    assert body["normalized"]["rule_hits"] == ["R2", "R3"]


def test_fallback_decision_invalid_fixture_fails_fast() -> None:
    client = TestClient(app)
    payload = load_json(
        FIXTURE_ROOT
        / "invalid"
        / "fallback_decision"
        / "fallback_decision_insufficient_rule_hits.json"
    )

    response = client.post("/api/v1/contracts/fallback-decision/validate", json=payload)

    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "SCHEMA_MISMATCH"
    assert any("rule_hits" in detail["reason"] for detail in body["details"])


def test_preprocess_bundle_valid_fixture_passes() -> None:
    client = TestClient(app)
    payload = load_json(
        FIXTURE_ROOT / "valid" / "preprocess_bundle" / "preprocess_bundle_v1_valid.json"
    )

    response = client.post("/api/v1/contracts/preprocess-bundle/validate", json=payload)

    assert response.status_code == 200
    body = response.json()
    assert body["code"] == "OK"
    assert body["normalized"]["artifacts"]["test_pairs_path"] == "test_pairs.txt"


def test_preprocess_bundle_invalid_fixture_fails_fast() -> None:
    client = TestClient(app)
    payload = load_json(
        FIXTURE_ROOT
        / "invalid"
        / "preprocess_bundle"
        / "preprocess_bundle_invalid_artifact_path.json"
    )

    response = client.post("/api/v1/contracts/preprocess-bundle/validate", json=payload)

    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "SCHEMA_MISMATCH"
    assert any(detail["field"].startswith("artifacts") for detail in body["details"])
