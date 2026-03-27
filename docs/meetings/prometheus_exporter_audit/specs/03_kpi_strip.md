# Spec: KPI strip 상단 stat 패널 행 추가

```yaml
action_id: 3
summary: "대시보드 최상단에 핵심 KPI stat 패널 행 추가"
priority: "P1"
target_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    action: "modify"

input_signature: |
  ever-overview.json의 panels 배열 최상단 위치 (gridPos.y = 0 이전).
  추가할 stat 패널 목록:
  - API req/s: rate(http_requests_total{job="fastapi"}[5m])
  - 5xx rate: rate(http_requests_total{job="fastapi",status=~"5.."}[5m])
  - p95 latency: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{job="fastapi"}[5m]))
  - CPU%: node_cpu 계열 메트릭
  - Mem%: node_memory 계열 메트릭

output_signature: |
  panels 배열 최상단에 type=row (title="KPI") + 5~7개 stat 패널 추가.
  각 stat 패널:
  - type: "stat"
  - gridPos: y=1, h=3, w=3~4 (24칸 그리드 내 배치)
  - datasource: Prometheus
  기존 패널들의 gridPos.y가 KPI strip 높이만큼 하향 이동.

reference_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    reason: "기존 패널 gridPos 및 datasource 설정 확인"

must_not:
  - "기존 패널 삭제 금지"
  - "서비스명/container_name 변경 금지"
  - "dashboard uid 변경 금지 — ever-backend-overview 유지 필수"
  - "template variable($job) 도입 금지 — 하드코딩 유지 합의"

test_criteria:
  - "ever-overview.json이 유효한 JSON으로 파싱된다"
  - "KPI 또는 동등한 제목의 row가 panels 배열 최상단에 존재한다"
  - "stat 타입 패널이 5개 이상 추가되었다"
  - "기존 패널들의 gridPos.y가 KPI strip 높이만큼 증가했다"
  - "dashboard uid가 ever-backend-overview로 유지된다"

implementation_hints: |
  Grafana stat 패널 JSON 구조를 참고하여 패널 객체 생성.
  gridPos 배치: y=1 행에 w=3 또는 w=4로 7개 패널 배치 (3*7=21 또는 4*6=24).
  기존 패널 전체의 gridPos.y에 KPI strip 높이(약 4)를 더한다.
  Prometheus health 패널은 action_id 4에서 별도 추가.

depends_on:
  - action_id: 2
    reason: "중복 row 삭제 후 패널 구조가 확정되어야 gridPos.y 오프셋 계산 가능"
```
