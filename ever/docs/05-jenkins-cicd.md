# E-VER v2 — Jenkins CI/CD Pipeline Guide

> **파이프라인 정의**: `Jenkinsfile` (프로젝트 루트)
> **Jenkins 설정**: `jenkins/casc/jenkins.yaml` (JCasC)
> **에이전트 라벨**: `ever`

---

## 1. 파이프라인 결정표 (Decision Rule Table)

파이프라인은 **git diff**로 변경된 디렉토리를 감지하고, 아래 규칙에 따라 스테이지를 실행합니다.

### 1-1. 변경 감지 → 스테이지 매핑

| # | 변경 경로 | 감지 변수 | 트리거 스테이지 | 실행 명령 | 컨테이너 영향 | 다운타임 |
|---|----------|-----------|----------------|-----------|-------------|---------|
| R1 | `frontend/` | FRONTEND_CHANGED | Build Frontend | `docker run node:20-alpine npm ci && npm run build` → 볼륨 주입 | 없음 (볼륨만 갱신) | **0** |
| R2 | `backend/` | BACKEND_CHANGED | Build Backend → Deploy App → Health Check | `docker build` → `docker compose up -d` → wget health | ever-backend 재생성 | **수 초** |
| R3 | `nginx/conf.d/` | NGINX_CONF_CHANGED | Reload Nginx | `nginx -t && nginx -s reload` | 없음 (리로드만) | **0** |
| R4 | `docker-compose*` | COMPOSE_CHANGED | Deploy App → Health Check | `docker compose up -d` | 변경된 서비스만 재생성 | **수 초** |
| R5 | `monitoring/` | MONITORING_CHANGED | Deploy Monitoring | `docker compose -p ever-mon up -d` | 모니터링 서비스만 | **0** (앱 무관) |
| R6 | `jenkins/` | JENKINS_CHANGED | Build Jenkins | `docker compose build --no-cache` | 없음 (이미지만 빌드) | **0** |
| R7 | `tests/<항목>/` | 해당 항목과 동일 | 해당 스테이지 | 위와 동일 | 위와 동일 | 위와 동일 |

### 1-2. 파생 규칙 (Derived Rules)

| 조건 | 파생 변수 | 의미 |
|------|----------|------|
| BACKEND_CHANGED=true **OR** COMPOSE_CHANGED=true | **APP_REDEPLOY=true** | 앱 코어 재배포 필요 |
| NGINX_CONF_CHANGED=true **AND** APP_REDEPLOY=false | Reload Nginx 실행 | compose up이 nginx도 재생성하므로, 중복 방지 |
| 첫 빌드 (이전 성공 빌드 없음) | 모든 변수 = true | 전체 빌드 + 전체 배포 |

### 1-3. 동시 변경 시 결정표

여러 디렉토리가 동시에 변경된 경우의 실행 결과:

| frontend/ | backend/ | nginx/ | compose* | monitoring/ | jenkins/ | 실행 스테이지 |
|:---------:|:--------:|:------:|:--------:|:-----------:|:--------:|-------------|
| O | - | - | - | - | - | Build Frontend |
| - | O | - | - | - | - | Build Backend → Deploy App → Health Check |
| - | - | O | - | - | - | Reload Nginx |
| - | - | - | O | - | - | Deploy App → Health Check |
| O | O | - | - | - | - | Build Frontend → Build Backend → Deploy App → Health Check |
| O | O | O | - | - | - | Build Frontend → Build Backend → Deploy App → Health Check (**Nginx reload 생략** — Deploy App이 Nginx 포함) |
| O | O | O | O | O | O | **전체 실행** (Build Frontend → Build Backend → Deploy App → Deploy Monitoring → Build Jenkins → Health Check) |

> **핵심 원칙**: APP_REDEPLOY=true이면 Nginx reload 스테이지는 건너뜀 (compose up이 Nginx를 재생성하므로 reload가 불필요)

---

## 2. 서비스 의존성 매트릭스

### 2-1. 서비스 간 의존 관계

