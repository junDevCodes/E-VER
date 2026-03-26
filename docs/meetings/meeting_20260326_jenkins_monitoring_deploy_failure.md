# 회의록: Jenkins 배포 실패 -- Docker Monitoring 스택 분리 후 컨테이너 이름 충돌

> **일시**: 2026-03-26
> **참석자**: 우준(비판가), 연수(리서처), 창호(검증자), 연자(엔지니어) (AI 전문가 패널)
> **안건 수**: 3건 | **라운드**: 5회 (R1-R3 STANDARD, R4 FAILURE_SCENARIO, R5 CONVERGENCE)
> **분류**: tech | **합의율**: 100% (4/4 동의, 비판가 조건부)

---

## 결론 (Executive Summary)

1. **배포 실패 원인**: MR !62에서 모니터링 서비스를 `ever-app` -> `ever-mon` 프로젝트로 이관했으나, 기존 `ever-app` 소속 orphan 컨테이너(`ever-prometheus`)가 이름을 점유한 채 남아있어 `ever-mon`에서 동일 `container_name`으로 생성 시 해시 prefix(`98160c6922a7_`) 충돌 발생.
2. **수정 방안**: Jenkinsfile 3곳 수정 -- (1) Deploy App에 `--remove-orphans` 추가 + prometheus restart 삭제, (2) Deploy Monitoring에 `docker rm -f` 방어 + `--remove-orphans` + SIGHUP reload, (3) `disableConcurrentBuilds()` 추가.
3. **안전성 확인**: `--remove-orphans`와 `docker rm -f`는 named volume을 삭제하지 않음 (Docker 공식 문서 VERIFIED). `ever_prometheus_data`, `ever_grafana_data` 볼륨 보존 보장.

---

## 근거 요약 (Evidence Summary)

