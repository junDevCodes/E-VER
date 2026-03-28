#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# validate-gridpos.sh — Grafana 대시보드 gridPos 충돌 검증 스크립트
#
# Usage: ./scripts/validate-gridpos.sh [JSON_FILE]
#   JSON_FILE: 대시보드 JSON 파일 경로 (기본: ever/monitoring/grafana/dashboards/ever-overview.json)
#
# Exit codes:
#   0 — 충돌 없음
#   1 — gridPos 충돌 발견 (충돌 좌표 출력)
#   2 — 파일 없음 또는 파싱 오류
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

DASHBOARD="${1:-ever/monitoring/grafana/dashboards/ever-overview.json}"

if [ ! -f "$DASHBOARD" ]; then
  echo "ERROR: File not found: $DASHBOARD" >&2
  exit 2
fi

# ── jq 사용 가능 시 jq로 검증, 아니면 python fallback ──
validate_with_jq() {
  # JSON 구문 검증
  if ! jq empty "$DASHBOARD" 2>/dev/null; then
    echo "ERROR: Invalid JSON in $DASHBOARD" >&2
    exit 2
  fi

  # 모든 패널(row 제외)의 gridPos 추출, 셀 단위로 충돌 검출
  # row 패널과 nested panels 모두 처리
  local conflicts
  conflicts=$(jq -r '
    # Flatten all panels (top-level and nested inside collapsed rows)
    [
      .panels[] |
      if .type == "row" then
        (if .panels then .panels[] else empty end)
      else
        .
      end
    ] |
    # Generate all occupied cells for each panel
    [
      .[] |
      . as $panel |
      .gridPos as $gp |
      range($gp.h) as $dy |
      range($gp.w) as $dx |
      {
        cell: "\($gp.x + $dx),\($gp.y + $dy)",
        panel: $panel.title
      }
    ] |
    # Group by cell coordinate
    group_by(.cell) |
    # Find cells occupied by more than one panel
    map(select(length > 1)) |
    # Format output
    .[] |
    "CONFLICT at (\(.[0].cell)): \([.[].panel] | join(" vs "))"
  ' "$DASHBOARD" 2>/dev/null)

  if [ -n "$conflicts" ]; then
    echo "gridPos conflicts found:" >&2
    echo "$conflicts" >&2
    exit 1
  fi

  echo "OK: No gridPos conflicts in $DASHBOARD"
  exit 0
}

validate_with_python() {
  DASHBOARD="$DASHBOARD" python -c "
import json, sys, os

try:
    with open(os.environ['DASHBOARD'], 'r', encoding='utf-8') as f:
        db = json.load(f)
except (json.JSONDecodeError, FileNotFoundError) as e:
    print(f'ERROR: {e}', file=sys.stderr)
    sys.exit(2)

# Flatten panels: top-level non-row + nested panels inside rows
all_panels = []
for p in db.get('panels', []):
    if p.get('type') == 'row':
        for sp in p.get('panels', []):
            all_panels.append(sp)
    else:
        all_panels.append(p)

# Check cell-level overlaps
occupied = {}
conflicts = []
for p in all_panels:
    gp = p.get('gridPos', {})
    x, y_pos, w, h = gp.get('x', 0), gp.get('y', 0), gp.get('w', 0), gp.get('h', 0)
    title = p.get('title', 'untitled')
    for dy in range(h):
        for dx in range(w):
            cell = (x + dx, y_pos + dy)
            if cell in occupied:
                conflicts.append(f'CONFLICT at ({cell[0]},{cell[1]}): {title} vs {occupied[cell]}')
            else:
                occupied[cell] = title

if conflicts:
    print('gridPos conflicts found:', file=sys.stderr)
    # Deduplicate conflict pairs
    seen = set()
    for c in conflicts:
        if c not in seen:
            print(c, file=sys.stderr)
            seen.add(c)
    sys.exit(1)

print(f'OK: No gridPos conflicts in ' + os.environ['DASHBOARD'])
sys.exit(0)
"
}

# Try jq first, fall back to python
if command -v jq &>/dev/null; then
  validate_with_jq
elif command -v python &>/dev/null; then
  validate_with_python
elif command -v python3 &>/dev/null; then
  # Replace python with python3 in the function
  validate_with_python() {
    DASHBOARD="$DASHBOARD" python3 -c "
import json, sys, os

try:
    with open(os.environ['DASHBOARD'], 'r', encoding='utf-8') as f:
        db = json.load(f)
except (json.JSONDecodeError, FileNotFoundError) as e:
    print(f'ERROR: {e}', file=sys.stderr)
    sys.exit(2)

all_panels = []
for p in db.get('panels', []):
    if p.get('type') == 'row':
        for sp in p.get('panels', []):
            all_panels.append(sp)
    else:
        all_panels.append(p)

occupied = {}
conflicts = []
for p in all_panels:
    gp = p.get('gridPos', {})
    x, y_pos, w, h = gp.get('x', 0), gp.get('y', 0), gp.get('w', 0), gp.get('h', 0)
    title = p.get('title', 'untitled')
    for dy in range(h):
        for dx in range(w):
            cell = (x + dx, y_pos + dy)
            if cell in occupied:
                conflicts.append(f'CONFLICT at ({cell[0]},{cell[1]}): {title} vs {occupied[cell]}')
            else:
                occupied[cell] = title

if conflicts:
    print('gridPos conflicts found:', file=sys.stderr)
    seen = set()
    for c in conflicts:
        if c not in seen:
            print(c, file=sys.stderr)
            seen.add(c)
    sys.exit(1)

print(f'OK: No gridPos conflicts in ' + os.environ['DASHBOARD'])
sys.exit(0)
"
  }
  validate_with_python
else
  echo "ERROR: Neither jq nor python found. Install one of them." >&2
  exit 2
fi
