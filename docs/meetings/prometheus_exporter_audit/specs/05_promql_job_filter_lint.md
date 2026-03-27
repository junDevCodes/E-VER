# Spec: PromQL job 필터 lint 스크립트

```yaml
action_id: 5
summary: "CI에서 ever-overview.json의 모든 PromQL에 job 필터 존재 여부를 자동 검증하는 스크립트"
priority: "P2"
target_files:
  - path: "scripts/lint-promql-job-filter.sh"
    action: "create"

input_signature: |
  스크립트 인자:
  lint-promql-job-filter.sh <dashboard_json_path>
  - dashboard_json_path: Grafana 대시보드 JSON 파일 경로 (필수)
  stdin: 없음
  환경 의존: jq (JSON 파서), bash

output_signature: |
  - 종료 코드 0: 모든 PromQL expr에 job= 또는 job=~ 필터 존재
  - 종료 코드 1: job 필터 누락 패널 발견
  - stdout: 검사 결과 요약 (패널 제목, expr, PASS/FAIL)
  - stderr: 에러 메시지 (파일 미존재, jq 미설치 등)

reference_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    reason: "lint 대상 JSON 구조 파악 — panels[].targets[].expr 경로 확인"

must_not:
  - "PromQL 구문 파싱 라이브러리 의존 금지 — jq + 정규식 기반 경량 검사만 수행"
  - "대시보드 JSON 수정 금지 — 읽기 전용 검증 스크립트"
  - "서비스명/container_name 변경 금지"

test_criteria:
  - "scripts/lint-promql-job-filter.sh 파일이 존재하고 실행 권한이 있다"
  - "job 필터가 있는 패널에 대해 PASS를 반환한다"
  - "job 필터가 없는 패널에 대해 FAIL을 반환하고 종료 코드 1을 반환한다"
  - "bash -n scripts/lint-promql-job-filter.sh 구문 검증을 통과한다"

implementation_hints: |
  jq로 .panels[].targets[].expr 및 중첩 .panels[].panels[].targets[].expr 추출.
  각 expr에서 job= 또는 job=~ 패턴 존재 여부를 grep으로 검사.
  CI 파이프라인(Jenkinsfile)에 lint 단계 추가는 별도 작업.
```
