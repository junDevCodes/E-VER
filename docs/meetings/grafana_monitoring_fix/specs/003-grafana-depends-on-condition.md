# Spec 003: Grafana depends_on condition 추가

| 필드 | 값 |
|------|-----|
| ID | 3 |
| 우선순위 | P0 |
| 대상 파일 | `ever/docker-compose.monitoring.yml` |
| 브랜치 | `feat/monitoring-dashboard-integration` |
| 회의록 | `docs/meetings/meeting_20260327_233500_grafana_monitoring_fix.md` |
| 선행 조건 | Spec 002 (Prometheus healthcheck) 완료 필수 |

## 목적

Grafana의 depends_on을 단순 시작 순서 보장에서 Prometheus healthy 상태 대기로 변경한다. 현재 `depends_on: - prometheus`는 컨테이너 시작만 보장하며 readiness를 보장하지 않는다.

## 변경 내용

**파일**: `ever/docker-compose.monitoring.yml`, `grafana` 서비스의 `depends_on` 섹션 (203-204번째 줄)

```yaml
# Before
    depends_on:
      - prometheus

# After
    depends_on:
      prometheus:
        condition: service_healthy
```

## 영향 범위

- Grafana 컨테이너가 Prometheus healthy 판정 후에만 시작
- Prometheus healthcheck 실패 시 Grafana 시작 지연 (의도된 동작)
- Spec 002가 선행되지 않으면 Grafana가 영원히 시작하지 못함

## 검증 방법

```bash
# Prometheus가 healthy인지 확인 후 Grafana 상태 확인
docker inspect ever-prometheus --format='{{.State.Health.Status}}'
docker inspect ever-grafana --format='{{.State.Status}}'
# 기대: healthy / running
```

## 근거

| 출처 | 등급 | 신뢰도 |
|------|------|--------|
| [Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/) | S+ | 0.95 |
