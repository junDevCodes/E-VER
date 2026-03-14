# Day6~8 BodyScale 검증 매트릭스 (2026-03-02)

실행 명령:

```bash
python -m pytest contract_api/tests -q
```

결과 요약:

- 전체 10개 테스트 통과 (`10 passed`)
- BodyScale 입력 fixture 5건(통과 1 + 실패 분기 4)에서 reject code 분기 일치 확인
- BodyScale validate fixture 정상 1건 통과
- BodyScale invalid fixture 2건(`input` 1 + `measurement` 1) 모두 `SCHEMA_MISMATCH` 확인

## 케이스 매트릭스

| 구분 | 케이스 | 기대값 | 실제값 | 근거 |
|------|--------|--------|--------|------|
| 정상 | body_scale_input_pass_v1 | 200 + `pass/NONE` | 200 + `pass/NONE` | `contract_api/tests/test_body_scale_contract.py` |
| 실패 | body_scale_input_body_out_of_frame_v1 | 200 + `reject/BODY_OUT_OF_FRAME` | 200 + `reject/BODY_OUT_OF_FRAME` | `contract_api/tests/test_body_scale_contract.py` |
| 실패 | body_scale_input_sensor_unavailable_timeout_v1 | 200 + `reject/DISTANCE_SENSOR_UNAVAILABLE` | 200 + `reject/DISTANCE_SENSOR_UNAVAILABLE` | `contract_api/tests/test_body_scale_contract.py` |
| 실패 | body_scale_input_distance_out_of_range_v1 | 200 + `reject/DISTANCE_OUT_OF_RANGE` | 200 + `reject/DISTANCE_OUT_OF_RANGE` | `contract_api/tests/test_body_scale_contract.py` |
| 실패 | body_scale_input_low_confidence_v1 | 200 + `reject/BODY_SCALE_LOW_CONFIDENCE` | 200 + `reject/BODY_SCALE_LOW_CONFIDENCE` | `contract_api/tests/test_body_scale_contract.py` |
| 정상 | body_scale_measurement_pass_v1 | 200 + `OK` | 200 + `OK` | `contract_api/tests/test_body_scale_contract.py` |
| 스키마 실패 | body_scale_input_invalid_contract_version_v2 | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `contract_api/tests/test_body_scale_contract.py` |
| 스키마 실패 | body_scale_measurement_pass_without_height | 422 + `SCHEMA_MISMATCH` | 422 + `SCHEMA_MISMATCH` | `contract_api/tests/test_body_scale_contract.py` |

## 반복 측정 샘플 결과표

| 샘플 거리(mm) | 계산 신장(cm) |
|---------------|---------------|
| 1840 | 167.82 |
| 1850 | 168.74 |
| 1860 | 169.65 |

- 표준편차: `0.75cm`
- 기준 신장 `170.0cm` 대비 MAE: `1.26cm`