```
┌─────────────────────────────────────────────────────────┐
│                    의존성 방향: A → B (A가 B에 의존)       │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  PostgreSQL ◄── Backend (service_healthy 대기)           │
│  Redis      ◄── Backend (service_started 대기)           │
│  Backend    ◄── Nginx   (depends_on, 조건 없음)          │
│  Prometheus ◄── Grafana (depends_on, 조건 없음)          │
│                                                          │
│  ever_monitoring 네트워크 ◄── Nginx (external: true)     │
│  ever_cicd 네트워크       ◄── Nginx (external: true)     │
│                                                          │
│  Docker 소켓 ◄── Jenkins (docker.sock bind mount)        │
│  frontend_build 볼륨 ◄── Nginx (SPA 서빙)               │
│  frontend_build 볼륨 ◄── Jenkins 파이프라인 (빌드 주입)   │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

### 2-2. 네트워크 격리 매트릭스

서비스 간 네트워크 접근 가능 여부:

| From ╲ To | Backend | DB | Redis | Nginx | Jenkins | Grafana | Prometheus |
|-----------|:-------:|:--:|:-----:|:-----:|:-------:|:-------:|:----------:|
| **Nginx** | O | X | X | - | O (prod) | O (prod) | X |
| **Backend** | - | O | O | X | X | X | X |
| **Jenkins** | X | X | X | X | - | X | X |
| **Prometheus** | O (*) | X | X | X | X | X | - |
| **Grafana** | X | X | X | X | X | - | O |

> (*) Prometheus → Backend: `host.docker.internal` (호스트 네트워크 경유)
> Jenkins → Backend: **직접 불가** → `docker exec ever-nginx wget http://backend:8000` 으로 우회

### 2-3. Compose 프로젝트 기동 순서

```
                 ┌──────────────────────────────────────────────────┐
                 │          기동 순서 (반드시 준수)                    │
                 │                                                    │
  Step 1         │   ever-mon  ─── ever_monitoring 네트워크 생성       │
                 │                                                    │
  Step 2         │   ever-cicd ─── ever_cicd 네트워크 생성            │
                 │                                                    │
  Step 3         │   ever-app  ─── Nginx가 위 네트워크에 참여          │
                 │                    (external: true 선언)            │
                 │                                                    │
                 └──────────────────────────────────────────────────┘

  ⚠ Step 3을 먼저 실행하면:
    "Network ever_monitoring not found" 에러 → 전체 앱 스택 기동 실패
```

---

## 3. 장애 영향도 매트릭스 (Failure Impact Matrix)

### 3-1. 장애 전파 체인

각 서비스 장애 시 다른 서비스에 미치는 영향:

| 장애 서비스 | Backend | Nginx | Jenkins | Grafana | Prometheus | DB | Redis | 사용자 영향 |
|------------|:-------:|:-----:|:-------:|:-------:|:----------:|:--:|:-----:|-----------|
| **DB 다운** | **치명** | 정상 | 정상 | 정상 | 정상 | - | 정상 | API 502, SPA는 로드됨 |
| **Redis 다운** | **치명** | 정상 | 정상 | 정상 | 정상 | 정상 | - | API 502, SPA는 로드됨 |
| **Backend 다운** | - | 정상 | 정상 | 정상 | 메트릭 누락 | 정상 | 정상 | API 502, SPA는 로드됨 |
| **Nginx 다운** | 정상 | - | 정상(*) | 정상(*) | 정상 | 정상 | 정상 | **전체 접속 불가** |
| **Jenkins 다운** | 정상 | 정상 | - | 정상 | 정상 | 정상 | 정상 | CI/CD 중단, 앱 무관 |
| **Prometheus 다운** | 정상 | 정상 | 정상 | 데이터 없음 | - | 정상 | 정상 | 모니터링 불가, 앱 무관 |
| **Grafana 다운** | 정상 | 정상 | 정상 | - | 정상 | 정상 | 정상 | 대시보드 불가, 앱 무관 |
| **monitoring 네트워크 삭제** | 정상 | **재시작 실패** | 정상 | 정상 | 정상 | 정상 | 정상 | 앱 재배포 불가 |
| **cicd 네트워크 삭제** | 정상 | **재시작 실패** | 정상 | 정상 | 정상 | 정상 | 정상 | 앱 재배포 불가 |

> (*) Jenkins/Grafana 자체는 동작하지만, Nginx가 없으면 외부에서 접근 불가 (localhost 직접 접속은 가능)

### 3-2. 장애 심각도 분류

#### CRITICAL — 서비스 전체 중단

| 장애 | 원인 | 증상 | 복구 방법 | 복구 시간 |
|------|------|------|----------|----------|
| Nginx 다운 | 컨테이너 crash, 설정 오류 | 모든 URL 접속 불가 | `docker compose ... up -d` (자동 재시작) | 30초 |
| 외부 네트워크 부재 + 앱 재시작 | `ever-mon`/`ever-cicd` 미기동 상태에서 `ever-app` 시작 | "Network not found" 에러 | 기동 순서 준수 (mon → cicd → app) | 1~2분 |
| Nginx 설정 파일 누락 | `prod.conf` 삭제됨 | 모든 경로 404 | git에서 복구 + `nginx -s reload` | 1분 |
| frontend_build 볼륨 손상 | 볼륨 삭제 | SPA UI 404 (API는 정상) | Jenkins 파이프라인 재실행 | 2~3분 |

