# 회의록: Prometheus Exporter 연결 상태 및 대시보드 활용도 감사

> **일시**: 2026-03-28
> **참석자**: 우준(비판가), 연수(리서처), 연자(엔지니어1), 연자B(엔지니어2) (AI 전문가 패널)
> **안건 수**: 3건 | **라운드**: 5회 (R1 INDEPENDENT_STANCE, R2-R3 STANDARD, R4 FAILURE_SCENARIO, R5 CONVERGENCE)
> **분류**: tech | **합의율**: 100% (전원 AGREE, 우준 CONDITIONAL_AGREE)
> **모델 기준**: Claude Opus 4.6 (1M context)

---

## 결론 (Executive Summary)

1. **6개 Prometheus exporter 모두 정상 연결 + 대시보드 사용 중이다.** prometheus 자체만 직접 패널 부재(KPI strip 추가 예정).
2. **대시보드에 4쌍 16패널 중복이 존재하며, 중복 row의 job 필터 누락 + NaN 방어 부재가 실질적 기술 부채다.** 2단계 작업으로 36패널 -> 약 20패널로 축소 가능.
3. **서비스명/container_name 네이밍 불일치는 기능적 문제 없으므로 현 상태 유지.** TSDB 시계열 분리 리스크로 통일 보류.

---

## 근거 요약 (Evidence Summary)

