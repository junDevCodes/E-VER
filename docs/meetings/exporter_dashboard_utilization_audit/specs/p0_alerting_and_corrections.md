# P0: Alerting Provisioning + 준-비즈니스 패널 + 결론 정정

```yaml
action_id: 1
summary: "Grafana Alerting provisioning, contact point/policy, 준-비즈니스 패널, 이전 결론 정정"
priority: "P0"
target_files:
  - {path: "ever/monitoring/grafana/provisioning/alerting/alert-rules.yml", action: "create"}
  - {path: "ever/monitoring/grafana/provisioning/alerting/contactpoints.yml", action: "create"}
  - {path: "ever/monitoring/grafana/provisioning/alerting/policies.yml", action: "create"}
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", action: "modify"}
  - {path: "docs/meetings/meeting_20260328_020000_exporter_dashboard_utilization_audit.md", action: "modify"}
input_signature: |
  alert-rules.yml: apiVersion:1, groups[].rules[].{title,condition(PromQL),for:5m}
  contactpoints.yml: apiVersion:1, contactPoints[].receivers[].{type:"webhook",settings.url}
  policies.yml: apiVersion:1, policies[].{receiver,matchers[]}
output_signature: |
  alert-rules.yml: 4 rules (CPU>90%,Mem>85%,PG Conn>80%,Redis Mem>70%), for:5m
  contactpoints.yml: 1 webhook contact point (placeholder URL)
  policies.yml: 1 default policy -> contact point
  ever-overview.json: +2 panels (handler error rate, top slow endpoints)
  회의록: 정정 기록 ("6개 전부 사용 중" -> "실질 4개, dormant 2개")
reference_files:
  - {path: "ever/monitoring/grafana/provisioning/datasources/datasource.yml", reason: "datasource UID 확인"}
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", reason: "패널 구조/PromQL 컨벤션"}
  - {path: "ever/monitoring/prometheus/prometheus.yml", reason: "scrape target/job label 확인"}
must_not:
  - "for 조건 누락 (R4 #2 alert fatigue)"
  - "contact point 없이 alert만 배포 (R4 #7)"
  - "Alertmanager 별도 컨테이너 도입 (Grafana Alerting 합의)"
  - "panel binding 기반 alert (PromQL expression 합의, R4 #4)"
test_criteria:
  - "alert-rules.yml, contactpoints.yml, policies.yml YAML 구문 검증 통과"
  - "모든 rule에 for: 5m 존재"
  - "contactpoints.yml에 webhook receiver 존재"
  - "ever-overview.json JSON 구문 검증 통과 + handler 에러율 패널 존재"
  - "회의록에 정정 기록 섹션 존재"
implementation_hints: |
  - PromQL alert: avg(rate(node_cpu_seconds_total{mode="idle"}[5m])) < 0.1
  - 에러율: sum(rate(http_requests_total{status=~"5.."}[5m])) by (handler)
  - 느린 EP: topk(5, histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])))
depends_on: []
```
