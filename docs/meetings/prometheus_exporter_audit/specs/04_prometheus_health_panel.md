# Spec: Prometheus self-monitoring health 패널 추가

```yaml
action_id: 4
summary: "KPI strip에 Prometheus UP 및 Exporter Health 패널 추가"
priority: "P1"
target_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    action: "modify"

input_signature: |
  KPI strip row (action_id 3에서 생성) 내 빈 공간.
  추가할 패널 2종:
  - Prometheus UP: up{job="prometheus"}
  - Exporter Health: count(up == 1) / count(up)

output_signature: |
  KPI strip row 내에 stat 패널 2개 추가:
  1. Prometheus UP 패널:
     - expr: up{job="prometheus"}
     - type: stat, thresholds: 1=green, 0=red
  2. Exporter Health 패널:
     - expr: count(up == 1) / count(up)
     - type: stat, unit: percentunit, thresholds: 1=green, <1=yellow
  gridPos는 KPI strip 내 기존 패널 우측에 배치.

reference_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    reason: "KPI strip row 위치 및 기존 stat 패널 구조 참조"

must_not:
  - "서비스명/container_name 변경 금지"
  - "dashboard uid 변경 금지 — ever-backend-overview 유지 필수"
  - "template variable($job) 도입 금지 — 하드코딩 유지 합의"
  - "or vector(0) 방식 사용 금지 — Health 비율 계산에서도 > 0 가드 사용"

test_criteria:
  - "ever-overview.json이 유효한 JSON으로 파싱된다"
  - "up{job=\"prometheus\"} expr을 포함하는 stat 패널이 존재한다"
  - "count(up == 1) / count(up) 또는 동등한 expr을 포함하는 패널이 존재한다"
  - "두 패널 모두 KPI strip row 내에 위치한다 (gridPos.y 기준)"
  - "dashboard uid가 ever-backend-overview로 유지된다"

implementation_hints: |
  action_id 3의 KPI strip 생성과 함께 또는 직후 수행.
  Exporter Health 비율의 분모에 > 0 가드 적용:
  count(up == 1) / (count(up) > 0)
  threshold 설정으로 시각적 상태 표현 (green/yellow/red).

depends_on:
  - action_id: 3
    reason: "KPI strip row가 먼저 생성되어야 해당 row 내에 패널 배치 가능"
```
