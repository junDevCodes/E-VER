# P1: 대시보드 구조 전면 개선

```yaml
action_id: 2
summary: "collapsed 해제, USE+RED row 재배치, height 차등, 핵심 메트릭 추가, KPI 확장, NaN 보존, gridPos 검증"
priority: "P1"
target_files:
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", action: "modify"}
  - {path: "scripts/validate-gridpos.sh", action: "create"}
input_signature: |
  ever-overview.json: panels[].collapsed->false, panels[].gridPos, panels[].type
  validate-gridpos.sh: $1=JSON 파일 경로 (기본 ever-overview.json)
output_signature: |
  ever-overview.json: 모든 row collapsed=false, row순서=KPI>Backend(RED)>PG(RED)>Redis(RED)>Host(USE)>Process(USE)
  height 차등: stat=3,timeseries=5,table/heatmap=7, KPI strip 12개(+load_avg,pg_locks,redis_cmd_dur,proc_cpu)
  신규 패널 12-15개: pg_locks,pg_stat_statements,pg_dead_tuples,redis_commands_duration,redis_blocked_clients,
    redis_fragmentation_ratio,node_load1/5/15,node_disk_io_time,process_io_bytes,process_context_switches,
    process_worst_fd_ratio,scrape_duration,tsdb_size
  validate-gridpos.sh: exit 0(정상) 또는 exit 1+충돌 좌표 출력
reference_files:
  - {path: "ever/monitoring/grafana/dashboards/ever-overview.json", reason: "기존 구조, gridPos, NaN 패치 위치"}
  - {path: "ever/monitoring/prometheus/prometheus.yml", reason: "job label 확인"}
must_not:
  - "NaN 방어 패치(5개 패널 > 0 분모 가드) 제거/변경 (조건부 합의 #3)"
  - "다중 대시보드 분리 (강화 단일 대시보드 합의)"
  - "패널 height 일괄 동일값 (유형별 차등 합의)"
  - "gridPos 충돌 상태로 커밋 (검증 스크립트 필수)"
test_criteria:
  - "ever-overview.json JSON 구문 검증 통과"
  - "모든 row collapsed=false"
  - "stat h=3, timeseries h=5, table/heatmap h=7"
  - "KPI strip >= 12개"
  - "NaN 방어 패치 5개 패널 > 0 가드 diff 검증 통과"
  - "validate-gridpos.sh exit 0"
  - "pg_locks, redis_commands_duration, node_load 패널 각 1개+ 존재"
implementation_hints: |
  - jq 중복 검출: jq '[..gridPos?] | group_by([.x,.y,.w,.h]) | map(select(length>1))'
  - USE=Utilization/Saturation/Errors(인프라), RED=Rate/Errors/Duration(서비스)
depends_on:
  - {action_id: 1, reason: "alerting 배포 완료 후 대시보드 수정 (조건부 합의 #1)"}
```
