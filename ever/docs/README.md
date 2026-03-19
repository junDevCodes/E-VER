# E-VER v2 — 개발자 가이드

> **도메인**: `j14m104.p.ssafy.io`
> **기술 스택**: Nginx 1.25 + Next.js 14 + FastAPI 0.115 + PostgreSQL 16 + Redis 7 + Jenkins LTS + Prometheus + Grafana

---

## 아키텍처 개요

```
┌───────────────────────────────────────────────────────────────┐
│                   Nginx (80 / 443)                             │
│            단일 진입점 · SPA 서빙 · 리버스 프록시                │
├──────────┬──────────┬──────────────┬──────────────────────────┤
│ Frontend │ API 프록시 │   Jenkins    │       Grafana            │
│    /     │ /api/v1/ │  /jenkins/   │      /grafana/           │
└────┬─────┴────┬─────┴──────┬───────┴────────┬────────────────┘
     │          │            │                │
     │   ┌──────▼──────┐  ┌─▼──────┐  ┌──────▼───────┐
     │   │   FastAPI    │  │Jenkins │  │   Grafana    │
     │   │  (backend)   │  │ :8080  │  │    :3000     │
     │   └──┬───────┬───┘  └───────┘  └──────┬───────┘
     │      │       │                         │
     │ ┌────▼──┐ ┌──▼───┐             ┌──────▼───────┐
     │ │  DB   │ │Redis │             │  Prometheus  │
     │ │PG 16  │ │  7   │             │    :9090     │
     │ └───────┘ └──────┘             └──────────────┘
```

3개의 독립된 Compose 프로젝트로 분리되어 있어서 서로 간섭하지 않습니다.

| 프로젝트 (`-p`) | Compose 파일 | 서비스 |
|------------------|--------------|--------|
| `ever-app` | `docker-compose.yml` + `override.yml`(개발) 또는 `prod.yml`(운영) | Nginx, Backend, Frontend(개발만), DB, Redis |
| `ever-cicd` | `docker-compose.cicd.yml` | Jenkins |
| `ever-mon` | `docker-compose.monitoring.yml` | Prometheus, Grafana, Node/Process Exporter |

---

## 사전 준비

```bash
docker --version          # 24.x 이상
docker compose version    # v2.x 이상
```

```bash
cp .env.example .env
vim .env
```

| 변수 | 설명 | 생성 방법 |
|------|------|-----------|
| `DB_PASSWORD` | PostgreSQL 비밀번호 | 직접 지정 |
| `JWT_SECRET_KEY` | JWT 서명 키 | `openssl rand -hex 32` |
| `REDIS_PASSWORD` | Redis 인증 비밀번호 | 직접 지정 |
| `JENKINS_ADMIN_PASSWORD` | Jenkins 관리자 비밀번호 | 직접 지정 |
| `GRAFANA_PASSWORD` | Grafana 관리자 비밀번호 | 직접 지정 |
| `DOCKER_GID` | 호스트 docker 그룹 GID | `stat -c '%g' /var/run/docker.sock` |
| `HOST_PROJECT_DIR` | 호스트 프로젝트 경로 | 기본값: `/home/ubuntu/ever` |

---

## 개발 환경

### 전체 실행

```bash
docker compose -p ever-app up -d --build
```

이 한 줄이면 됩니다. `docker-compose.yml` + `docker-compose.override.yml`이 **자동 병합**되어 개발 모드로 뜹니다.

시작되는 서비스:
- **Nginx** (`:80`) — 프론트엔드 프록시 + API 프록시
- **Frontend** (Next.js dev server `:3000`) — 핫 리로드
- **Backend** (FastAPI uvicorn `--reload`) — 핫 리로드
- **DB** (PostgreSQL `:5432`) — 로컬 직접 접속 가능
- **Redis** (`:6379`) — 로컬 직접 접속 가능

### 접속 정보

| 서비스 | URL / 주소 |
|--------|------------|
| 프론트엔드 | http://localhost |
| API | http://localhost/api/v1/ |
| DB 직접 접속 | `postgresql://ever:<DB_PASSWORD>@localhost:5432/ever_db` |
| Redis | `redis://:${REDIS_PASSWORD}@localhost:6379/0` |

### 핫 리로드 동작 방식

개발 환경에서는 소스 코드가 bind mount 되어 있어서 파일 저장하면 바로 반영됩니다.

| 서비스 | 마운트 | 동작 |
|--------|--------|------|
| Frontend | `./frontend:/app` | Next.js HMR — 저장 즉시 브라우저 반영 |
| Backend | `./backend/app:/app/app` | uvicorn `--reload` — 저장 즉시 서버 재시작 |

