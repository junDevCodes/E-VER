# 모니터링 시스템 구성 — E-VER

> **문서 버전**: 1.0
> **작성일**: 2026-03-28
> **대상 파일**: `ever/docker-compose.monitoring.yml`, `ever/monitoring/`

---

## 1. 개요

E-VER 프로젝트의 모니터링 스택은 **Prometheus + Grafana** 기반으로 구성되며,
Jenkins 파이프라인을 통해 자동 배포됩니다.

```
┌─────────────┐     scrape      ┌──────────────────┐
│  Exporters  │ ──────────────→ │   Prometheus      │
│  (4종)      │                 │   v2.54.1         │
└─────────────┘                 └────────┬─────────┘
                                         │ query
                                         ▼
                                ┌──────────────────┐
                                │   Grafana         │
                                │   (ever-overview) │
                                └──────────────────┘
```

## 2. 서비스 구성

| 서비스 | 이미지 | 포트 | 역할 |
|--------|--------|------|------|
| Prometheus | `prom/prometheus:v2.54.1` | 9090 | 메트릭 수집/저장 (TSDB, 15일 보관) |
| Grafana | grafana/grafana | 3000 | 대시보드 시각화 |
| postgres-exporter | prometheuscommunity/postgres-exporter | 9187 | PostgreSQL 메트릭 |
| redis-exporter | oliver006/redis_exporter | 9121 | Redis 메트릭 |
| node-exporter | prom/node-exporter | 9100 | 호스트 OS 메트릭 |
| process-exporter | ncabatoff/process-exporter | 9256 | 프로세스 메트릭 |

## 3. 서비스 의존성 및 헬스체크

### 3.1 Prometheus 헬스체크

Prometheus에 헬스체크가 설정되어 있어 실제 ready 상태를 감지합니다:

```yaml
healthcheck:
  test: ["CMD", "wget", "--spider", "-q", "http://localhost:9090/-/ready"]
  interval: 15s
  timeout: 5s
  retries: 3
  start_period: 10s
```

### 3.2 Grafana 시작 조건

Grafana는 Prometheus가 `healthy` 상태일 때만 시작됩니다:

```yaml
depends_on:
  prometheus:
    condition: service_healthy
```

이로써 Grafana가 시작 직후 "No data" 상태가 되는 문제를 방지합니다.

### 3.3 Lifecycle API

Prometheus에 `--web.enable-lifecycle` 플래그가 활성화되어 있어
무중단 설정 리로드가 가능합니다:

```bash
# 설정 리로드 (컨테이너 재시작 불필요)
curl -X POST http://localhost:9090/-/reload
```

## 4. 통합 대시보드 (ever-overview)

`ever/monitoring/grafana/dashboards/ever-overview.json`에 정의된
통합 대시보드는 5개 Row로 구성됩니다:

| Row | Exporter | 패널 |
|-----|----------|------|
| **Backend API** | Spring Actuator | API 응답시간, 요청수, 에러율, JVM 메모리 |
| **Host** | node-exporter | CPU, Memory, Disk, Network I/O |
| **Database** | postgres-exporter | Active Connections, TXN/s, Cache Hit Rate, DB Size |
| **Cache** | redis-exporter | Connected Clients, Memory Used, Hit Rate, Ops/s |
| **Process** | process-exporter | Process CPU, Memory, Open FDs, Threads |

### 4.1 대시보드 프로비저닝

대시보드는 **Grafana file provisioning**으로 자동 적용됩니다:
- 마운트: `./monitoring/grafana/dashboards:/etc/grafana/dashboards:ro`
- 프로비저닝 설정: `./monitoring/grafana/provisioning:/etc/grafana/provisioning:ro`
- JSON 파일 수정 후 Grafana 재시작하면 자동 반영

## 5. Jenkins 배포 파이프라인

`Deploy Monitoring` 스테이지에서 모니터링 스택을 배포하며,
배포 후 Prometheus target health를 자동 검증합니다:

```
Deploy Monitoring
  ├─ docker compose up -d (모니터링 서비스 기동)
  ├─ Grafana 재시작 (대시보드 프로비저닝 반영)
  └─ Prometheus target health 검증
       ├─ 15초 대기 (Prometheus ready)
       ├─ /api/v1/targets 조회
       └─ DOWN target 있으면 [WARN] 출력 (빌드 실패 아님)
```

## 6. 운영 가이드

### 수집기 상태 확인

```bash
# 전체 target 상태
curl -s http://localhost:9090/api/v1/targets | python3 -c "
import sys, json
data = json.load(sys.stdin)
for t in data['data']['activeTargets']:
    print(f\"{t['labels'].get('job','?'):20s} {t['health']}\")"
```

### Prometheus 설정 리로드

```bash
curl -X POST http://localhost:9090/-/reload
```

### 대시보드 수동 갱신

```bash
docker restart ever-grafana
```