#### SEVERE — 핵심 기능 중단

| 장애 | 원인 | 증상 | 복구 방법 | 복구 시간 |
|------|------|------|----------|----------|
| PostgreSQL 다운 | 디스크 부족, OOM, 데이터 손상 | Backend 502 (무한 재시작) | DB 복구 후 Backend 자동 복구 | 1~5분 |
| Redis 다운 | 메모리 초과, 프로세스 kill | Backend 502 (세션/캐시 실패) | `docker restart ever-redis` | 30초 |
| Backend crash | 앱 버그, 의존성 오류 | API 502, SPA 로드되나 데이터 없음 | 코드 수정 → 재배포 (또는 자동 재시작) | 5~10초 |

#### DEGRADED — 부분 기능 저하

| 장애 | 원인 | 증상 | 복구 방법 | 복구 시간 |
|------|------|------|----------|----------|
| Prometheus 다운 | 설정 오류, 디스크 부족 | Grafana 대시보드 빈 화면 | `docker restart ever-prometheus` | 1분 |
| Grafana 다운 | 플러그인 오류 | /grafana/ 접속 불가 | `docker restart ever-grafana` | 30초 |
| Jenkins 다운 | JCasC 오류, 플러그인 충돌 | /jenkins/ 접속 불가, 파이프라인 중단 | 로그 확인 → 설정 수정 → 재시작 | 2~5분 |

### 3-3. 장애 전파 다이어그램

```
 DB 다운 ─────────┐
                   ├──▶ Backend 502 ──▶ Nginx가 502 반환 ──▶ 사용자: API 실패
 Redis 다운 ──────┘                                          (SPA는 로드됨)

 Nginx 다운 ──────────────────────────────────────────────▶ 사용자: 전체 접속 불가
                                                             (내부 서비스는 정상)

 Jenkins 다운 ────────────────────────────────────────────▶ CI/CD 중단
                                                             (운영 서비스 무관)

 Prometheus 다운 ──▶ Grafana 데이터 없음 ─────────────────▶ 모니터링 불가
                                                             (운영 서비스 무관)

 monitoring 네트워크 삭제 ──▶ ever-app 재시작 시 실패 ────▶ 잠재적 전체 중단
 cicd 네트워크 삭제 ────────┘   (현재 실행 중인 건 영향 없음)
```

> **핵심 격리 원칙**: `ever-app`, `ever-cicd`, `ever-mon`은 독립 Compose 프로젝트로 격리되어 있어, 한 스택의 장애가 다른 스택으로 전파되지 않음. 단, **네트워크 삭제**는 예외.

---

## 4. 파이프라인 스테이지별 상세

### 4-1. 실행 흐름도

```
 GitLab Push / MR Merge
      │
      ▼
 ┌──────────┐
 │ Checkout  │  git clone (SCM)
 └────┬─────┘
      ▼
 ┌────────────────────┐
 │  Detect Changes    │  git diff → 변경 디렉토리 분류
 └────┬───────────────┘
      │
      ├─ FRONTEND_CHANGED ──▶ ┌─────────────────┐
      │                        │ Build Frontend  │  node:20-alpine 컨테이너
      │                        │ npm ci + build  │  → ever-app_frontend_build 볼륨
      │                        └─────────────────┘
      │
      ├─ BACKEND_CHANGED ───▶ ┌─────────────────┐
      │                        │ Build Backend   │  docker build --target prod
      │                        │ 이미지 태깅     │  → ever-backend:latest
      │                        └─────────────────┘
      │
      ├─ APP_REDEPLOY ──────▶ ┌─────────────────┐     ┌───────────────┐
      │   (backend OR compose) │ Deploy App      │ ──▶ │ Health Check  │
      │                        │ compose up -d   │     │ 10회 × 5초    │
      │                        └─────────────────┘     └───────────────┘
      │
      ├─ NGINX_CONF_CHANGED ▶ ┌─────────────────┐
      │   (AND !APP_REDEPLOY)  │ Reload Nginx   │  nginx -t && nginx -s reload
      │                        └─────────────────┘
      │
      ├─ MONITORING_CHANGED ─▶ ┌─────────────────┐
      │                        │ Deploy Monitor  │  compose -p ever-mon up -d
      │                        └─────────────────┘
      │
      └─ JENKINS_CHANGED ───▶ ┌─────────────────┐
                               │ Build Jenkins   │  compose build --no-cache
                               │ (재시작은 수동)  │  ⚠ 이미지만 빌드
                               └─────────────────┘
      │
      ▼
 ┌──────────────┐
 │   Cleanup    │  docker image prune -f
 └──────────────┘
```

