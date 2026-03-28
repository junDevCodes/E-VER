# P0: ever-overview.json Business Metrics row + 4패널 제거

```yaml
action_id: 3
summary: "ever-overview.json에서 Business Metrics row 및 하위 4패널 제거 (~200줄)"
priority: "P0"
target_files:
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", action: "modify"}
input_signature: |
  ever-overview.json 2152행 부근:
    {"title": "Business Metrics", "type": "row", ...}
  이후 4개 패널 (recording rule 의존 + 커스텀 메트릭 미구현)
output_signature: |
  Business Metrics row 객체 + 하위 4개 패널 객체 완전 삭제.
  panels 배열 내 해당 요소들 제거. 약 50개 패널 잔존.
  JSON 구문 정합성 유지 (trailing comma 처리).
reference_files:
  - {path: "ever/monitoring/prometheus/prometheus.yml", reason: "recording rule 참조 제거 확인"}
  - {path: "docs/meetings/meeting_20260328_190000_exporter_panel_deployment_fix.md", reason: "회의 결론 근거"}
must_not:
  - "Business Metrics row 외 다른 row/패널 수정 금지"
  - "패널 id/uid 재번호 부여 금지 (기존 패널 영향 방지)"
  - "gridPos 재계산 금지 (다른 row는 독립적 좌표)"
  - "alerting provisioning 파일 수정 금지"
  - "NaN 방어 패치(기존 5개 패널)가 제거되지 않도록 주의"
test_criteria:
  - "JSON 구문 검증 통과: python -c \"import json; json.load(open('...'))\""
  - "Business Metrics 문자열 미존재"
  - "나머지 row 5개 보존 (Host System, PostgreSQL, Redis, Processes, Backend/FastAPI 등)"
  - "panels 배열 요소 수 약 50개 (기존 54 - Business Metrics row 1 - 하위 패널 4 = 49~50)"
  - "기존 NaN 방어 패치 패널 5개 보존 확인"
implementation_hints: |
  1. panels 배열에서 title="Business Metrics" type="row" 객체 찾기
  2. 해당 row 이후, 다음 row 직전까지의 패널 객체들(4개) 포함하여 삭제
  3. JSON trailing comma 정리 필수
  4. 삭제 후 JSON 파싱 테스트 실행
depends_on: []
```
