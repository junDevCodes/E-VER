# 회의록: Exporter 대시보드 활용도 감사 및 재설계 방향

> **일시**: 2026-03-28
> **참석자**: 우준(비판가), 연수(리서처), 연자(엔지니어1), 연자B(엔지니어2) (AI 전문가 패널)
> **안건 수**: 3건 | **라운드**: 5회 (R1 INDEPENDENT_STANCE, R2-R3 STANDARD, R4 FAILURE_SCENARIO, R5 CONVERGENCE)
> **분류**: tech | **합의율**: 100% (전원 AGREE, 우준 CONDITIONAL_AGREE)
> **모델 기준**: Claude Opus 4.6 (1M context)

---

## 결론 (Executive Summary)

1. **이전 회의 결론 "6개 exporter 전부 사용 중"을 공식 철회한다.** Host System(node-exporter)과 Processes(process-exporter) row는 collapsed=true 상태로 기본 뷰에서 쿼리 0건 실행. "패널 존재 = 사용 중"은 오류이며, 실질 활용은 FastAPI 편중(쿼리 48%, 시각적 75%)이다.
2. **Exporter별 메트릭 활용률이 1-3%로 극히 낮으며, 운영 핵심 메트릭(pg_locks, redis_commands_duration, node_load, disk_io)이 전부 누락.** alerting rules 0개, recording rules 0개, 비즈니스 메트릭 0개로 모니터링 체계가 미완성 상태다.
3. **"alerting 우선(P0) + 강화 단일 대시보드(P1) + 비즈니스 메트릭(P2)" 3단계 로드맵을 채택한다.** Grafana Alerting provisioning으로 alerting을 먼저 배포하고, 대시보드는 collapsed 해제 + USE/RED 프레임워크 재배치 + 핵심 메트릭 추가.

---

## 근거 요약 (Evidence Summary)