> Nginx 설정(`nginx/conf.d/dev.conf`)을 수정한 경우에만 `docker exec ever-nginx nginx -s reload` 실행이 필요합니다.

---

### 개발 환경에서 자주 쓰는 명령어

#### 전체 내리기

```bash
docker compose -p ever-app down
```

모든 컨테이너(Nginx, Frontend, Backend, DB, Redis)가 한번에 종료됩니다.
DB 데이터는 named volume(`pg_data`)에 보존되므로 다시 올리면 데이터가 그대로 있습니다.

#### 전체 내리고 데이터까지 초기화

```bash
docker compose -p ever-app down -v
```

`-v` 옵션을 붙이면 볼륨까지 삭제합니다. DB 데이터, Redis 캐시, 프론트엔드 빌드 결과물이 모두 날아갑니다.
깨끗하게 처음부터 시작하고 싶을 때 사용하세요.

#### 프론트엔드만 재시작

```bash
docker compose -p ever-app restart frontend
```

npm 의존성을 새로 설치해야 하는 경우(package.json 변경 등):

```bash
docker compose -p ever-app up -d --build frontend
```

`--build`를 붙이면 Dockerfile의 `npm install`이 다시 실행됩니다.

> **참고**: `package.json`만 수정한 경우, 사실 프론트엔드 컨테이너는 시작 시 `npm install && npx next dev`를 실행하도록 되어 있어서 단순 재시작만으로도 새 의존성이 설치됩니다.

#### 백엔드만 재시작

```bash
docker compose -p ever-app restart backend
```

`requirements.txt`에 새 패키지를 추가한 경우:

```bash
docker compose -p ever-app up -d --build backend
```

#### 특정 서비스 로그 보기

```bash
docker logs ever-backend -f        # 백엔드 로그 (실시간)
docker logs ever-nginx -f          # Nginx 접근/에러 로그
docker logs ever-app-frontend-1 -f # 프론트엔드 로그
```

#### DB 직접 접속

```bash
docker exec -it ever-db psql -U ever -d ever_db
```

#### 서비스 상태 확인

```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```

---

### 개발 시나리오별 가이드

#### "프론트엔드 코드만 수정했는데 반영이 안 돼요"

Next.js HMR이 정상이면 저장 즉시 반영됩니다. 안 되는 경우:

1. 브라우저 캐시 → 강력 새로고침 (`Ctrl+Shift+R`)
2. `.next` 캐시 문제 → 프론트엔드 컨테이너 재시작: `docker compose -p ever-app restart frontend`
3. `node_modules` 문제 → 이미지 재빌드: `docker compose -p ever-app up -d --build frontend`

#### "DB 스키마를 변경했어요"

현재 마이그레이션 도구가 없으므로 DB를 초기화하거나 직접 ALTER TABLE을 실행합니다:

```bash
# 방법 1: DB만 초기화
docker compose -p ever-app down
docker volume rm ever-app_pg_data
docker compose -p ever-app up -d --build

# 방법 2: 직접 SQL 실행
docker exec -it ever-db psql -U ever -d ever_db -c "ALTER TABLE ..."
```

#### "새 API 엔드포인트를 추가했는데 404가 나와요"

Nginx가 `/api/v1/` 경로를 백엔드로 프록시합니다. 확인 사항:

1. FastAPI 라우트가 `/api/v1/` 없이 정의되어 있는지 확인 (Nginx가 prefix를 strip함)
2. 백엔드 로그에서 실제 요청 경로 확인: `docker logs ever-backend -f`
3. Nginx 우회하여 직접 테스트: `curl http://localhost:8000/your-endpoint` (개발 환경에서 백엔드 포트가 직접 노출되지 않으므로 `docker exec ever-nginx curl http://backend:8000/your-endpoint` 사용)

---

## 프로덕션 환경

### 처음 세팅할 때

서버에 처음 배포할 때만 수동으로 실행합니다. 이후에는 Jenkins가 알아서 해줍니다.

