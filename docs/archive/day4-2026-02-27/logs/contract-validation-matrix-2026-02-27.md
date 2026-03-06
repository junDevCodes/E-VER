# Day4~5 계약 검증 매트릭스 (2026-02-27)

실행 명령:

```bash
python -m pytest contract_api/tests -q
```

결과 요약:

- 전체 7개 테스트 통과 (`7 passed`)
- 정상 fixture 10건(캡처 8 + fallback 1 + preprocess 1) 통과
- 실패 fixture 7건(캡처 5 + fallback 1 + preprocess 1) 전건 `SCHEMA_MISMATCH` 확인

## 케이스 매트릭스

| 구분 | 케이스 | 기대값 | 실제값 | 근거 |
|------|--------|--------|--------|------|
| 정상 | Day2 Chrome/Edge capture fixture 8건 | 200 + `OK` | 200 + `OK` | `contract_api/tests/test_capture_contract.py` |
| 정상 | FallbackDecisionV1 fixture 1건 | 200 + `OK` | 200 + `OK` | `contract_api/tests/test_secondary_contracts.py` |
| 정상 | PreprocessBundleV1 fixture 1건 | 200 + `OK` | 200 + `OK` | `contract_api/tests/test_secondary_contracts.py` |
| 실패 | capture missing required field | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `capture_missing_gate.json` |
| 실패 | capture invalid type | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `capture_invalid_motion_type.json` |
| 실패 | capture enum mismatch | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `capture_invalid_reject_enum.json` |
| 실패 | capture version mismatch (`v2`) | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `capture_invalid_contract_version_v2.json` |
| 실패 | capture cross-field mismatch (pass without trigger) | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `capture_pass_without_trigger.json` |
| 실패 | fallback rule hit 부족 | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `fallback_decision_insufficient_rule_hits.json` |
| 실패 | preprocess artifact path 위반 | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `preprocess_bundle_invalid_artifact_path.json` |
