#!/usr/bin/env bash
#
# lint-promql-job-filter.sh
#
# Grafana 대시보드 JSON 내 모든 PromQL expr에 job= 또는 job=~ 필터가
# 존재하는지 자동 검증하는 CI용 스크립트.
#
# Usage:
#   lint-promql-job-filter.sh <dashboard_json_path>
#
# Exit codes:
#   0 - 모든 PromQL expr에 job 필터 존재
#   1 - job 필터 누락 패널 발견 또는 실행 오류

set -euo pipefail

# ── 인자 검증 ──────────────────────────────────────────────
if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <dashboard_json_path>" >&2
  exit 1
fi

DASHBOARD_JSON="$1"

if [[ ! -f "$DASHBOARD_JSON" ]]; then
  echo "ERROR: File not found: $DASHBOARD_JSON" >&2
  exit 1
fi

# ── jq 존재 여부 확인 ─────────────────────────────────────
if ! command -v jq &>/dev/null; then
  echo "ERROR: jq is not installed" >&2
  exit 1
fi

# ── PromQL expr 추출 ──────────────────────────────────────
# Grafana JSON 구조:
#   - 최상위 panels[].targets[].expr           (일반 패널)
#   - panels[].panels[].targets[].expr          (row 내부 패널 — collapsed/non-collapsed 모두)
# jq 필터로 패널 제목과 expr을 (title, expr) 쌍으로 추출한다.

JQ_FILTER='
  [
    # 최상위 패널 (type != row) 의 targets
    .panels[]
    | select(.type != "row")
    | .title as $title
    | .targets[]?
    | { title: $title, expr: .expr }
  ]
  +
  [
    # row 패널 내부 중첩 패널의 targets
    .panels[]
    | select(.type == "row")
    | .panels[]?
    | .title as $title
    | .targets[]?
    | { title: $title, expr: .expr }
  ]
'

ENTRIES=$(jq -c "$JQ_FILTER" "$DASHBOARD_JSON") || {
  echo "ERROR: Failed to parse JSON with jq" >&2
  exit 1
}

# ── 검사 수행 ─────────────────────────────────────────────
TOTAL=0
PASS_COUNT=0
FAIL_COUNT=0
EXIT_CODE=0

while IFS= read -r entry; do
  title=$(echo "$entry" | jq -r '.title')
  expr=$(echo "$entry" | jq -r '.expr')

  # expr이 비어있으면 건너뜀
  if [[ -z "$expr" || "$expr" == "null" ]]; then
    continue
  fi

  TOTAL=$((TOTAL + 1))

  # job= 또는 job=~ 패턴 존재 여부 검사 (따옴표 안의 값 무관)
  if echo "$expr" | grep -qE 'job\s*=~?\s*"'; then
    echo "PASS  panel=\"${title}\"  expr=\"${expr}\""
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    echo "FAIL  panel=\"${title}\"  expr=\"${expr}\""
    FAIL_COUNT=$((FAIL_COUNT + 1))
    EXIT_CODE=1
  fi
done < <(echo "$ENTRIES" | jq -c '.[]')

# ── 결과 요약 ─────────────────────────────────────────────
echo ""
echo "=== Summary ==="
echo "Total expressions : ${TOTAL}"
echo "PASS              : ${PASS_COUNT}"
echo "FAIL              : ${FAIL_COUNT}"

exit "$EXIT_CODE"
