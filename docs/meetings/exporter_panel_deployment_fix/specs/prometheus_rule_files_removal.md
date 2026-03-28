# P0: prometheus.yml rule_files 섹션 삭제

```yaml
action_id: 1
summary: "prometheus.yml에서 rule_files 섹션 2줄 삭제 (recording-rules.yml 참조 제거)"
priority: "P0"
target_files:
  - {path: "ever/monitoring/prometheus/prometheus.yml", action: "modify"}
input_signature: |
  prometheus.yml 29-31행:
    rule_files:
      - "recording-rules.yml"
output_signature: |
  rule_files 섹션(2줄) 완전 삭제.
  global 블록과 scrape_configs 사이에 빈 줄만 남음.
reference_files:
  - {path: "ever/docker-compose.monitoring.yml", reason: "Prometheus 컨테이너 설정 확인"}
  - {path: "docs/meetings/meeting_20260328_190000_exporter_panel_deployment_fix.md", reason: "회의 결론 근거"}
must_not:
  - "scrape_configs 수정 금지"
  - "global 블록 수정 금지"
  - "alerting 관련 설정 추가 금지"
  - "recording-rules.yml 파일 자체 삭제 금지 (Jenkinsfile 참조)"
test_criteria:
  - "prometheus.yml에 rule_files 키워드 미존재"
  - "YAML 구문 검증 통과 (python -c \"import yaml; yaml.safe_load(open('...'))\")"
  - "scrape_configs 6개 job 전부 보존 (prometheus, fastapi, node-exporter, process-exporter, postgres, redis)"
implementation_hints: |
  삭제 대상 (정확히 2줄 + 주석 1줄):
    # -- Recording Rules --
    rule_files:
      - "recording-rules.yml"
  삭제 후 global 블록과 scrape_configs 사이에 빈 줄 1개 유지.
depends_on: []
```
