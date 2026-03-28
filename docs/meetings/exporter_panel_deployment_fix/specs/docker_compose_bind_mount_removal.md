# P0: docker-compose.monitoring.yml recording-rules.yml bind mount 삭제

```yaml
action_id: 2
summary: "docker-compose.monitoring.yml에서 recording-rules.yml bind mount 1줄 삭제"
priority: "P0"
target_files:
  - {path: "ever/docker-compose.monitoring.yml", action: "modify"}
input_signature: |
  prometheus.volumes 57행:
    - ./monitoring/prometheus/recording-rules.yml:/etc/prometheus/recording-rules.yml:ro
output_signature: |
  해당 bind mount 1줄 삭제.
  prometheus.yml bind mount와 named volume(prometheus_data) 사이에 빈 줄만 남음.
reference_files:
  - {path: "ever/monitoring/prometheus/prometheus.yml", reason: "rule_files 삭제와 연동 확인"}
  - {path: "docs/meetings/meeting_20260328_190000_exporter_panel_deployment_fix.md", reason: "회의 결론 근거"}
must_not:
  - "prometheus.yml bind mount 삭제 금지 (이것은 필수 설정)"
  - "named volume 수정 금지"
  - "Grafana 서비스 설정 수정 금지"
  - "recording-rules.yml 파일 자체 삭제 금지 (Jenkinsfile 참조)"
  - "다른 서비스(postgres-exporter, redis-exporter 등) 수정 금지"
test_criteria:
  - "docker-compose.monitoring.yml에 recording-rules 키워드 미존재"
  - "YAML 구문 검증 통과"
  - "docker compose -f ever/docker-compose.monitoring.yml config 정상 출력 (dry-run)"
  - "prometheus.yml bind mount 보존 확인"
implementation_hints: |
  삭제 대상 (정확히 1줄):
    - ./monitoring/prometheus/recording-rules.yml:/etc/prometheus/recording-rules.yml:ro
  57행 삭제. 전후 주석/빈줄 정리.
depends_on: []
```