### 4-2. Health Check 메커니즘

```
Jenkins (ever_cicd 네트워크)
  │
  │  ✗ Backend에 직접 접근 불가 (네트워크 격리)
  │
  │  ✓ docker exec 로 Nginx 컨테이너 내부에서 실행
  │
  └──▶ docker exec ever-nginx wget -qO /dev/null http://backend:8000/api/v1/health
         │
         │  Nginx는 ever_app_frontend 네트워크에 있으므로
         │  "backend" 호스트명을 resolve 가능
         │
         └──▶ Backend:8000/api/v1/health → {"status": "ok"}
```

| 설정 | 값 |
|------|-----|
| 재시도 횟수 | 10회 |
| 재시도 간격 | 5초 |
| 최대 대기 | 50초 |
| 트리거 조건 | APP_REDEPLOY=true 일 때만 |

---

## 5. 파이프라인 실패 시나리오 & 복구

### 5-1. 스테이지별 실패 영향

| 실패 스테이지 | 후속 스테이지 | 기존 서비스 영향 | 사용자 영향 | 복구 방법 |
|-------------|-------------|----------------|-----------|----------|
| Build Frontend | 중단 | 이전 빌드 유지 | 이전 UI 버전 유지 | 프론트엔드 코드 수정 → 재푸시 |
| Build Backend | Deploy App 차단 | 이전 이미지 유지 | 이전 API 버전 유지 | Dockerfile/코드 수정 → 재푸시 |
| Deploy App | Health Check 차단 | **신규 컨테이너 생성 실패 가능** | 502 발생 가능 | 네트워크 확인 → 수동 compose up |
| Health Check | 파이프라인 FAIL | 배포는 이미 완료됨 | 정상 또는 502 | Backend 로그 확인 → 코드/DB 수정 |
| Reload Nginx | 파이프라인 FAIL | 이전 설정 유지 | 이전 라우팅 유지 | `nginx -t`로 문법 검증 → 수정 |
| Deploy Monitoring | 파이프라인 FAIL | 앱 무관 | 모니터링만 영향 | 모니터링 설정 수정 → 재푸시 |
| Build Jenkins | 파이프라인 FAIL | 현재 Jenkins 유지 | 무관 | Dockerfile 수정 → 재푸시 |

### 5-2. Deploy App 실패 시 상세 분석

| 실패 원인 | 에러 메시지 | 기존 컨테이너 | 복구 |
|----------|-----------|-------------|------|
| 네트워크 미존재 | "Network ever_monitoring not found" | **변경 없음** (compose up 실패) | 기동 순서 준수 |
| 이미지 없음 | "No such image: ever-backend:latest" | **변경 없음** | Build Backend 먼저 실행 |
| 포트 충돌 | "port is already allocated" | **변경 없음** | 충돌 포트 사용 프로세스 확인 |
| 디스크 부족 | "no space left on device" | **변경 없음** | `docker image prune -a` |

> **안전 보장**: `docker compose up -d`는 실패 시 기존 컨테이너를 건드리지 않음. 롤백 불필요.

---

## 6. 설정 파일 의존성 & 검증

### 6-1. 바인드 마운트 파일 검증표

파이프라인 실행 전 반드시 존재해야 하는 파일:

| 파일 | 마운트 대상 | 없으면 | 검증 명령 |
|------|-----------|--------|----------|
| `nginx/conf.d/prod.conf` | Nginx 라우팅 설정 | 모든 경로 404 | `ls nginx/conf.d/prod.conf` |
| `jenkins/casc/jenkins.yaml` | JCasC 자동 설정 | Setup Wizard 표시 | `ls jenkins/casc/jenkins.yaml` |
| `monitoring/prometheus/prometheus.yml` | 스크랩 대상 | Prometheus 기동 실패 | `ls monitoring/prometheus/prometheus.yml` |
| `monitoring/process_exporter/config.yml` | 프로세스 패턴 | Process Exporter 기동 실패 | `ls monitoring/process_exporter/config.yml` |
| `/etc/letsencrypt/live/p.ssafy.io/` | TLS 인증서 | HTTPS 접속 불가 | `ls /etc/letsencrypt/live/p.ssafy.io/` |

