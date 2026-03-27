# Spec 004: --web.enable-lifecycle 플래그 추가

| 필드 | 값 |
|------|-----|
| ID | 4 |
| 우선순위 | P0 |
| 대상 파일 | `ever/docker-compose.monitoring.yml` |
| 브랜치 | `feat/monitoring-dashboard-integration` |
| 회의록 | `docs/meetings/meeting_20260327_233500_grafana_monitoring_fix.md` |

## 목적

Prometheus command에 `--web.enable-lifecycle`을 추가하여 HTTP `/-/reload` 엔드포인트를 활성화한다. SIGHUP 대비 스크립트 자동화/CI 통합에 적합하다.

## 변경 내용

**파일**: `ever/docker-compose.monitoring.yml`, `prometheus.command` 섹션 마지막에 1줄 추가

```yaml
    command:
      - "--config.file=/etc/prometheus/prometheus.yml"
      - "--storage.tsdb.path=/prometheus"
      - "--storage.tsdb.retention.time=15d"
      - "--web.console.libraries=/etc/prometheus/console_libraries"
      - "--web.console.templates=/etc/prometheus/consoles"
      - "--web.enable-lifecycle"            # 추가
```

## 영향 범위

- `POST /-/reload` (config 무중단 reload) 및 `POST /-/quit` (graceful shutdown) 활성화
- 기존 SIGHUP 방식과 병행 가능

## 검증

```bash
curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:9090/-/reload
# 기대: 200
```

## 근거

| 출처 | 등급 | 신뢰도 |
|------|------|--------|
| [Reloading Prometheus Configuration](https://www.robustperception.io/reloading-prometheus-configuration/) | S+ | 0.95 |
