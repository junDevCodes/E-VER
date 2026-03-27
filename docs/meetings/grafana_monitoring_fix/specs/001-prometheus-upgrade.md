# Spec 001: Prometheus v2.54.1 업그레이드

| 필드 | 값 |
|------|-----|
| ID | 1 |
| 우선순위 | P0 |
| 대상 파일 | `ever/docker-compose.monitoring.yml` |
| 브랜치 | `feat/monitoring-dashboard-integration` |
| 회의록 | `docs/meetings/meeting_20260327_233500_grafana_monitoring_fix.md` |
| 조건부 합의 | CR-3 (Prometheus v2.54.1 포함) |

## 목적

Prometheus를 v2.48.0에서 v2.54.1로 업그레이드한다. v2.48 -> v2.54 사이에 breaking change가 없으므로 하위 호환이 보장된다.

## 변경 내용

**파일**: `ever/docker-compose.monitoring.yml` (49번째 줄)

```yaml
# Before
image: prom/prometheus:v2.48.0

# After
image: prom/prometheus:v2.54.1
```

## 영향 범위

- Prometheus 컨테이너 이미지만 변경
- 설정 파일(prometheus.yml), 볼륨, 네트워크에 영향 없음
- `docker compose up -d` 시 Prometheus 컨테이너만 재생성

## 검증 방법

```bash
docker exec ever-prometheus prometheus --version
# 기대: prometheus, version 2.54.1
```

## 근거

| 출처 | 등급 | 신뢰도 |
|------|------|--------|
| [Prometheus Releases](https://github.com/prometheus/prometheus/releases) | S+ | 0.95 |
