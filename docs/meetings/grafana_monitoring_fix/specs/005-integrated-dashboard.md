# Spec 005: 통합 대시보드 확충 (Host/DB/Cache/Process)

| 필드 | 값 |
|------|-----|
| ID | 5 |
| 우선순위 | P0 |
| 대상 파일 | `ever/monitoring/grafana/dashboards/ever-overview.json` |
| 브랜치 | `feat/monitoring-dashboard-integration` |
| 회의록 | `docs/meetings/meeting_20260327_233500_grafana_monitoring_fix.md` |

## 목적

기존 Backend API row만 있는 대시보드에 4개 row를 추가하여 통합 모니터링을 구성한다.

## 추가 Row 및 패널 (datasource UID: `prometheus`)

| Row | Exporter | 패널 (PromQL 요약) |
|-----|----------|---------------------|
| Host | node-exporter | CPU(`node_cpu_seconds_total`), Memory(`node_memory_MemAvailable_bytes`), Disk(`node_filesystem_avail_bytes`), Network I/O(`node_network_*_bytes_total`) |
| Database | postgres-exporter | Active Conn(`pg_stat_activity_count`), TXN/s(`pg_stat_database_xact_commit`), Cache Hit(`pg_stat_database_blks_hit`), DB Size(`pg_database_size_bytes`) |
| Cache | redis-exporter | Clients(`redis_connected_clients`), Memory(`redis_memory_used_bytes`), Hit Rate(`redis_keyspace_hits_total`), Ops/s(`redis_commands_processed_total`) |
| Process | process-exporter | CPU(`namedprocess_namegroup_cpu_seconds_total`), Memory(`namedprocess_namegroup_memory_bytes`), FDs(`open_filedesc`), Threads(`num_threads`) |

## 영향 범위

- ever-overview.json에 약 400줄 추가
- Grafana file provisioning으로 자동 반영
- [INCOMPLETE] 사용자 서버 기존 수집기 확인 후 PromQL 메트릭명 조정 필요할 수 있음 (사유: 조건부 합의 CR-1 미이행)

## 검증

1. Grafana UI에서 4개 row가 표시되는지 확인
2. Prometheus `/api/v1/targets`에서 각 exporter `up==1` 확인
