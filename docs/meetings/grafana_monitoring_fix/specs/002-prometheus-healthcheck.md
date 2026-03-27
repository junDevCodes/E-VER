# Spec 002: Prometheus healthcheck 추가

| 필드 | 값 |
|------|-----|
| ID | 2 |
| 우선순위 | P0 |
| 대상 파일 | `ever/docker-compose.monitoring.yml` |
| 브랜치 | `feat/monitoring-dashboard-integration` |
| 회의록 | `docs/meetings/meeting_20260327_233500_grafana_monitoring_fix.md` |

## 목적

Prometheus 서비스에 healthcheck를 추가하여 컨테이너가 실제로 ready 상태인지 감지한다. 현재 healthcheck가 없어 Prometheus crash loop을 감지하지 못하는 구조적 결함이 존재한다.

## 변경 내용

**파일**: `ever/docker-compose.monitoring.yml`, `prometheus` 서비스 블록 내부 (`restart: unless-stopped` 앞에 추가)

```yaml
# 추가할 내용
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:9090/-/ready"]
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 10s
```

## 영향 범위

- Prometheus 서비스에 healthcheck 속성 추가
- 이 healthcheck는 Spec 003 (Grafana depends_on condition)의 전제 조건
- 기존 동작에 부작용 없음 (healthcheck 실패해도 컨테이너 자체는 계속 실행)

## 검증 방법

```bash
docker inspect ever-prometheus --format='{{.State.Health.Status}}'
# 기대: healthy
```

## 근거

| 출처 | 등급 | 신뢰도 |
|------|------|--------|
| [Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/) | S+ | 0.95 |
