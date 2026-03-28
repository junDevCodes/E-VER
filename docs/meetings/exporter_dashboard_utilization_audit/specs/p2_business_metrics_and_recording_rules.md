# P2: Business Metrics + Recording Rules

```yaml
action_id: 3
summary: "FastAPI custom business metrics, Business Metrics row 신설, Prometheus recording rules"
priority: "P2"
target_files:
  - {path: "ever/backend/app/main.py", action: "modify"}
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", action: "modify"}
  - {path: "ever/monitoring/prometheus/recording-rules.yml", action: "create"}
input_signature: |
  main.py: prometheus_client Counter/Gauge/Histogram 추가
    Counter("app_signups_total","Total signups",["method"])
    Counter("app_logins_total","Total logins",["method"])
    Counter("app_business_errors_total","Business errors",["type"])
    Gauge("app_active_sessions","Active sessions",multiprocess_mode="livesum")
    Histogram("app_data_processing_seconds","Data processing duration")
  recording-rules.yml: groups[].rules[].{record:string, expr:PromQL}
output_signature: |
  main.py: 5개 custom metric, 모든 Gauge에 multiprocess_mode 명시
  ever-overview.json: Business Metrics row + 3-4 panels (가입/로그인 rate, 에러율, 처리 건수)
  recording-rules.yml: 복잡 PromQL 사전 집계 rule 5-8개
reference_files:
  - {path: "ever/backend/app/main.py", reason: "기존 앱 구조, instrumentator 설정"}
  - {path: "ever/monitoring/prometheus/prometheus.yml", reason: "rule_files 경로 추가 확인"}
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", reason: "기존 row 구조 파악"}
must_not:
  - "Gauge에 multiprocess_mode 미설정 (조건부 합의 #4, R4 #6)"
  - "NaN 방어 패치 제거/변경"
  - "recording rule record명과 원본 메트릭명 동일 (충돌 방지)"
test_criteria:
  - "main.py python -m py_compile 통과"
  - "모든 Gauge에 multiprocess_mode 인자 존재"
  - "recording-rules.yml YAML 구문 검증 통과"
  - "ever-overview.json JSON 구문 통과 + 'Business Metrics' row 존재"
  - "prometheus.yml에서 recording-rules.yml 참조 가능"
implementation_hints: |
  - Gauge multiprocess: Gauge("name","desc",multiprocess_mode="livesum"|"liveall"|"max"|"min")
  - recording rule: record: job:http_requests:rate5m, expr: sum(rate(http_requests_total[5m])) by (job)
  - prometheus.yml에 rule_files: ["recording-rules.yml"] 추가 필요
depends_on:
  - {action_id: 2, reason: "대시보드 구조 개선 후 Business Metrics row 추가 (P1->P2)"}
```