```bash
# 1) 환경 변수 설정
cp .env.example .env
vim .env

# 2) 모니터링 먼저 (Nginx가 참여할 네트워크 생성)
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d

# 3) CI/CD (Jenkins)
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build

# 4) 앱 코어 — 반드시 마지막 (monitoring/cicd 네트워크에 Nginx가 참여해야 함)
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

> **기동 순서가 중요합니다.** 프로덕션에서 Nginx는 `app_frontend` + `monitoring` + `cicd` 3개 네트워크에 참여합니다.
> 모니터링/CI·CD 네트워크가 먼저 존재해야 Nginx 컨테이너가 정상 기동됩니다.

### 프로덕션 환경 특징

| 항목 | 개발 | 프로덕션 |
|------|------|----------|
| TLS | 없음 (HTTP) | TLS 1.3 (`/etc/letsencrypt/`) |
| Frontend | Next.js dev server (HMR) | 정적 빌드 → Nginx가 직접 서빙 |
| Backend | uvicorn `--reload` (1 워커) | uvicorn `--workers 4` (non-root) |
| DB/Redis 포트 | 로컬 노출 (`127.0.0.1`) | **외부 노출 없음** (internal 네트워크) |
| Jenkins/Grafana | 별도 기동 필요 | Nginx가 리버스 프록시 (`/jenkins/`, `/grafana/`) |
| 리소스 제한 | 없음 | Backend 2G, DB 4G, Redis 512M |

### 접속 정보

| 서비스 | URL |
|--------|-----|
| Frontend | https://j14m104.p.ssafy.io |
| API | https://j14m104.p.ssafy.io/api/v1/ |
| Jenkins | https://j14m104.p.ssafy.io/jenkins/ |
| Grafana | https://j14m104.p.ssafy.io/grafana/ |

---

### 프로덕션 배포는 Jenkins가 알아서 합니다

GitLab에 push하면 webhook으로 Jenkins 파이프라인이 자동 실행됩니다. **직접 서버에서 compose 명령어를 칠 필요가 없습니다.**

Jenkins가 하는 일:

```
GitLab Push
    │
    ▼
 git diff로 변경된 디렉토리 감지
    │
    ├── frontend/ 변경 ──▶ npm build → frontend_build 볼륨에 주입
    │                      (Nginx 재시작 불필요, 볼륨이 자동 반영)
    │
    ├── backend/ 변경 ───▶ docker build (prod) → compose up -d
    │                      (이미지 사전 빌드 후 컨테이너 교체)
    │
    ├── nginx/ 변경 ─────▶ nginx -t && nginx -s reload
    │                      (설정 검증 후 zero-downtime 리로드)
    │
    ├── docker-compose* ─▶ compose up -d (전체 재배포)
    │
    ├── monitoring/ ─────▶ 모니터링 스택 재배포
    │
    └── jenkins/ ────────▶ 이미지만 재빌드 (재시작은 수동)
    │
    ▼
 Health Check → Cleanup
```

**핵심 포인트:**

- **프론트엔드만 바꿨으면** 컨테이너 재시작 없이 볼륨 교체만 일어남 (가장 빠름)
- **백엔드만 바꿨으면** 이미지 빌드 후 백엔드 컨테이너만 교체
- **Nginx 설정만 바꿨으면** 리로드만 (연결 끊김 없음)
- **변경 안 된 서비스는 아무것도 안 함** (불필요한 재배포 없음)

> 프론트엔드 빌드가 특이한데, Jenkins 워크스페이스가 named volume 안에 있어서 호스트 Docker가 bind mount로 접근할 수 없습니다.
> 그래서 `node:20-alpine` 컨테이너를 별도로 띄워서 `frontend_build` 볼륨에 직접 결과물을 복사합니다.

---

### 프로덕션에서 수동으로 뭔가 해야 할 때

보통은 Jenkins가 다 해주지만, 혹시 직접 해야 할 상황이 생기면:

#### 프론트엔드 수동 배포

```bash
cd $HOST_PROJECT_DIR

# 프론트엔드 빌드 → frontend_build 볼륨에 주입
docker run --rm \
  -v $(pwd)/frontend:/src \
  -v ever-app_frontend_build:/output \
  node:20-alpine \
  sh -c "cd /src && npm install && npm run build && rm -rf /output/* && cp -r out/* /output/"
```

빌드가 끝나면 Nginx가 바로 새 파일을 서빙합니다. 컨테이너 재시작 필요 없음.

#### 백엔드 수동 배포

```bash
cd $HOST_PROJECT_DIR

# 1) 이미지 빌드
docker build --target prod --tag ever-backend:latest ./backend

# 2) 컨테이너 교체
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d
```

#### Nginx 설정 변경

```bash
# 설정 파일 수정 후
docker exec ever-nginx nginx -t          # 문법 검증
docker exec ever-nginx nginx -s reload   # 적용 (zero-downtime)
```

#### 전체 재시작

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d
```

이미 실행 중인 경우, 변경된 설정이 있는 컨테이너만 재생성됩니다.