| #  | 항목 (Claim)                                        | 핵심 수치/팩트                          | 출처                                                                 | 등급 | 신뢰도 | 검증 상태 |
|----|-----------------------------------------------------|-----------------------------------------|----------------------------------------------------------------------|------|--------|-----------|
| 1  | `--remove-orphans`는 named volume 미삭제            | "Networks and volumes defined as external are never removed" | [docker compose up - Docker Docs](https://docs.docker.com/reference/cli/docker/compose/up/) | S+   | 1.00   | VERIFIED  |
| 2  | `--remove-orphans`는 프로젝트 라벨 기준 동작        | `com.docker.compose.project` 라벨 기반  | [How Compose works - Docker Docs](https://docs.docker.com/compose/intro/compose-application-model/) | S+   | 1.00   | VERIFIED  |
| 3  | `docker rm -f`는 named volume 미삭제               | `-v` 미포함 시 volume 보존              | [docker container rm - Docker Docs](https://docs.docker.com/reference/cli/docker/container/rm/) | S+   | 1.00   | VERIFIED  |
| 4  | SIGHUP reload > restart (안전성)                    | config 오류 시 기존 설정 유지, TSDB downtime 없음 | [Prometheus Management API](https://prometheus.io/docs/prometheus/latest/management_api/) | S+   | 1.00   | VERIFIED  |
| 5  | container_name은 Docker daemon 전역 고유            | stopped 컨테이너도 이름 점유            | [moby #23371](https://github.com/moby/moby/issues/23371)            | S+   | 0.70   | VERIFIED  |
| 6  | 해시 prefix = recreate 시 rename 실패              | `{short_id}_{name}` 패턴               | [compose #3415](https://github.com/docker/compose/issues/3415)      | S+   | 0.70   | VERIFIED  |

---

<details>
<summary><strong>안건별 상세 토론 내용 (클릭하여 펼치기)</strong></summary>

### 안건 1: Prometheus 컨테이너 이름 충돌 원인 [tech]

**토론 목표**: `ever-app` / `ever-mon` 프로젝트 간 `ever-prometheus` 이름 충돌 원인 규명
**결론**: MR !62에서 서비스를 이관했으나 기존 orphan 컨테이너 미정리. Docker Compose는 이름 점유된 컨테이너를 rename(`{id}_{name}`) 후 새 컨테이너 생성을 시도하며, 이 과정에서 해시 prefix 잔존.
**합의 여부**: 합의 (R1에서 전원 동의)

#### R1 (STANDARD)
- **우준**: orphan 정리 메커니즘 부재, Deploy App의 prometheus restart 잔존, Deploy Monitoring의 이름 충돌 전제 미비 지적
- **연수**: `--remove-orphans`의 프로젝트 라벨 기반 동작 확인 (공식 문서 S+ 신뢰도 1.00)
- **창호**: `-p` 플래그 사용 시 오인 삭제 위험 낮음 VERIFIED, volume 보존 VERIFIED
- **연자**: 2곳 수정안 제시 (Deploy App + Deploy Monitoring)

### 안건 2: Jenkinsfile 수정 방안 [tech]

**토론 목표**: 안전한 수정 방식 결정 (볼륨/서버 보존 필수)
**결론**: Deploy App에 `--remove-orphans`, Deploy Monitoring에 SIGHUP reload + `docker rm -f` 방어
**합의 여부**: 합의 (R3에서 수렴)

#### R2 (STANDARD)
- **우준**: Deploy App 실패 시 orphan 미정리 위험 (순서 의존성), Prometheus SIGHUP reload 제안
- **연수**: Prometheus 공식 문서에서 SIGHUP/`/-/reload` 권장 확인 (S+ 신뢰도 1.00)
- **창호**: SIGHUP 안전성 VERIFIED, catchError 내부 부분 실패 가능성 VERIFIED
- **연자**: Deploy Monitoring 자기 방어적 orphan 정리, SIGHUP reload, Grafana 경고 메시지 반영

#### R3 (STANDARD)
- **우준**: `--remove-orphans` 미래 안전성 확인 (주석 추가 권장), Prometheus `app_backend` 네트워크 보안 검토 제기 (다음 이터레이션)
- **연수**: Prometheus `app_backend` 참여는 표준 패턴 (S+ 확인)
- **창호**: `--remove-orphans` compose 파일 정의 서비스는 미삭제 VERIFIED, 네트워크 보안 VERIFIED
- **연자**: 최종 통합 수정안 정리 (3개 스테이지 변경)

### 안건 3: Compose 프로젝트 분리 구조의 충돌 방지 [tech]

**토론 목표**: `ever-app` / `ever-mon` / `ever-cicd` 안전한 공존
**결론**: `--remove-orphans` + `disableConcurrentBuilds()` + 명시적 좀비 정리로 해결
**합의 여부**: 합의 (R5에서 전원 동의)

#### R4 (FAILURE_SCENARIO)
- **우준**: 3가지 실패 시나리오 -- (1) 라벨 없는 수동 좀비, (2) 동시 빌드 race condition, (3) SIGHUP 침묵 실패
- **연수**: 동시 빌드 race condition 근거 확인 (moby #37698), 수동 docker run 워크플로우 미관찰
- **창호**: `disableConcurrentBuilds()` 미설정 VERIFIED, `docker rm -f` volume 안전성 VERIFIED
- **연자**: 3가지 완화 -- `disableConcurrentBuilds()`, `docker rm -f` 방어, SIGHUP 침묵 실패는 향후 alert 대응

#### R5 (CONVERGENCE)
- **우준**: [CONDITIONAL_AGREE: disableConcurrentBuilds 필수 + 첫 배포 후 좀비 확인]
- **연수**: 동의 (핵심 근거 전체 S+ 등급, 신뢰도 0.70~1.00)
- **창호**: 동의 (6건 VERIFIED, 0건 FALSE/CONFLICT)
- **연자**: 동의 (최종 구현 사양 제출: +10/-4줄, 난이도 하)

</details>

---

## 액션 아이템 (Action Items)

| #  | 항목                                                        | 대상 파일          | 우선순위 | 핵심 변경 내용                                       |
|----|-------------------------------------------------------------|--------------------|----------|------------------------------------------------------|
| 1  | `options { disableConcurrentBuilds() }` 추가                | `ever/Jenkinsfile` | P0       | 동시 빌드 race condition 차단                        |
| 2  | Deploy App: `--remove-orphans` 추가 + prometheus restart 삭제 | `ever/Jenkinsfile` | P0       | 이관 후 orphan 자동 정리, 중복 restart 제거          |
| 3  | Deploy Monitoring: `docker rm -f` + `--remove-orphans` + SIGHUP | `ever/Jenkinsfile` | P0       | 좀비 방어 + orphan 정리 + 무중단 config reload       |
| 4  | 첫 배포 후 `docker ps -a \| grep prometheus` 좀비 확인      | 서버 수동 확인     | P0       | 기존 해시 prefix 좀비 컨테이너 정리 확인             |
| 5  | Prometheus `app_backend` 네트워크 참여 보안 검토            | 아키텍처 검토      | P2       | 다음 이터레이션에서 네트워크 격리 수준 재평가         |

### 조건부 합의 이행 조건 (Conditional Consensus Requirements)

```
- [ ] disableConcurrentBuilds() 반드시 포함할 것
- [ ] 첫 배포 후 docker ps -a | grep prometheus로 좀비 정리 확인할 것
-> 위 조건 미이행 시 합의 무효. 재논의 필요.
```

---

## 성과 평가 (Performance Scorecard)

| 역할              | 문제발견/출처등급 | 깊이/검증통과 | 대안품질/반증제시 | 상호작용/체크리스트 | 가중 평균 | 등급 |
|-------------------|:-:|:-:|:-:|:-:|:-:|:-:|
| 우준 (비판가)     | 5 | 4 | 5 | 5 | 4.80 | S |
| 연수 (리서처)     | 5 | 5 | 4 | 4 | 4.60 | S |
| 창호 (검증자)     | 5 | 5 | 4 | 5 | 4.80 | S |
| 연자 (엔지니어)   | 5 | 4 | 5 | 4 | 4.60 | S |

---

<details>
<summary><strong>회의 통계 (Meeting Statistics)</strong></summary>

| 항목                        | 수치            |
|-----------------------------|-----------------|
| 총 안건 수                   | 3건             |
| 합의 도달 안건               | 3건             |
| 미합의 안건                  | 0건             |
| 총 라운드 수                 | 5회             |
| VERIFIED 판정                | 6건             |
| PARTIALLY TRUE 판정          | 0건             |
| FALSE 판정 (폐기)            | 0건             |
| UNVERIFIABLE 판정            | 0건             |
| CONFLICT (수치 불일치)        | 0건             |
| 평균 출처 등급               | S+              |

</details>

---

> 이 회의록은 `/meeting` 스킬에 의해 자동 생성되었습니다.
> 생성 시각: 2026-03-26 | 저장 경로: `docs/meetings/meeting_20260326_jenkins_monitoring_deploy_failure.md`