> Docker는 바인드 마운트 소스가 없으면 **빈 디렉토리를 자동 생성**합니다. 에러 없이 진행되지만 서비스가 비정상 동작합니다.

### 6-2. 환경 변수 검증표

| 변수 | 사용처 | 미설정 시 |
|------|--------|----------|
| `DB_PASSWORD` | Backend → PostgreSQL 연결 | Backend 기동 실패 |
| `REDIS_PASSWORD` | Backend → Redis 연결 | **compose up 자체 실패** (required) |
| `JWT_SECRET_KEY` | Backend JWT 서명 | 인증 동작 불가 |
| `JENKINS_ADMIN_PASSWORD` | Jenkins 로그인 | 기본값 `admin` 사용 |
| `GRAFANA_PASSWORD` | Grafana 로그인 | 기본값 `admin` 사용 |
| `DOCKER_GID` | Jenkins Docker 소켓 접근 | 기본값 `999` (호스트와 불일치 가능) |

---

## 7. 테스트 트리거 가이드

`tests/` 디렉토리의 트리거 파일로 개별 스테이지를 테스트할 수 있습니다.

### 7-1. 개별 스테이지 테스트

```bash
# Frontend 빌드 테스트
echo "$(date)" >> tests/frontend/trigger.txt
git add tests/frontend/ && git commit -m "test: frontend pipeline" && git push

# Backend 빌드 + 배포 + 헬스체크 테스트
echo "$(date)" >> tests/backend/trigger.txt
git add tests/backend/ && git commit -m "test: backend pipeline" && git push

# Nginx 리로드 테스트
echo "$(date)" >> tests/nginx/trigger.txt
git add tests/nginx/ && git commit -m "test: nginx pipeline" && git push

# 모니터링 재배포 테스트
echo "$(date)" >> tests/monitoring/trigger.txt
git add tests/monitoring/ && git commit -m "test: monitoring pipeline" && git push

# Jenkins 이미지 빌드 테스트
echo "$(date)" >> tests/jenkins/trigger.txt
git add tests/jenkins/ && git commit -m "test: jenkins pipeline" && git push

# 전체 앱 재배포 테스트 (compose 변경)
echo "$(date)" >> tests/compose/trigger.txt
git add tests/compose/ && git commit -m "test: full deploy pipeline" && git push
```

### 7-2. 테스트 검증 체크리스트

| 테스트 | 성공 기준 | 확인 방법 |
|-------|----------|----------|
| Frontend | SPA 페이지 갱신됨 | 브라우저에서 `https://j14m104.p.ssafy.io/` 확인 |
| Backend | Health Check 통과 | Jenkins 콘솔 로그 확인 |
| Nginx | 설정 문법 통과 + 리로드 | `docker exec ever-nginx nginx -t` |
| Monitoring | Prometheus/Grafana 접속 | `https://j14m104.p.ssafy.io/grafana/` 확인 |
| Jenkins | 이미지 빌드 성공 | Jenkins 콘솔 "빌드 완료" 메시지 |
| 전체 배포 | Health Check 10회 내 통과 | Jenkins 콘솔 로그 확인 |

---

## 8. 운영 커맨드 레퍼런스

### 파이프라인 관련

```bash
# Jenkins 로그 확인 (기동 문제 진단)
docker logs ever-jenkins --tail 100

# 파이프라인 수동 트리거 (Jenkins UI)
# https://j14m104.p.ssafy.io/jenkins/ → 작업 → Build Now

# Health Check 수동 실행
docker exec ever-nginx wget -qO- http://backend:8000/api/v1/health
```

### 장애 복구

```bash
# Nginx 설정 문법 검증
docker exec ever-nginx nginx -t

# Nginx 리로드 (zero-downtime)
docker exec ever-nginx nginx -s reload

# 개별 서비스 재시작
docker restart ever-backend
docker restart ever-jenkins
docker restart ever-prometheus

# 전체 앱 재배포
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d

# Jenkins 볼륨 초기화 (플러그인 재설치)
docker compose -p ever-cicd -f docker-compose.cicd.yml down
docker volume rm ever_jenkins_data
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
```

### 상태 확인

```bash
# 전체 컨테이너 상태
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

# 네트워크 존재 확인
docker network ls | grep ever

# 볼륨 확인
docker volume ls | grep ever

# 디스크 사용량 (Docker)
docker system df
```