#### 전체 종료

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml down
docker compose -p ever-cicd -f docker-compose.cicd.yml down
docker compose -p ever-mon -f docker-compose.monitoring.yml down
```

---

## 파이프라인 테스트

`tests/` 디렉토리에 스테이지별 트리거 파일이 있습니다. 특정 파이프라인 스테이지만 테스트하고 싶을 때 사용합니다.

```
tests/
├── frontend/trigger.txt    → 프론트엔드 빌드
├── backend/trigger.txt     → 백엔드 빌드 + 앱 배포 + 헬스체크
├── nginx/trigger.txt       → Nginx 리로드
├── monitoring/trigger.txt  → 모니터링 스택 배포
├── jenkins/trigger.txt     → Jenkins 이미지 빌드
└── compose/trigger.txt     → 전체 앱 재배포
```

```bash
# 예: 프론트엔드 파이프라인만 테스트
echo "$(date)" >> tests/frontend/trigger.txt
git add tests/frontend/ && git commit -m "test: frontend pipeline" && git push

# 예: 백엔드 파이프라인 테스트
echo "$(date)" >> tests/backend/trigger.txt
git add tests/backend/ && git commit -m "test: backend pipeline" && git push
```

---

## 네트워크 구조

```
[개발 환경]
localhost:80 (Nginx)
  ├── / ──────────▶ frontend:3000 (Next.js dev)
  ├── /api/v1/ ───▶ backend:8000 (FastAPI)
  └── /assets/ ───▶ 정적 파일

localhost:5432 ──▶ DB (직접 접속 가능)
localhost:6379 ──▶ Redis (직접 접속 가능)


[프로덕션 환경]
https://j14m104.p.ssafy.io (Nginx :443, TLS)
  ├── / ──────────▶ 정적 파일 (frontend_build 볼륨)
  ├── /api/v1/ ───▶ backend:8000
  ├── /jenkins/ ──▶ ever-jenkins:8080 (cicd 네트워크)
  ├── /grafana/ ──▶ ever-grafana:3000 (monitoring 네트워크)
  └── /assets/ ───▶ 정적 파일

DB, Redis ─▶ internal 네트워크 (외부 접근 차단)
```

### 네트워크 격리

| 네트워크 | 서비스 | 특성 |
|----------|--------|------|
| `ever_app_frontend` | Nginx, Backend, Frontend(개발) | 외부 접근 가능 |
| `ever_app_backend` | Backend, DB, Redis | **internal** — 외부 인터넷 차단 |
| `ever_cicd` | Jenkins | 독립 (프로덕션에서 Nginx가 참여) |
| `ever_monitoring` | Prometheus, Grafana, Exporters | 독립 (프로덕션에서 Nginx가 참여) |

---

## 볼륨 관리

| 볼륨 | 용도 | 초기화 방법 |
|------|------|-------------|
| `pg_data` | PostgreSQL 데이터 | `docker volume rm ever-app_pg_data` |
| `redis_data` | Redis 스냅샷 | `docker volume rm ever-app_redis_data` |
| `frontend_build` | 프론트엔드 빌드 결과물 (Nginx가 서빙) | Jenkins가 빌드 시 자동 교체 |
| `jenkins_data` | Jenkins 홈 (플러그인, 작업, 히스토리) | `docker volume rm ever_jenkins_data` |
| `prometheus_data` | 시계열 데이터 (15일 보존) | `docker volume rm ever_prometheus_data` |
| `grafana_data` | Grafana 내부 DB, 사용자 설정 | `docker volume rm ever_grafana_data` |

> `docker compose down -v` 하면 해당 프로젝트의 볼륨이 전부 삭제됩니다. DB 날릴 각오 없이는 쓰지 마세요.

---

## Quick Reference

```bash
# ── 개발 환경 ──
docker compose -p ever-app up -d --build          # 전체 실행
docker compose -p ever-app down                    # 전체 종료
docker compose -p ever-app down -v                 # 전체 종료 + 볼륨 삭제
docker compose -p ever-app restart frontend        # 프론트엔드만 재시작
docker compose -p ever-app restart backend         # 백엔드만 재시작
docker compose -p ever-app up -d --build frontend  # 프론트엔드 이미지 재빌드
docker compose -p ever-app up -d --build backend   # 백엔드 이미지 재빌드

# ── 프로덕션 (초기 세팅만, 이후 Jenkins가 관리) ──
docker compose -p ever-mon  -f docker-compose.monitoring.yml up -d
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build
docker compose -p ever-app  -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# ── Nginx ──
docker exec ever-nginx nginx -t                    # 설정 문법 검증
docker exec ever-nginx nginx -s reload             # 설정 리로드

# ── 로그 ──
docker logs ever-backend -f
docker logs ever-nginx -f
docker logs ever-app-frontend-1 -f

# ── 상태 확인 ──
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```
