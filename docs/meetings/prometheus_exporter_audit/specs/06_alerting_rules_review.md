# Spec: Alerting rules 설정 검토 [INCOMPLETE]

[INCOMPLETE] 사유: 이 회의 범위 밖으로 별도 논의 필요. rule_files 구체적 내용(alert 조건, threshold, 수신 채널)이 미합의 상태.

```yaml
action_id: 6
summary: "Prometheus rule_files 섹션 추가 검토 — 별도 논의 필요"
priority: "P2"
target_files:
  - path: "ever/monitoring/prometheus/prometheus.yml"
    action: "modify"

input_signature: |
  [INCOMPLETE] prometheus.yml의 현재 구조.
  rule_files 섹션이 미설정 상태이며, 추가할 규칙 파일 목록과
  alert 조건(expr, for, labels, annotations)은 별도 회의에서 결정 필요.

output_signature: |
  [INCOMPLETE] prometheus.yml에 rule_files 섹션 추가:
  rule_files:
    - "rules/*.yml"
  구체적 알림 규칙 내용은 미정.

reference_files:
  - path: "ever/monitoring/prometheus/prometheus.yml"
    reason: "현재 Prometheus 설정 구조 및 기존 섹션 확인"

must_not:
  - "이번 작업에서 구체적 alerting rule 내용을 임의로 작성하지 않을 것"
  - "기존 scrape_configs 변경 금지"
  - "서비스명/container_name 변경 금지"

test_criteria:
  - "[INCOMPLETE] 별도 회의 후 구체적 검증 기준 확정 필요"
  - "prometheus.yml이 유효한 YAML로 파싱된다 (최소 기준)"
  - "기존 scrape_configs가 변경 없이 유지된다"

implementation_hints: |
  이 액션은 별도 회의에서 알림 규칙 내용을 확정한 후 실행.
  현 단계에서는 rule_files 디렉토리 구조 준비 정도만 가능.
  alertmanager 연동 여부도 미결 상태.
```