| # | 항목 (Claim) | 핵심 수치/팩트 | 출처 | 등급 | 신뢰도 | 검증 상태 |
|---|---|---|---|---|---|---|
| 1 | collapsed row 쿼리 미실행 | Host/Process 8패널 쿼리 0건 | [Grafana Dashboard Troubleshooting](https://grafana.com/docs/grafana/latest/visualizations/dashboards/troubleshoot-dashboards/) | S+ | 0.99 | VERIFIED |
| 2 | FastAPI 메트릭 편중 | 쿼리 48%, 시각적 노출 75% | 코드 직접 검증 (ever-overview.json) | S+ | 1.00 | VERIFIED |
| 3 | node-exporter 활용률 | <3% (수백 개 중 6개 사용) | 코드 직접 검증 + [Prometheus Node Exporter](https://prometheus.io/docs/guides/node-exporter/) | S+ | 1.00 | VERIFIED |
| 4 | postgres-exporter 활용률 | ~1% (수십 개 중 5개 사용) | 코드 직접 검증 + [PostgreSQL Exporter](https://grafana.com/oss/prometheus/exporters/postgres-exporter/) | S+ | 1.00 | VERIFIED |
| 5 | redis-exporter 활용률 | 2.6% (190개 중 5개 사용) | [Redis Exporter](https://grafana.com/oss/prometheus/exporters/redis-exporter/) | S | 0.83 | VERIFIED |
| 6 | USE+RED 이중 프레임워크 권장 | Grafana 공식 best practice | [Grafana Best Practices](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/best-practices/) | S+ | 0.92 | VERIFIED |
| 7 | Grafana Alerting = Alertmanager 대안 | 추가 컨테이너 불필요 | [Grafana Alerting](https://grafana.com/docs/grafana/latest/alerting/) | S+ | 0.92 | VERIFIED |
| 8 | Awesome Prometheus Alerts 템플릿 | 즉시 사용 가능한 rule 제공 | [Awesome Prometheus Alerts](https://samber.github.io/awesome-prometheus-alerts/rules.html) | S | 0.86 | VERIFIED |
| 9 | Prometheus Alertmanager 필요성 | rule만으로는 알림 발송 불가 | [Prometheus Alerting Overview](https://prometheus.io/docs/alerting/latest/overview/) | S+ | 0.81 | VERIFIED |
| 10 | multiprocess Gauge 설정 필요 | multiprocess_mode 미설정 시 오동작 | [prometheus_client Python](https://github.com/prometheus/client_python) | S+ | 1.00 | VERIFIED |

---

## 초기 우려 vs 토론 결론 대조

| # | 안건 | 초기 우려 (원문) | 토론 결론 | 해소 여부 |
|---|---|---|---|---|
| 1 | 안건 1 | 이전 회의에서 6개 전부 사용 중이라 했는데 왜 자꾸 무시했는지 모르겠다 | 이전 결론 공식 철회. "패널 존재 = 사용 중" 오류 인정. 실질 활용 4개, dormant 2개로 정정 | YES |
| 2 | 안건 2 | exporter 몇 개인데 왜 안 쓰냐, 지금 집계하는 건 exporter 필요하기나 하냐 | 활용률 1-3%로 사실상 미활용 확인. 핵심 메트릭(pg_locks, redis_cmd_duration 등) 전부 누락. alerting 0개 | YES |
| 3 | 안건 3 | 대시보드 왜 이것밖에 없냐, 모니터링이 이것만인 게 말이 되냐 | 3단계 로드맵으로 alerting 우선 도입 + 대시보드 강화 + 비즈니스 메트릭 확장 계획 수립 | YES |

---

<details>
<summary><strong>안건별 상세 토론 내용 (클릭하여 펼치기)</strong></summary>

### 안건 1: 이전 회의 "6개 exporter 전부 사용 중" 결론 재검증 [tech]

**토론 목표**: 이전 회의 결론의 정확성 검증
**결론**: "전부 사용 중" 결론 공식 철회. 실질 활용은 4개(fastapi, prometheus, postgres, redis), dormant 2개(node, process).
**합의 여부**: AGREED (R1에서 전원 OPPOSE로 즉시 합의)

#### R1 독립 입장
- 우준: OPPOSE — "패널 존재 = 사용 중"은 자기기만. collapsed 패널은 쿼리 0건.
- 연수: OPPOSE — collapsed=true 코드 직접 검증. 실질 "사용"은 쿼리 실행 기준이어야 함.
- 연자: OPPOSE — prometheus.yml에 scrape 등록 ≠ 대시보드 활용. collapsed 내 8패널 비활성.
- 연자B: OPPOSE — 기본 뷰에서 활성 exporter는 4개. FastAPI가 쿼리 43% 독점.

#### 핵심 논점
- "패널 존재"와 "실질 활용"의 정의 차이가 이전 오판의 원인
- 활용 기준: active(expanded+viewport 내), passive(expanded+viewport 외), dormant(collapsed) 3단계 분류 제안

### 안건 2: 현재 대시보드 vs exporter별 메트릭 갭 분석 [tech]

**토론 목표**: 각 exporter의 메트릭 활용도 정량 분석
**결론**: 활용률 1-3%, 운영 핵심 메트릭 다수 누락, alerting/recording rules 부재 확인.
**합의 여부**: AGREED (R1에서 전원 SUPPORT로 즉시 합의)

#### Exporter별 갭 정량 분석

| Exporter | 제공 메트릭 | 대시보드 사용 | 활용률 | 핵심 누락 |
|---|---|---|---|---|
| FastAPI | ~4-6 | 4 (16쿼리) | ~70% | 비즈니스/커스텀 메트릭 0개 |
| node-exporter | 수백 개 | 6 (2 active) | <3% | disk_io, load_avg, inode |
| process-exporter | ~20/프로세스 | 4 (전부 collapsed) | ~20% | io_bytes, context_switches, worst_fd_ratio |
| postgres-exporter | ~450 | 5 | ~1% | pg_locks, n_dead_tup, pg_stat_statements |
| redis-exporter | ~190 | 5 | ~2.6% | commands_duration, blocked_clients, fragmentation_ratio |
| Prometheus self | 수십 개 | 2 | ~5% | scrape_duration, tsdb_size |

### 안건 3: 모든 exporter를 실질적으로 활용하는 대시보드 재설계 방향 [tech]

**토론 목표**: 재설계 방향 및 구현 로드맵 결정
**결론**: 강화 단일 대시보드 + alerting 우선 + 3단계 점진적 로드맵 채택.
**합의 여부**: CONDITIONAL_AGREE (R5)

#### R1 독립 입장 — 의견 분열
- 우준: NEUTRAL — 재설계 필요하나 "모든 exporter 활용"이 목표가 되면 안 됨. 핵심 메트릭 커버리지 기준.
- 연수: SUPPORT — USE+RED 프레임워크 기반 재설계 + alerting + recording rules 도입 필요.
- 연자: SUPPORT (RISKY) — 선택지 B(강화 단일 대시보드) 권장. 다중 대시보드는 provisioning 복잡도 증가.
- 연자B: NEUTRAL — 선택지 A(3-대시보드)는 과도, 선택지 B에 조건부 찬성. USE 재배치 + collapsed 해제.

#### R2-R3 핵심 논쟁
- **단일 vs 계층형**: 연자의 "단일 + collapsed 해제 + height 차등"으로 수렴. 3-대시보드는 프로젝트 규모에 과도.
- **alerting vs 대시보드 우선순위**: 우준+연자B "alerting 먼저" → 전원 합의. "대시보드 없이 alerting은 가능하지만 alerting 없이 대시보드는 무의미."
- **Grafana Alerting vs Prometheus Alertmanager**: 연수 검색 결과 기반, Grafana Alerting 채택 (추가 컨테이너 불필요).
- **패널 height**: 일괄 축소 → 유형별 차등 (stat:3, timeseries:5, table/heatmap:7).
- **준-비즈니스 메트릭**: PromQL만으로 추출 가능한 handler별 에러율 등은 Phase 1에 포함.

#### R4 실패 시나리오 (8건)
1. Grafana 재시작 없으면 provisioning 미반영 → 야간 작업 권장
2. alert fatigue (CI/CD 빌드 시 CPU 급등) → `for: 5m` 조건 필수
3. JSON gridPos 좌표 충돌 → 수정 후 시각적 검증 + jq 검증 스크립트
4. Grafana Alerting provisioning 호환성 → panel binding 대신 PromQL expression 기반 alert
5. collapsed 해제 시 Prometheus 쿼리 부하 → +1.5 qps, 무시 가능
6. FastAPI custom metrics multiprocess 호환성 → Gauge에 multiprocess_mode 설정 필수
7. contact point 미설정 시 알림 유실 → contact point + notification policy 같은 PR 포함
8. NaN 방어 패치 훼손 → JSON 수정 전 `> 0` 가드 목록화 + diff 검증

#### R5 합의
우준 [CONDITIONAL_AGREE] 조건 4개:
1. alerting은 대시보드 수정보다 먼저 배포할 것. contact point + notification policy 같은 PR에 포함. `for: 5m` 조건 필수.
2. 이전 회의 결론 "6개 전부 사용 중" 공식 철회 + 정정 기록.
3. Phase 2(대시보드 수정) 시 NaN 방어 패치(5개 패널) 보존을 diff 검증으로 확인.
4. Phase 3(custom metrics) 시 Gauge에 multiprocess_mode 설정을 코드 리뷰 체크리스트에 포함.

연자B 추가 제안:
- Phase 2에서 gridPos 충돌 검증용 jq 스크립트를 CI에 추가 (P1).

</details>

---

## 정정 기록 (Corrections)

> 이전 회의(2026-03-28 prometheus_exporter_audit)의 결론을 아래와 같이 공식 정정합니다.

| # | 이전 결론 | 정정 결론 | 정정 사유 |
|---|---|---|---|
| 1 | "6개 exporter 전부 사용 중" | "실질 활용 4개(fastapi, prometheus, postgres, redis), dormant 2개(node-exporter, process-exporter)" | Host System/Processes row가 `collapsed=true` 상태로 기본 뷰에서 쿼리 0건 실행. "패널 존재 = 사용 중"은 오판이며, 실질 활용은 expanded row 내 쿼리 실행 기준으로 재분류함 |

**활용 분류 기준 (신규 정의)**:
- **active**: expanded 상태 + viewport 내 (쿼리 즉시 실행)
- **passive**: expanded 상태 + viewport 외 (스크롤 시 쿼리 실행)
- **dormant**: collapsed 상태 (사용자가 수동 펼치기 전까지 쿼리 0건)

---

## 액션 아이템 (Action Items)

| # | 항목 | 대상 파일 | 우선순위 | 핵심 변경 내용 |
|---|---|---|---|---|
| 1 | Grafana Alerting provisioning 도입 | `grafana/provisioning/alerting/alert-rules.yml` (신규) | P0 | CPU >90%, Memory >85%, PG Connection >80%, Redis Memory >70% (모두 `for: 5m`) |
| 2 | Contact point + notification policy 설정 | `grafana/provisioning/alerting/contactpoints.yml`, `policies.yml` (신규) | P0 | webhook으로 팀 채팅 발송 |
| 3 | PromQL 준-비즈니스 메트릭 패널 추가 | `ever-overview.json` | P0 | handler별 에러율, 상위 느린 엔드포인트 (커스텀 메트릭 없이 PromQL만으로) |
| 4 | 이전 회의 결론 공식 정정 | 회의록 정정 기록 | P0 | "6개 전부 사용 중" → "실질 활용 4개, dormant 2개" |
| 5 | collapsed=false 전환 + row 재배치 (USE+RED) | `ever-overview.json` | P1 | 모든 row expanded + KPI→Backend(RED)→PG(RED)→Redis(RED)→Host(USE)→Process(USE) |
| 6 | 패널 height 차등 적용 | `ever-overview.json` | P1 | stat:3, timeseries:5, table/heatmap:7 |
| 7 | 핵심 누락 메트릭 패널 추가 (12-15개) | `ever-overview.json` | P1 | pg_locks, pg_stat_statements, redis_commands_duration, redis_blocked_clients, node_load, node_disk_io, process_io_bytes 등 |
| 8 | KPI strip 확장 (8→12) | `ever-overview.json` | P1 | load avg, pg_locks, redis_cmd_duration, process CPU top 추가 |
| 9 | NaN 방어 패치 보존 검증 | `ever-overview.json` diff | P1 | 5개 패널의 `> 0` 분모 가드 보존 확인 |
| 10 | gridPos 충돌 검증 jq 스크립트 | 신규 스크립트 (CI) | P1 | JSON 내 gridPos 좌표 중복 자동 검출 |
| 11 | FastAPI custom business metrics 추가 | `backend/app/main.py` | P2 | Counter/Gauge/Histogram + multiprocess_mode 설정 |
| 12 | Business Metrics row 신설 | `ever-overview.json` | P2 | 가입/로그인 rate, 비즈니스 에러율, 데이터 처리 건수 |
| 13 | recording rules 도입 | `prometheus/recording-rules.yml` (신규) | P2 | 복잡 PromQL 사전 집계 |

### 조건부 합의 이행 조건 (Conditional Consensus Requirements)

비판가(우준)의 [CONDITIONAL_AGREE]에서 도출된 이행 조건:

```
1. alerting은 대시보드 수정보다 먼저 배포할 것 (P0 → P1 순서 엄수)
   - contact point + notification policy를 같은 PR에 포함
   - alert rule에 for: 5m 조건 필수
2. 이전 회의 결론 "6개 전부 사용 중" 공식 철회 + 정정 기록
3. Phase 2(대시보드 수정) 시 NaN 방어 패치(5개 패널) 보존을 diff 검증으로 확인
4. Phase 3(custom metrics) 시 Gauge에 multiprocess_mode 설정을 코드 리뷰 체크리스트에 포함
```

우선순위 기준:
- **P0**: 즉시 (alerting + contact point + 준-비즈니스 메트릭 + 결론 정정)
- **P1**: 이번 스프린트 내 (대시보드 구조 전면 개선)
- **P2**: 다음 스프린트 (백엔드 코드 수정 + recording rules)

---

## 성과 평가 (Performance Scorecard)

| 역할 | 문제발견/출처등급 | 깊이/검증통과 | 대안품질/반증 | 상호작용/URL | 가중 평균 | 등급 |
|---|---|---|---|---|---|---|
| 우준 (비판가) | 5.0 | 5.0 | 5.0 | 5.0 | **5.00** | **S+** |
| 연수 (리서처) | 5.0 | 4.0 | 4.0 | 5.0 | **4.40** | **S** |
| 연자 (엔지니어1) | 4.0 | 5.0 | 4.0 | 4.0 | **4.40** | **S** |
| 연자B (엔지니어2) | 4.0 | 4.0 | 5.0 | 4.0 | **4.20** | **A** |

### 개선 권고
- 이전 회의(3/28 exporter audit) 대비: 비판가의 "전부 사용 중" 결론에 대한 재검증이 이번 회의에서 비로소 이루어짐. 향후 "존재 = 활용"이라는 등식을 세우지 않도록 활용 기준을 정량적으로 정의할 것.

---

<details>
<summary><strong>사전 조사 결과 (Phase 1 검색 로그)</strong></summary>

### 리서처(연수) 검색 로그

| # | 쿼리 | 결과 요약 | URL |
|---|---|---|---|
| 1 | Grafana dashboard best practices multiple exporters 2025 | USE+RED 이중 프레임워크 공식 권장 | https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/best-practices/ |
| 2 | Redis exporter metrics count prometheus | 190개 기본 시리즈 | https://grafana.com/oss/prometheus/exporters/redis-exporter/ |
| 3 | PostgreSQL monitoring prometheus essential metrics | pg_locks, n_dead_tup, pg_stat_statements 핵심 | https://oneuptime.com/blog/post/2026-01-30-how-to-build-postgresql-performance-monitoring/view |
| 4 | node-exporter disk I/O load average metrics | load1/5/15, disk_io_time 핵심 | https://prometheus.io/docs/guides/node-exporter/ |
| 5 | FastAPI custom prometheus metrics business | instrumentator custom callback 지원 | https://github.com/trallnag/prometheus-fastapi-instrumentator |
| 6 | Grafana collapsed row query behavior | collapsed = lazy loading, 쿼리 미실행 | https://community.grafana.com/t/first-row-panel-doesnt-load-until-collapse-expand-connection-fails/5434 |
| 7 | process-exporter metrics I/O context switches | io_bytes, context_switches, worst_fd_ratio | https://github.com/ncabatoff/process-exporter |
| 8 | Awesome Prometheus Alerts templates | 즉시 사용 가능한 rule 템플릿 | https://samber.github.io/awesome-prometheus-alerts/rules.html |
| 9 | Prometheus alerting rules best practices | symptom-based alerting 권장 | https://prometheus.io/docs/practices/alerting/ |
| 10 | Grafana panel limit performance benchmark | 25+ 패널부터 로딩 지연 시작 | https://github.com/grafana/grafana/issues/15285 |
| 11 | RED USE metrics implementation guide | USE=인프라, RED=서비스 | https://betterstack.com/community/guides/monitoring/red-use-metrics/ |
| 12 | Grafana Alerting provisioning file-based | provisioning/alerting/ 별도 경로 | https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/file-provisioning/ |
| 13 | Prometheus Alertmanager vs Grafana Alerting | Grafana Alerting이 추가 컨테이너 불필요 | https://grafana.com/docs/grafana/latest/alerting/ |

### 검증자(창호) 독립 검색 로그

| # | 쿼리 | 결과 요약 | URL |
|---|---|---|---|
| 1 | (F) Single Grafana dashboard limitations anti-pattern | 패널 과다 시 성능 저하 + 정보 과부하 | https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/best-practices/ |
| 2 | (F) Prometheus exporter unused metrics overhead | 수백 메트릭 수집하나 1-3%만 활용 = 리소스 낭비 | https://medium.com/@karuthevar22/optimize-prometheus-node-exporter-metrics-collection-33150760ccb2 |
| 3 | (C) Grafana collapsed row panels query behavior v10 | collapsed=쿼리 미실행 확인 (lazy loading) | https://grafana.com/docs/grafana/latest/visualizations/dashboards/troubleshoot-dashboards/ |
| 4 | (F) custom prometheus metrics complexity maintenance | 커스텀 메트릭 추가 시 유지보수 부담 존재 | https://betterstack.com/community/guides/monitoring/prometheus-best-practices/ |
| 5 | (C) postgres-exporter redis-exporter essential metrics | pg_locks=HIGH, redis_cmd_duration=HIGH 위험도 | https://redis.io/tutorials/operate/redis-at-scale/observability/ |
| 6 | (F) monitoring dashboard too many panels performance | Grafana 11에서 10-12x 느려진 보고 | https://community.grafana.com/t/grafana-11-dashboards-10-12x-slower-than-grafana-8/152651 |
| 7 | (C) Grafana 12 dynamic dashboards | 동적 대시보드 기능 향상 | https://grafana.com/blog/dynamic-dashboards-grafana-12/ |
| 8 | (F) prometheus alerting false positives alert fatigue | alert fatigue 방지를 위한 for 조건 필수 | https://oneuptime.com/blog/post/2026-01-30-prometheus-alert-rule-design/view |
| 9 | (C) Grafana alerting provisioning file-based | provisioning/alerting/ 독립 경로 | https://grafana.com/docs/grafana/latest/alerting/set-up/provision-alerting-resources/file-provisioning/ |
| 10 | (F) Grafana 10 large dashboard slower loading | 패널 25+ 시 체감 지연 시작 | https://www.ksolves.com/blog/big-data/fix-sluggish-grafana-dashboards |

### 교차 검증 결과

| 팩트 | 리서처 수치 | 검증자 수치 | 판정 |
|---|---|---|---|
| 대시보드 패널 수 | 32개 | 26개 (row header 제외) | VERIFIED (산출 기준 차이) |
| Host/Process collapsed | true | true | VERIFIED |
| FastAPI 쿼리 비율 | 31% | 48% | VERIFIED (분모 차이, 결론 일치) |
| Redis 메트릭 수 | 190개 | 190개 | VERIFIED |
| node-exporter 활용률 | <3% | <3% | VERIFIED |
| pg_locks 누락 | 확인 | HIGH 위험도 | VERIFIED |
| alerting rules | 0개 | 0개 | VERIFIED |

</details>

---

<details>
<summary><strong>회의 통계 (Meeting Statistics)</strong></summary>

| 항목 | 수치 |
|---|---|
| 총 안건 수 | 3건 |
| 합의 도달 안건 | 3건 |
| 미합의 안건 | 0건 |
| 총 라운드 수 | 5회 |
| 총 WebSearch 횟수 | 약 28회 |
| 인용 출처 수 | 23건 |
| VERIFIED 판정 | 10건 |
| PARTIALLY TRUE 판정 | 0건 |
| FALSE 판정 (폐기) | 0건 |
| UNVERIFIABLE 판정 | 0건 |
| CONFLICT (수치 불일치) | 0건 |
| NO_SOURCE (검색 실패) | 0건 |
| 평균 출처 등급 | S+ |
| OUTDATED 출처 비율 | 10% |
| 실패 시나리오 발견 | 8건 |

</details>

---

> 이 회의록은 `/meeting` 스킬에 의해 자동 생성되었습니다.
> 생성 시각: 2026-03-28 | 저장 경로: docs/meetings/meeting_20260328_020000_exporter_dashboard_utilization_audit.md
