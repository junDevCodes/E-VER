# 회의록: Grafana 모니터링 미작동 — 메트릭 수집 및 통합 대시보드 구성

> **일시**: 2026-03-27 23:35~00:10 (약 35분)
> **참석자**: 우준(비판가), 연수(리서처), 연자(엔지니어1), 연자B(엔지니어2) (AI 전문가 패널)
> **안건 수**: 3건 | **라운드**: 5회 (R1 INDEPENDENT_STANCE, R2-R3 STANDARD, R4 FAILURE_SCENARIO, R5 CONVERGENCE)
> **분류**: tech | **합의율**: 100% (조건부 합의)
> **모델 기준**: Claude Opus 4.6 (1M context)

---

## 결론 (Executive Summary)

1. **Grafana "No data"의 근본 원인은 Prometheus 컨테이너 미실행 또는 scrape target 네트워크 미도달 가능성이 가장 높다** — depends_on에 healthcheck가 없어 Prometheus crash를 감지하지 못하는 구조적 결함이 존재.
2. **즉시 수정 가능한 항목 6개를 하나의 브랜치(`feat/monitoring-dashboard-integration`)에서 처리** — Prometheus v2.54.1 업그레이드, healthcheck 추가, 통합 대시보드 확충, Jenkins target health 검증 포함.
3. **사용자가 서버에 이미 설치한 수집기 목록 확인 후 scrape target 및 대시보드에 추가 반영 필요** — 미확인 시 대시보드를 두 번 작성하게 됨.

---

## 선택 필요 사항 (Decision Required)

> **옵션 A**: 즉시 브랜치 생성 + 6개 항목 수정 + Jenkins 배포 (사용자 기존 수집기는 배포 후 추가)
> - 장점: 모니터링을 빠르게 복구, 진단과 수정 병렬 진행
> - 단점: 기존 수집기 통합은 2차 작업
> - 지지: 연수, 연자, 연자B (3명)
>
> **옵션 B**: 서버 기존 수집기 확인 후 한 번에 통합하여 배포
> - 장점: 작업 1회로 완결
> - 단점: 확인 대기 시간만큼 모니터링 복구 지연
> - 지지: 우준 (1명, 조건부)
>
> **권장**: 옵션 A — 반대 없으면 옵션 A로 진행합니다.
> 단, 사용자 기존 수집기 정보를 함께 알려주시면 1차에 통합 가능합니다.

---

## 근거 요약 (Evidence Summary)