| # | 항목 (Claim) | 핵심 수치/팩트 | 출처 | 등급 | 신뢰도 | 검증 상태 |
|---|---|---|---|---|---|---|
| 1 | Docker DNS: service_name/container_name 양쪽 해석 가능 | 내부 DNS 127.0.0.11 등록 | [Docker Compose Networking](https://docs.docker.com/compose/how-tos/networking/) | S+ | 1.00 | VERIFIED |
| 2 | 6개 exporter 포트 = 공식 기본값 | 9090, 8000, 9100, 9256, 9187, 9121 | [Prometheus Exporters](https://prometheus.io/docs/instrumenting/exporters/) | S+ | 1.00 | VERIFIED |
| 3 | FastAPI metrics_path 정합 | /api/v1/metrics 커스텀 경로 일치 | [prometheus-fastapi-instrumentator](https://github.com/trallnag/prometheus-fastapi-instrumentator) | S+ | 1.00 | VERIFIED |
| 4 | 중복 row에 job 필터 누락 (~16패널) | best practice 위반 | [Prometheus Configuration](https://prometheus.io/docs/prometheus/latest/configuration/configuration/) | S+ | 1.00 | VERIFIED |
| 5 | rate() NaN 방어 없음 (5패널) | 0/0=NaN 위험 | [PromQL: return 0 instead of no data](https://nklya.medium.com/promql-how-to-return-0-instead-of-no-data-9e49f7ccb80d) | B | 0.50 | PARTIALLY TRUE |
| 6 | Grafana USE+RED 방법론 권장 | 인프라=USE, 서비스=RED | [Grafana Dashboard Best Practices](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/best-practices/) | S+ | 1.00 | VERIFIED |
| 7 | collapsed row = lazy loading | 펼치기 전 쿼리 0건 | [Lazy Loading Grafana Dashboards](https://grafana.com/blog/2019/07/08/a-closer-look-at-lazy-loading-grafana-dashboards/) | S | 0.45 | VERIFIED [OUTDATED] |
| 8 | template variable 현 규모(6 job)에서 불필요 | 오히려 쿼리 오버헤드 증가 | [Grafana Template Variables](https://grafana.com/docs/grafana/latest/datasources/prometheus/template-variables/) | S+ | 1.00 | VERIFIED |
| 9 | postgres-exporter depends_on 부재 | cross-compose 구조적 한계 | [postgres_exporter Issue #1084](https://github.com/prometheus-community/postgres_exporter/issues/1084) | A | 0.70 | VERIFIED |
| 10 | `up` 메트릭은 모든 target에 자동 생성 | job 필터 없으면 충돌 | [Prometheus Jobs & Instances](https://prometheus.io/docs/concepts/jobs_instances/) | S+ | 1.00 | VERIFIED |

---

## 초기 우려 vs 토론 결론 대조

| # | 안건 | 초기 우려 | 토론 결론 | 해소 여부 |
|---|---|---|---|---|
| 1 | 전체 | grafana에서 하나의 대시보드안에 모든 exporter를 넣고 싶음 | 현재 ever-overview.json에 이미 6개 exporter 전부 포함. 중복 제거 + KPI strip 추가로 단일 대시보드 최적화 확정 | YES |

---

<details>
<summary><strong>안건별 상세 토론 내용 (클릭하여 펼치기)</strong></summary>

### 안건 1: Exporter 연결 설정 정합성 검증 [tech]

**토론 목표**: 6개 scrape job의 네트워크/포트/인증 설정이 Docker Compose와 일치하는지 검증
**결론**: 6개 target 모두 정합 확인. 서비스명/container_name 혼용은 기능적 문제 없으므로 현상 유지.
**합의 여부**: AGREED (R2에서 조기 합의)

#### R1 독립 입장
- 우준: SUPPORT — 검증 필요, 네이밍 불일치+depends_on 미설정은 기본적 실수
- 연수: SUPPORT — S+ 등급 출처로 정합 확인, 네이밍 정비 권장
- 연자: SUPPORT — FEASIBLE, healthcheck+restart로 보상
- 연자B: SUPPORT — docker_sd_configs 대안 제안 (R2에서 철회)

#### R2-R3 핵심 논쟁
- docker_sd_configs 보안 트레이드오프 (Docker 소켓 마운트 = 공격 표면) → **철회, static_configs 유지**
- 서비스명 통일 제안 → TSDB 시계열 분리 리스크로 **보류**

#### R4 실패 시나리오
- 서비스명 통일 시 instance 라벨 변경 → 15일간 범례 분리 → 통일 보류 확정

### 안건 2: Exporter-대시보드 패널 매핑 분석 [tech]

**토론 목표**: 각 exporter 메트릭의 대시보드 실사용 여부 확인
**결론**: 6개 exporter 모두 사용 중. prometheus만 직접 패널 부재 → KPI strip에 health 패널 추가.
**합의 여부**: AGREED (R2에서 조기 합의)

#### 매핑 결과

| Exporter | 사용 패널 수 | 메트릭 접두사 | 비고 |
|---|---|---|---|
| fastapi | 7 | http_* | Backend API row |
| node-exporter | 4+4(중복) | node_* | Host System + Host(중복) |
| process-exporter | 3+4(중복) | namedprocess_* | Processes + Process(중복) |
| postgres-exporter | 4+4(중복) | pg_* | PostgreSQL + Database(중복) |
| redis-exporter | 5+4(중복) | redis_* | Redis + Cache(중복) |
| prometheus | 0 | prometheus_* | self-monitoring 전용, 대시보드 미사용 |

#### R2-R3 핵심 논쟁
- job 필터 누락의 현실적 충돌 위험: 현재 메트릭 네임스페이스가 겹치지 않아 당장은 안전하나, `up` 메트릭은 모든 target에 자동 생성되므로 잠재적 오류 원인
- NaN 방어: `or vector(0)` vs `> 0` 분모 가드 → **`> 0` 가드 채택** (0과 "데이터 없음" 구분)

### 안건 3: 대시보드 중복 섹션 및 구조 최적화 [tech]

**토론 목표**: 하나의 Grafana 대시보드에 모든 exporter를 효과적으로 통합
**결론**: 4쌍 중복 row 삭제 + 유니크 패널 병합 + KPI strip 추가. 36패널 -> 약 20패널.
**합의 여부**: AGREED (R5 CONDITIONAL_AGREE)

#### R1 독립 입장 — 안건 3만 의견 분열
- 우준: **OPPOSE** — 정보 손실 리스크, 운영자 익숙한 뷰 상실, 안건 1,2 먼저
- 연수/연자/연자B: SUPPORT

#### R2-R3 핵심 논쟁
- 유니크 패널 보존: "Process" row의 Open FDs, "Database" row의 pg_stat_activity_count → **상위 collapsed row로 이동**
- template variable `$job` 도입: 6개 job에 과잉 → **미도입, 하드코딩 유지**
- 단계적 접근 vs 일괄 재설계: **2단계 접근 합의** (1단계: NaN 방어, 2단계: 통합 재구성)

#### R4 실패 시나리오
1. JSON 수정 중 gridPos 좌표 어긋남 → git 백업 + atomic write(mv)
2. rate() `> 0` 가드에서 카운터 리셋 시 음수 → rate()가 내부 처리, 극히 드묾
3. Grafana 30초 interval이 중간 상태 읽음 → atomic write 또는 stop/start
4. dashboard uid 변경 시 중복 생성 → uid `ever-backend-overview` 유지 필수

#### R5 합의
우준 [CONDITIONAL_AGREE] 조건 4개:
1. 유니크 패널(Open FDs, pg_stat_activity_count) 반드시 상위 row로 이동
2. 서비스명 통일 이번에 하지 않음
3. JSON 수정은 atomic write + uid 유지 + git 백업
4. NaN 방어는 `> 0` 분모 가드 방식

</details>

---

<details>
<summary><strong>사전 조사 결과 (Phase 1 검색 로그)</strong></summary>

### 리서처(연수) 검색 로그

| # | 쿼리 | 결과 요약 | URL |
|---|---|---|---|
| 1 | Docker Compose networking DNS resolution | service_name+container_name 양쪽 DNS 해석 가능 | https://docs.docker.com/compose/how-tos/networking/ |
| 2 | Prometheus exporters default port allocations | 공식 포트 목록 확인 | https://prometheus.io/docs/instrumenting/exporters/ |
| 3 | prometheus-fastapi-instrumentator custom endpoint | /metrics 기본, 커스텀 가능 | https://github.com/trallnag/prometheus-fastapi-instrumentator |
| 4 | Grafana dashboard best practices USE RED method | USE(인프라)+RED(서비스) 권장 | https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/best-practices/ |
| 5 | Grafana template variables label_values | $job 변수로 동적 필터링 가능 | https://grafana.com/docs/grafana/latest/datasources/prometheus/template-variables/ |
| 6 | Grafana panel limit performance | 20-25개 이상 시 성능 저하 | https://github.com/grafana/grafana/issues/15285 |
| 7 | Grafana lazy loading collapsed row | collapsed 패널은 쿼리 지연 | https://grafana.com/blog/2019/07/08/a-closer-look-at-lazy-loading-grafana-dashboards/ |

### 검증자(창호) 독립 검색 로그

| # | 쿼리 | 결과 요약 | URL |
|---|---|---|---|
| 1 | container_name vs service_name DNS failure (F) | 양쪽 해석 가능 확인 | https://docs.docker.com/compose/how-tos/networking/ |
| 2 | postgres-exporter connection refused docker (F) | depends_on 부재 시 연결 실패 가능 | https://github.com/prometheus-community/postgres_exporter/issues/1084 |
| 3 | job label mismatch grafana no data (F) | job 필터 누락 시 데이터 오염 | https://oneuptime.com/blog/post/2025-12-17-fix-prometheus-job-label-breaking-grafana/view |
| 4 | rate division by zero NaN grafana (F) | rate()/rate() = NaN 방어 필요 | https://nklya.medium.com/promql-how-to-return-0-instead-of-no-data-9e49f7ccb80d |
| 5 | grafana collapsed row queries still fire (F) | v10.x에서 collapsed=쿼리 안 함 기본 동작 | https://community.grafana.com/t/disable-grafana-loading-collapsed-panels/28355 |
| 6 | single pane of glass monitoring drawbacks (F) | 6 exporter 규모에서는 단일 대시보드 적절 | https://observability-360.com/article/ViewArticle?id=beyond-the-single-pane-of-glass |

### 교차 검증 결과

| 팩트 | 리서처 수치 | 검증자 수치 | 판정 |
|---|---|---|---|
| Docker DNS 양쪽 해석 | 가능 | 가능 | VERIFIED |
| 포트 기본값 일치 | 6/6 일치 | 6/6 일치 | VERIFIED |
| 중복 패널 수 | 16개 | 16개 | VERIFIED |
| job 필터 누락 패널 | ~16개 | ~16개 | VERIFIED |
| NaN 위험 패널 | 미조사 | 5개 | PARTIALLY TRUE |

</details>

---

## 액션 아이템 (Action Items)

| # | 항목 | 대상 파일 | 우선순위 | 핵심 변경 내용 |
|---|---|---|---|---|
| 1 | NaN 방어 패치 (5패널) | `ever/monitoring/grafana/dashboards/ever-overview.json` | P0 | rate() 분모에 `> 0` 가드 추가 (Error Rate, Top 10 Slowest, PG Cache Hit, Redis Hit Rate x2) |
| 2 | 중복 row 삭제 + 유니크 패널 병합 | `ever/monitoring/grafana/dashboards/ever-overview.json` | P1 | Host/Database/Cache/Process 4개 row 삭제, Open FDs -> Processes row로, pg_stat_activity_count -> PostgreSQL row로 이동 |
| 3 | KPI strip 추가 | `ever/monitoring/grafana/dashboards/ever-overview.json` | P1 | 상단 stat 패널 행: API req/s, 5xx rate, p95 latency, CPU%, Mem%, Prometheus UP, Exporter Health |
| 4 | Prometheus self-monitoring health 패널 | `ever/monitoring/grafana/dashboards/ever-overview.json` | P1 | KPI strip에 up{job="prometheus"} + count(up==1)/count(up) 패널 추가 |
| 5 | PromQL job 필터 lint 스크립트 (CI) | 신규 스크립트 | P2 | ever-overview.json의 모든 PromQL에 job 필터 존재 여부 자동 검증 |
| 6 | Alerting rules 설정 검토 | `ever/monitoring/prometheus/` | P2 | rule_files 섹션 추가 검토 (현재 미설정) — 이 회의 범위 밖, 별도 논의 필요 |

### 조건부 합의 이행 조건 (Conditional Consensus Requirements)

비판가(우준)의 [CONDITIONAL_AGREE]에서 도출된 이행 조건:

```
1. 중복 row 삭제 시 유니크 패널(Open FDs, pg_stat_activity_count) 반드시 상위 row로 이동할 것
2. 서비스명 통일은 이번에 하지 않을 것 (TSDB 시계열 분리 리스크)
3. JSON 수정은 atomic write(mv) + uid 유지 + git 백업 후 수행할 것
4. NaN 방어는 `or vector(0)`가 아닌 `> 0` 분모 가드 방식을 사용할 것
```

우선순위 기준:
- **P0**: 즉시 (NaN 방어 — 대시보드 신뢰성 직결)
- **P1**: 이번 스프린트 내 (중복 제거 + KPI strip)
- **P2**: 다음 스프린트 또는 백로그 (CI lint, alerting rules)

---

## 성과 평가 (Performance Scorecard)

| 역할 | 문제발견/출처등급 | 깊이/검증통과 | 대안품질/반증 | 상호작용/URL | 가중 평균 | 등급 |
|---|---|---|---|---|---|---|
| 우준 (비판가) | 5.0 | 4.0 | 5.0 | 4.0 | **4.60** | **S** |
| 연수 (리서처) | 4.0 | 4.0 | 4.0 | 5.0 | **4.20** | **A** |
| 연자 (엔지니어1) | 4.0 | 4.0 | 4.0 | 4.0 | **4.00** | **A** |
| 연자B (엔지니어2) | 4.0 | 3.0 | 3.0 | 4.0 | **3.50** | **A** |

### 개선 권고
- 연자B: docker_sd_configs, template variable 등 R2에서 철회된 제안이 2건. 초기 제안 시 보안/규모 적합성 사전 검토 강화 필요.

---

<details>
<summary><strong>회의 통계 (Meeting Statistics)</strong></summary>

| 항목 | 수치 |
|---|---|
| 총 안건 수 | 3건 |
| 합의 도달 안건 | 3건 |
| 미합의 안건 | 0건 |
| 총 라운드 수 | 5회 |
| 총 WebSearch 횟수 | 약 26회 |
| 인용 출처 수 | 18건 |
| VERIFIED 판정 | 9건 |
| PARTIALLY TRUE 판정 | 1건 |
| FALSE 판정 (폐기) | 0건 |
| UNVERIFIABLE 판정 | 0건 |
| CONFLICT (수치 불일치) | 0건 |
| NO_SOURCE (검색 실패) | 0건 |
| 평균 출처 등급 | S |
| OUTDATED 출처 비율 | 15% |

</details>

---

> 이 회의록은 `/meeting` 스킬에 의해 자동 생성되었습니다.
> 생성 시각: 2026-03-28 | 저장 경로: docs/meetings/meeting_20260328_prometheus_exporter_audit.md
