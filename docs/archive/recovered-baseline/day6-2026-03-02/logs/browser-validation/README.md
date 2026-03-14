# Browser Validation Logs

BodyScale 운영 검증 스프린트의 표준 브라우저 로그 수집 폴더.

## 수집 규칙

- 로그 스키마: `capture-runtime-v5`
- 측정 이벤트: `BODYSCALE_BETA_MEASURED` + `eventSchemaVersion=v4`
- API 오류 이벤트: `BODYSCALE_API_ERROR` (`SCHEMA_MISMATCH` 포함)
- 환경 매트릭스 태그: `standard_indoor`, `varied_indoor`, `extreme`

## 파일 운영

- 실측 export JSON은 이 폴더에만 저장한다.
- 현재 포함된 `body_measure_matrix_log.json`은 경로/리포트 동작 확인용 legacy 샘플(`capture-runtime-v3`)이므로 최종 판정 근거에서 제외한다.
- 1차 리포트 명령:
  - `python docs/tools/bodyscale_ops_report.py --input docs/archive/day6-2026-03-02/logs/browser-validation --out-dir docs/archive/day6-2026-03-02/reports`
