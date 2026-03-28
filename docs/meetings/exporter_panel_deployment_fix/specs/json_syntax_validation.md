# P0: 배포 전 ever-overview.json JSON syntax 검증

```yaml
action_id: 4
summary: "ever-overview.json 수정 후 JSON 구문 검증 실행"
priority: "P0"
target_files:
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", action: "verify"}
input_signature: |
  액션 3(Business Metrics row 제거) 완료 후의 ever-overview.json
output_signature: |
  JSON 파싱 성공 확인. 실패 시 오류 위치 보고.
reference_files:
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", reason: "검증 대상"}
must_not:
  - "검증 실패 시 자동 수정 금지 (수동 확인 후 수정)"
  - "JSON 내용 수정 금지 (검증만 수행)"
test_criteria:
  - "python -c \"import json; json.load(open('ever/monitoring/grafana/dashboards/ever-overview.json'))\" 정상 종료 (exit 0)"
  - "jq . ever-overview.json > /dev/null 정상 종료 (jq 사용 가능 시)"
implementation_hints: |
  검증 커맨드:
    python -c "import json; f=open('ever/monitoring/grafana/dashboards/ever-overview.json'); json.load(f); print('OK')"
  실패 시 JSONDecodeError 메시지에서 line/column 확인하여 액션 3 재수행.
depends_on: [3]
```