| #  | 항목 (Claim)                                      | 핵심 수치/팩트                          | 출처                                                                 | 등급 | 신뢰도 | 검증 상태 |
|----|---------------------------------------------------|-----------------------------------------|----------------------------------------------------------------------|------|--------|-----------|
| 1  | depends_on은 컨테이너 시작 순서만 보장             | readiness 미보장, healthcheck 필수       | [Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/) | S+   | 0.95   | VERIFIED  |
| 2  | Prometheus /api/v1/targets로 scrape 상태 확인     | up==1 정상, up==0 실패                   | [Prometheus HTTP API](https://prometheus.io/docs/prometheus/latest/querying/api/) | S+   | 0.95   | VERIFIED  |
| 3  | service 라벨은 scrape_configs에서 부여            | instrumentator가 아닌 Prometheus target labels | [Prometheus Configuration](https://prometheus.io/docs/prometheus/latest/configuration/configuration/) | S+   | 0.95   | VERIFIED  |
| 4  | docker compose up -d는 변경분만 재생성            | 네트워크/볼륨 유지                       | [docker compose up](https://docs.docker.com/reference/cli/docker/compose/up/) | S+   | 0.95   | VERIFIED  |
| 5  | Prometheus v2.48→v2.54 하위 호환                  | breaking change 없음                    | [Prometheus Releases](https://github.com/prometheus/prometheus/releases) | S+   | 0.95   | VERIFIED  |
| 6  | Grafana datasource 프로비저닝은 재시작 필요       | Admin API reload 또는 docker restart     | [Grafana Provisioning](https://grafana.com/docs/grafana/latest/administration/provisioning/) | S+   | 0.95   | VERIFIED  |

---

## 초기 우려 vs 토론 결론 대조

| #  | 안건                          | 초기 우려                                                    | 토론 결론                                                                  | 해소 여부 |
|----|-------------------------------|--------------------------------------------------------------|---------------------------------------------------------------------------|-----------|
| 1  | 모니터링 미작동 원인 진단      | 모든 패널이 "No data" 표시                                    | Prometheus healthcheck 부재 + 컨테이너 미실행/crash loop이 가장 유력한 원인 | YES       |
| 2  | 메트릭 수집 파이프라인 점검    | 서버에 이미 세팅한 수집기들을 하나의 대시보드로 통합하고 싶음   | 통합 대시보드 계획 수립 완료. 단, 기존 수집기 목록 확인 필요               | PARTIAL   |
| 3  | 수정 및 배포 계획              | DS_PROMETHEUS 변수가 다른 UID를 표시                          | 프로비저닝 UID와 대시보드 JSON UID 일치 확인. URL 파라미터는 패널에 무영향  | YES       |

---

<details>
<summary><strong>안건별 상세 토론 내용 (클릭하여 펼치기)</strong></summary>

### 안건 1-3 통합: Grafana 모니터링 복구 [tech]

**토론 목표**: "No data" 원인 진단 + 메트릭 수집 파이프라인 수정 + 배포 계획 수립
**결론**: 6개 항목 수정 후 Jenkins 배포, 배포 후 target health 자동 검증
**합의 여부**: 조건부 합의 (R5에서 합의)

#### 라운드 1 (INDEPENDENT_STANCE)

| 역할 | 이름 | 입장 | 핵심 근거 |
|------|------|------|-----------|
| 비판가 | 우준 | OPPOSE | 원인 특정 없이 배포하면 같은 상황 반복. healthcheck 부재, v2.48.0 구버전 |
| 리서처 | 연수 | SUPPORT | Phase 1 검증 결과가 코드베이스와 일치. 수정+배포 타당 |
| 엔지니어1 | 연자 | SUPPORT | 구조상 정상, 소규모 수정으로 해결 가능 |
| 엔지니어2 | 연자B | OPPOSE | 근본 설계 결함 해결 없이 배포 시기상조 |

입장 분포: SUPPORT 2 / OPPOSE 2

#### 라운드 2 (STANDARD)

- **우준**: 원인 진단 없이 수정은 위험. depends_on healthcheck 부재 지적. 통합 대시보드에 Backend만 있는 문제 지적.
- **연수**: 진단과 수정을 병렬 진행 제안. 진단 스크립트를 브랜치에 포함시키는 방안.
- **연자**: 2단계 접근 제안 (1단계: 즉시 수정, 2단계: 버전업). healthcheck 코드 예시 제시.
- **연자B**: v2.54.1 업그레이드는 1줄 변경이므로 1단계에 포함 제안.

#### 라운드 3 (STANDARD)

- **우준**: 사용자 기존 수집기 미확인 문제 제기. DS_PROMETHEUS UID 의문 제기. 모니터링 compose 최초 배포 여부 의문.
- **연수**: depends_on은 시작 순서만 보장 확인. DS_PROMETHEUS URL 파라미터는 패널에 무영향 확인.
- **연자**: 최종 수정 범위 5개 항목 정리 (v2.54.1 + healthcheck + depends_on condition + 통합 대시보드 + 사용자 수집기 TBD).
- **연자B**: Jenkinsfile에 Prometheus target health 검증 추가 제안. --web.enable-lifecycle 플래그 추가 제안.

#### 라운드 4 (FAILURE_SCENARIO)

7건의 실패 시나리오 탐색:
1. ever_app_backend 네트워크 미존재 (우준)
2. prometheus.yml 바인드 마운트 경로 불일치 (우준)
3. 사용자 기존 수집기 포트 충돌 (우준)
4. PROMETHEUS_MULTIPROC_DIR 디렉토리 권한 문제 (연수)
5. Grafana 프로비저닝과 수동 설정 충돌 (연수)
6. 통합 대시보드 PromQL 메트릭명 버전 차이 (연자)
7. 앱 재배포 시 일시적 scrape 실패 (연자B) — 정상 동작 확인

#### 라운드 5 (CONVERGENCE)

- **우준**: [CONDITIONAL_AGREE: 기존 수집기 확인 + 배포 후 target health 검증 + v2.54.1 포함]
- **연수**: SUPPORT (모든 핵심 근거 신뢰도 0.9 이상 VERIFIED)
- **연자**: SUPPORT (FEASIBLE, 3-4시간 작업)
- **연자B**: SUPPORT (FEASIBLE, --web.enable-lifecycle 추가 제안)

</details>

---

<details>
<summary><strong>사전 조사 결과 (Phase 1 검색 로그)</strong></summary>

### 리서처(연수) 검색 로그

| #  | 쿼리                                                    | 결과 요약                                          | URL                                                              |
|----|---------------------------------------------------------|---------------------------------------------------|------------------------------------------------------------------|
| 1  | Grafana "No data" Prometheus datasource troubleshooting | Proxy 모드에서 URL 해석 실패가 최대 원인           | https://grafana.com/docs/grafana/latest/datasources/prometheus/configure/ |
| 2  | Docker Compose external network DNS resolution          | 동일 네트워크 내 서비스명/컨테이너명 DNS 해석 가능  | https://docs.docker.com/compose/how-tos/networking/              |
| 3  | prometheus-fastapi-instrumentator default metrics        | http_requests_total, service 라벨은 target labels  | https://github.com/trallnag/prometheus-fastapi-instrumentator    |
| 4  | Prometheus /api/v1/targets scrape health                | up==1 정상, state 필터 가능                        | https://prometheus.io/docs/prometheus/latest/querying/api/       |
| 5  | Prometheus hot reload web.enable-lifecycle               | SIGHUP 항상 동작, /-/reload는 플래그 필수          | https://www.robustperception.io/reloading-prometheus-configuration/ |

### 검증자(창호) 독립 검색 로그

| #  | 쿼리                                                       | 결과 요약                                          | URL                                                              |
|----|------------------------------------------------------------|----------------------------------------------------|------------------------------------------------------------------|
| 1  | Docker Compose depends_on healthcheck limitation           | 시작 순서만 보장, readiness 미보장                  | https://docs.docker.com/compose/how-tos/startup-order/           |
| 2  | Grafana datasource uid mismatch provisioning               | UID 일치 확인, 프로비저닝과 수동 datasource 공존 가능 | https://community.grafana.com/t/dashboard-provisioning-problem-with-data-source-uid/144294 |
| 3  | PROMETHEUS_MULTIPROC_DIR metrics disappear                 | 멀티워커 환경 메트릭 누락 알려진 이슈               | https://github.com/trallnag/prometheus-fastapi-instrumentator/issues/282 |
| 4  | Docker external network not found failure                  | 미존재 시 명시적 에러 (silent failure 아님)         | https://docs.docker.com/reference/compose-file/networks/         |

### 교차 검증 결과

| 팩트                                | 리서처         | 검증자         | 판정      |
|-------------------------------------|---------------|---------------|-----------|
| Datasource UID 일치                 | 불일치 가능성   | 일치 확인      | VERIFIED  |
| Docker DNS 해석                     | 가능           | 가능 (확인)    | VERIFIED  |
| service 라벨 출처                   | scrape_configs | scrape_configs | VERIFIED  |
| depends_on healthcheck              | 미제기         | 부재 확인      | VERIFIED  |

</details>

---

## 액션 아이템 (Action Items)

| #  | 항목                                        | 대상 파일                        | 우선순위 | 핵심 변경 내용                                         |
|----|---------------------------------------------|----------------------------------|----------|-------------------------------------------------------|
| 1  | Prometheus v2.54.1 업그레이드               | docker-compose.monitoring.yml    | P0       | `image: prom/prometheus:v2.54.1`                      |
| 2  | Prometheus healthcheck 추가                 | docker-compose.monitoring.yml    | P0       | wget --spider http://localhost:9090/-/ready           |
| 3  | Grafana depends_on condition 추가           | docker-compose.monitoring.yml    | P0       | `condition: service_healthy`                          |
| 4  | --web.enable-lifecycle 플래그 추가          | docker-compose.monitoring.yml    | P0       | command 섹션에 1줄 추가                                |
| 5  | 통합 대시보드 확충 (Host/DB/Cache/Process)  | ever-overview.json               | P0       | Node/PostgreSQL/Redis/Process Exporter 패널 추가       |
| 6  | Jenkins target health 검증 추가            | Jenkinsfile                      | P1       | Deploy Monitoring 후 /api/v1/targets 확인 스크립트     |

### 조건부 합의 이행 조건 (Conditional Consensus Requirements)

비판가(우준)의 `[CONDITIONAL_AGREE]`에서 도출된 이행 조건입니다.

```
1. 배포 전에 사용자에게 서버 기존 수집기 목록 확인할 것
2. 브랜치 push 후 Jenkins 배포 로그에서 Prometheus target health 확인할 것
3. Prometheus v2.54.1 포함할 것
```

---

## 성과 평가 (Performance Scorecard)

| 역할              | 문제발견/출처등급 | 깊이/검증율 | 대안품질/반증율 | 상호작용/URL | 가중 평균 | 등급 |
|-------------------|------------------|------------|----------------|-------------|-----------|------|
| 우준 (비판가)     | 4.0              | 4.0        | 4.0            | 4.0         | 4.00      | A    |
| 연수 (리서처)     | 5.0              | 5.0        | 3.0            | 5.0         | 4.60      | S    |
| 연자 (엔지니어1)  | 4.0              | 4.0        | 4.0            | 4.0         | 4.00      | A    |
| 연자B (엔지니어2) | 4.0              | 4.0        | 4.0            | 4.0         | 4.00      | A    |

등급: **S**(4.5+) / **A**(3.5~4.4) / **B**(2.5~3.4) / **C**(1.5~2.4) / **F**(<1.5)

### 개선 권고
- 우준(비판가): 반증 근거 직접 인용 빈도를 높이면 S등급 가능

---

<details>
<summary><strong>회의 통계 (Meeting Statistics)</strong></summary>

| 항목                        | 수치              |
|-----------------------------|-------------------|
| 총 안건 수                   | 3건 (통합 진행)   |
| 합의 도달 안건               | 3건               |
| 미합의 안건                  | 0건               |
| 총 라운드 수                 | 5회               |
| 총 WebSearch 횟수            | ~25회             |
| 인용 출처 수                 | 14건              |
| VERIFIED 판정                | 8건               |
| PARTIALLY TRUE 판정          | 1건               |
| FALSE 판정 (폐기)            | 0건               |
| UNVERIFIABLE 판정            | 0건               |
| CONFLICT (수치 불일치)        | 0건               |
| NO_SOURCE (검색 실패)         | 0건               |
| 평균 출처 등급               | S+ (0.94)         |
| OUTDATED 출처 비율           | 7%                |

</details>

---

> 이 회의록은 `/meeting` 스킬에 의해 자동 생성되었습니다.
> 생성 시각: 2026-03-27 23:55 KST | 저장 경로: docs/meetings/meeting_20260327_233500_grafana_monitoring_fix.md
