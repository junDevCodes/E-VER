# Spec: 중복 row 삭제 + 유니크 패널 병합

```yaml
action_id: 2
summary: "Host/Database/Cache/Process 4개 중복 row 삭제 및 유니크 패널 상위 row로 이동"
priority: "P1"
target_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    action: "modify"

input_signature: |
  ever-overview.json 내 중복 4쌍 row 구조:
  - Host System row (원본) + Host row (중복)
  - PostgreSQL row (원본) + Database row (중복)
  - Redis row (원본) + Cache row (중복)
  - Processes row (원본) + Process row (중복)
  총 8 row, 중복 row 4개에 각 4패널 = 16패널 중복.

output_signature: |
  - 중복 4개 row(Host, Database, Cache, Process) 삭제.
  - 유니크 패널 이동:
    - Process row의 Open FDs 패널 -> Processes row로 이동
    - Database row의 pg_stat_activity_count 패널 -> PostgreSQL row로 이동
  - gridPos 좌표 재계산하여 레이아웃 정합성 유지.
  - 최종 패널 수: 36 -> 약 20패널.

reference_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    reason: "현재 row/패널 구조, gridPos 좌표, collapsed 상태 확인"

must_not:
  - "유니크 패널(Open FDs, pg_stat_activity_count) 삭제 금지 — 반드시 상위 row로 이동"
  - "원본 row(Host System, PostgreSQL, Redis, Processes) 삭제 금지"
  - "서비스명/container_name 변경 금지"
  - "dashboard uid 변경 금지 — ever-backend-overview 유지 필수"

test_criteria:
  - "ever-overview.json이 유효한 JSON으로 파싱된다"
  - "Host, Database, Cache, Process 이름의 중복 row가 존재하지 않는다"
  - "Open FDs 패널이 Processes row 내에 존재한다"
  - "pg_stat_activity_count 패널이 PostgreSQL row 내에 존재한다"
  - "모든 패널의 gridPos가 유효하다 (x+w <= 24, y >= 0)"
  - "dashboard uid가 ever-backend-overview로 유지된다"

implementation_hints: |
  JSON panels 배열에서 type=row인 항목과 그 하위 패널을 식별.
  중복 row는 title로 구분 (Host, Database, Cache, Process).
  유니크 패널 이동 후 gridPos.y를 원본 row 기준으로 재계산.
  atomic write(mv) + git 백업 후 수행.

depends_on:
  - action_id: 1
    reason: "NaN 방어 패치가 먼저 적용되어야 중복 row 삭제 시 패널 expr 정합성 유지"
```
