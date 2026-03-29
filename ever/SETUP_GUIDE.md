# E-VER v2 — Infrastructure Setup Guide

> **도메인**: `j14m104.p.ssafy.io`
> **기술 스택**: Nginx + FastAPI + PostgreSQL 16 + Redis 7 + Jenkins + Prometheus + Grafana

---

## 아키텍처 개요

```
┌───────────────────────────────────────────────────────────────┐
│                   Nginx (80 / 443)                             │
│            단일 진입점 · 웹 앱 프록시 · 리버스 프록시             │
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
     │ └───────┘ └──────┘             └──┬───────┬───┘
     │                                    │       │
     │                          ┌─────────▼┐ ┌───▼──────────────┐
     │                          │  Node    │ │   Process        │
     │                          │ Exporter │ │  Exporter        │
     │                          │  :9100   │ │   :9256          │
     │                          └──────────┘ └──────────────────┘
```

### 프로젝트 분리

각 스택은 **독립된 Compose 프로젝트**로 실행되어 서로 간섭하지 않습니다.

> 참고: Redis 컨테이너는 현재 compose에 포함되지만, 현행 FastAPI 코드 경로에서는 활성 런타임 의존성이 아니다. 운영용 예비/확장 컴포넌트로 유지한다.

| 프로젝트 (`-p`) | Compose 파일 | 서비스 |
|------------------|--------------|--------|
| `ever-app` | `docker-compose.yml` + `docker-compose.override.yml` 또는 `docker-compose.prod.yml` | Nginx, Frontend, Backend, DB, Redis |
| `ever-cicd` | `docker-compose.cicd.yml` | Jenkins |
| `ever-mon` | `docker-compose.monitoring.yml` | Prometheus, Grafana, Node Exporter, Process Exporter |

### 네트워크

| 네트워크 | 서비스 | 특성 |
|----------|--------|------|
| `ever_app_frontend` | Frontend, Nginx, Backend | 외부 접근 가능 |
| `ever_app_backend` | Backend, DB, Redis | **internal** (외부 인터넷 차단) |
| `ever_cicd` | Jenkins | 독립 (프로덕션에서 Nginx가 참여) |
| `ever_monitoring` | Prometheus, Grafana, Exporters | 독립 (프로덕션에서 Nginx가 참여) |

> **프로덕션에서 Nginx는 `app_frontend` + `monitoring` + `cicd` 3개 네트워크에 참여**합니다.
> Jenkins/Grafana 컨테이너에 Docker 네트워크로 직접 접근하여 리버스 프록시합니다.

---

## AI 에셋 파이프라인 (GPU — Colab A100 / 로컬 Masking)

현재 운영 경로는 두 가지다.

- 카탈로그 고정모델 파이프라인: `VTON FLUX → Trellis → UniRig → Masking`.
- 내부 `generate-3d` 파이프라인: `Trellis → UniRig → Masking`.

둘 다 서버 자체 GPU 없이 외부 GPU 서비스(Colab FastAPI+ngrok 또는 로컬 Masking FastAPI)를 호출한다.

| 스테이지 | 역할 | 입력 | 출력 | Colab 노트북 |
|----------|------|------|------|--------------|
| **VTON FLUX** | 서버 고정 모델 + 의류 사진으로 착장 전신 이미지 생성 | 고정 모델 이미지 + 의류 front 이미지 + 사이즈 차트 | 사이즈별 착장 이미지 (JPEG/PNG) | `colab/vton-flux/` |
| **Trellis** (TRELLIS.2 4B) | 이미지 -> 3D 메쉬 생성 | 카탈로그 경로: VTON 착장 이미지 / 내부 generate-3d 경로: garment front 또는 vton_fullbody | static textured GLB | `colab/trellis2/` |
| **UniRig** | 자동 리깅 (52-joint skeleton + skinning) | static GLB (Trellis 출력) | rigged GLB (JOINTS_0 + WEIGHTS_0) | `colab/unirig/` |
| **Masking** | 피부/배경 영역 제거 | rigged GLB (UniRig 출력) | masked rigged GLB (의류만 표시) | backend masking service |

```
고정 모델 + 의류 사진 또는 전처리된 착장 이미지
    |
    v
[VTON FLUX] dressed image 생성 (카탈로그 파이프라인 전용)
    |
    v
[Trellis] image -> 3D GLB (textured, static)
    |
    v
[UniRig] static GLB -> rigged GLB (52-joint humanoid skeleton)
    |
    v
[Masking] rigged GLB -> masked rigged GLB (clothing-only alpha)
    |
    v
[서버 업로드] -> CDN 배포 -> 브라우저 WebAR 런타임
```

> **참고**: 현재 기본 호출 방식은 FastAPI+ngrok HTTP task contract이며, Trellis/UniRig/Masking의 Gradio URL은 deprecated fallback이다.

---

## 0. 사전 준비 (공통)

### 필수 소프트웨어

```bash
docker --version          # 24.x 이상
docker compose version    # v2.x 이상
```

### 환경 변수 설정

```bash
# compose용 루트 .env는 수동 생성
vim .env

# backend 앱 설정은 예제 파일에서 시작 가능
cp backend/.env.example backend/.env
vim backend/.env
```

| 변수 | 설명 | 생성 방법 |
|------|------|-----------|
| `DB_PASSWORD` | PostgreSQL 비밀번호 | 직접 지정 |
| `SECRET_KEY` | Backend JWT/서명 키 | `openssl rand -hex 32` |
| `JENKINS_ADMIN_PASSWORD` | Jenkins 관리자 비밀번호 | 직접 지정 |
| `GRAFANA_PASSWORD` | Grafana 관리자 비밀번호 | 직접 지정 |
| `REDIS_PASSWORD` | Redis 인증 비밀번호 | 직접 지정 |
| `DOCKER_GID` | 호스트 docker 그룹 GID | `stat -c '%g' /var/run/docker.sock` |
| `HOST_PROJECT_DIR` | 호스트 프로젝트 경로 (DooD 배포용) | 기본값: `/home/ubuntu/ever` |

> `.env` 파일은 `.gitignore`에 포함되어 있으며 절대 커밋하지 않습니다.

> **환경 변수 파일 역할 구분**
> - 루트 `./.env`: Docker Compose가 읽는 배포/컨테이너 기동용 변수 (`DB_PASSWORD`, `REDIS_PASSWORD`, `SECRET_KEY` 등). 예제 파일은 없고 직접 만든다.
> - `backend/.env`: 개발/수동 운영용 FastAPI 앱 설정 파일. `backend/.env.example`을 복사해 시작할 수 있다.
> - Jenkins 기반 프로덕션 배포 경로는 이 파일을 자동 주입하지 않는다.

---

## 1. 개발 환경 (Development)

### 실행

```bash
docker compose -p ever-app up -d --build
```

> `docker-compose.yml` + `docker-compose.override.yml`이 **자동 병합**됩니다.
> CI/CD, 모니터링 없이 앱 코어만 기동됩니다.
> Backend는 `backend/Dockerfile`의 `dev` 타겟으로 빌드됩니다.

### 개발 환경 특징

| 항목 | 설정 |
|------|------|
| Nginx 설정 | `nginx/conf.d/dev.conf` — TLS 없음, Jenkins/Grafana 프록시 없음 |
| Frontend 빌드 | `frontend/Dockerfile` → `target: dev` (`next dev`) |
| Frontend 소스 마운트 | `./frontend:/app/frontend`, `./sdk:/app/sdk` |
| Frontend 변경 감지 | `WATCHPACK_POLLING=true`, `CHOKIDAR_USEPOLLING=1`, `CHOKIDAR_INTERVAL=1000` |
| Backend 빌드 | `backend/Dockerfile` → `target: dev` (uvicorn `--reload` 핫 리로드) |
| Backend 소스 마운트 | `./backend/app:/app/app` — 코드 수정 시 자동 반영 |
| Backend 환경 | `DEBUG=true`, CORS `localhost:3000` 허용 (Next.js 개발 서버) |
| DB 포트 | `127.0.0.1:5432` 로컬 노출 (DBeaver 등 직접 접속 가능) |
| Redis 포트 | `127.0.0.1:6379` 로컬 노출 (현재 앱 코드는 미사용) |

### 접속 정보

| 서비스 | URL / 주소 |
|--------|------------|
| Frontend | http://localhost |
| API | http://localhost/api/v1/ |
| DB 직접 접속 | `postgresql://ever:<DB_PASSWORD>@localhost:5432/ever_db` |
| Redis 직접 접속 | `redis://:<REDIS_PASSWORD>@localhost:6379/0` (운영/점검용) |

### 종료

```bash
docker compose -p ever-app down
```

---

## 2. 프로덕션 환경 (Production)

### 사전 준비

#### TLS 인증서

인증서는 와일드카드(`*.p.ssafy.io`)로 `/etc/letsencrypt/live/p.ssafy.io/`에 위치합니다.
`docker-compose.prod.yml`에서 `/etc/letsencrypt` 전체를 마운트합니다 (심볼릭 링크 해소를 위해 archive 포함).

### 실행

> **초회 기동 순서 중요**: 외부 네트워크 생성 → 앱 코어 → 모니터링/CI·CD

```bash
# 1) 외부 네트워크 선생성
docker network create --driver bridge ever_monitoring || true
docker network create --driver bridge ever_cicd || true

# 2) 앱 코어 (프로덕션)
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# 3) 모니터링 + CI/CD
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
```

> `override.yml`은 무시됩니다. 명시적으로 `prod.yml`만 병합합니다.
> Backend는 `backend/Dockerfile`의 `prod` 타겟으로 빌드됩니다.

### Nginx 설정 변경 시

프로덕션에서는 `prod.conf`가 Nginx 이미지에 베이킹된다. 설정 변경 시에는 Nginx 이미지를 다시 빌드하고 컨테이너를 재배포해야 한다:

```bash
docker build --target prod -t ever-nginx:latest ./nginx
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d nginx
```

> 개발 환경에서만 `nginx/conf.d/dev.conf`를 bind mount로 사용한다.

### 프로덕션 환경 특징

| 항목 | 설정 |
|------|------|
| Nginx 설정 | `nginx/conf.d/prod.conf` — **TLS 443** + HTTP→HTTPS 리다이렉트 |
| TLS 인증서 | `/etc/letsencrypt/live/p.ssafy.io/` (와일드카드) |
| 정적 에셋 캐시 | JS/CSS/이미지 `30d` + `immutable` |
| Backend 빌드 | `backend/Dockerfile` → `target: prod` (uvicorn `--workers 4`) |
| 리소스 제한 | Backend 2G, DB 4G, Redis 512M |
| DB/Redis 포트 | **외부 노출 없음** (internal 네트워크) |
| Jenkins 프록시 | `/jenkins/` → `ever-jenkins:8080` (cicd 네트워크 직접 접근) |
| Grafana 프록시 | `/grafana/` → `ever-grafana:3000` (monitoring 네트워크 직접 접근) |

### 접속 정보

| 서비스 | URL |
|--------|-----|
| Frontend | https://j14m104.p.ssafy.io |
| API | https://j14m104.p.ssafy.io/api/v1/ |
| Jenkins | https://j14m104.p.ssafy.io/jenkins/ |
| Grafana | https://j14m104.p.ssafy.io/grafana/ |

### 종료

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml down
docker compose -p ever-cicd -f docker-compose.cicd.yml down
docker compose -p ever-mon -f docker-compose.monitoring.yml down
```

---

## 3. CI/CD (Jenkins)

### 실행

```bash
# Jenkins 이미지 빌드 + 기동
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build

# 이미지만 재빌드 (플러그인 변경 또는 Dockerfile 수정 후)
docker compose -p ever-cicd -f docker-compose.cicd.yml build --no-cache
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
```

> 앱 코어와 독립된 `cicd` 네트워크에서 동작합니다.
> Built-in 노드(컨트롤러)에서 빌드를 직접 실행합니다 (`numExecutors: 2`).
> DooD (Docker-outside-of-Docker): 호스트 docker.sock을 공유하여 docker/compose 명령 실행.

### 구성

| 항목 | 상세 |
|------|------|
| 베이스 이미지 | `jenkins/jenkins:lts-jdk21` |
| 빌드 실행 | Built-in 노드에서 직접 실행 (`numExecutors: 2`, `label: ever`) |
| CSP | `DirectoryBrowserSupport.CSP` 활성화 — XSS 방지 |
| 플러그인 사전 설치 | `jenkins/plugins.txt` — 빌드 시 설치됨 |
| 설정 자동화 | JCasC `jenkins/casc/jenkins.yaml` — Setup Wizard 비활성화 |
| Docker 빌드 | 호스트 `docker.sock` 마운트 — DooD (docker-ce-cli + docker-compose-plugin) |
| 호스트 프로젝트 마운트 | `$HOST_PROJECT_DIR` → 동일 경로로 컨테이너에 마운트 (bind mount 경로 해석) |
| GitLab 연동 | SSAFY GitLab (`lab.ssafy.com`) + webhook |

### 사전 설치 플러그인

| 카테고리 | 플러그인 |
|----------|----------|
| 설정 자동화 | `configuration-as-code` |
| Git / SCM | `git`, `workflow-aggregator` |
| Pipeline | `pipeline-stage-view`, `pipeline-utility-steps` |
| Docker | `docker-workflow`, `docker-plugin` |
| 인증/보안 | `credentials`, `credentials-binding`, `ssh-agent` |
| GitLab | `gitlab-plugin`, `generic-webhook-trigger` |
| 유틸리티 | `timestamper`, `ws-cleanup`, `locale`, `antisamy-markup-formatter` |

### 접속 정보

| 서비스 | URL | 계정 |
|--------|-----|------|
| Jenkins (직접) | http://127.0.0.1:8080/jenkins/ | `admin` / `JENKINS_ADMIN_PASSWORD` |
| Jenkins (프록시) | https://j14m104.p.ssafy.io/jenkins/ | 동일 |

### 주의사항

- **DooD (Docker-outside-of-Docker)**: Jenkins 컨테이너가 호스트 Docker 데몬을 공유
  - Jenkins workspace는 named volume(`ever_jenkins_data`) 내부에 위치
  - 호스트 Docker 데몬은 named volume 내부 경로를 bind mount 소스로 사용 불가
  - 해결: 빌드 시 named volume 직접 마운트, 배포 시 `$HOST_PROJECT_DIR`에서 compose 실행
  - `HOST_PROJECT_DIR` 기본값: `/home/ubuntu/ever` (`.env`에서 변경 가능)
- **DOCKER_GID**: 반드시 `stat -c '%g' /var/run/docker.sock` 결과를 `.env`에 설정
- **GitLab API 토큰**: Jenkins Credentials에 `gitlab-api-token` ID로 수동 등록 필요
- **플러그인 업데이트 시**: 이미지 재빌드 + 기존 볼륨 삭제 필요
  ```bash
  docker compose -p ever-cicd -f docker-compose.cicd.yml down
  docker volume rm ever_jenkins_data
  docker compose -p ever-cicd -f docker-compose.cicd.yml build --no-cache
  docker compose -f docker-compose.cicd.yml --profile agent-build build jenkins-agent
  docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
  ```
- **JCasC 주의**: UI에서 수동 변경한 설정은 재기동 시 `jenkins.yaml`로 덮어써짐

### CI/CD 파이프라인 (Jenkinsfile)

프로젝트 루트의 `Jenkinsfile`이 파이프라인을 정의합니다.

#### 파이프라인 흐름도

```
GitLab Push / MR Merge
     │
     ▼
 Checkout → 변경 디렉토리 감지 (git diff)
     │
     ├── ever/frontend/ ─▶ 프론트엔드 이미지 재빌드 + 앱 코어 재배포
     │                 (Next.js standalone 서버 교체)
     │
     ├── ever/backend/ ──▶ docker build (prod 타겟) → 앱 코어 재배포
     │
     ├── ever/nginx/ ──▶ nginx 이미지 재빌드 + 앱 코어 재배포
     │
     ├── docker-compose* ▶ compose up -d (전체 재배포)
     │
     ├── monitoring/ ──▶ compose up -d (모니터링 스택)
     │
     └── jenkins/ ────▶ compose build (이미지만, 재시작은 수동)
     │
     ▼
 Health Check → Cleanup
```

#### 변경 감지 디렉토리

| 변경 디렉토리 | 트리거되는 작업 | 배포 방식 |
|---------------|----------------|-----------|
| `ever/frontend/` | 프론트엔드 이미지 재빌드 + 앱 재배포 | Jenkins가 코어 앱 재기동 |
| `ever/backend/` | Backend 이미지 재빌드 + 앱 재배포 | Jenkins가 코어 앱 재기동 |
| `ever/nginx/` | Nginx 이미지 재빌드 + 앱 재배포 | Jenkins가 코어 앱 재기동 |
| `docker-compose*` | Compose 설정 변경 | `docker compose up -d` |
| `monitoring/` | 모니터링 스택 재배포 | `docker compose up -d` |
| `jenkins/` | Jenkins 이미지 재빌드 | `docker compose build` (수동 재시작) |

#### `--build` 를 안 붙이는 이유

```
 일반적인 방법 (개발 환경):
   docker compose up -d --build    ← Compose가 Dockerfile을 읽고 이미지 빌드

 Jenkins 파이프라인 방법 (프로덕션):
   1) docker build --target prod --tag ever-backend:latest ./backend
   2) docker compose up -d         ← 이미 빌드된 이미지를 그대로 사용
```

Jenkins에서 `docker build`로 이미지를 **사전 빌드**하면, 로컬 Docker에 해당 이미지가 이미 존재합니다.
`docker compose up -d`는 `image:` 또는 `build:` 설정에 매칭되는 로컬 이미지가 있으면 그것을 사용합니다.

`--build`를 붙이면:
- Compose가 Dockerfile을 다시 읽고 **이미지를 중복 빌드**합니다
- Jenkins에서 이미 빌드한 이미지가 무시됩니다
- 빌드 캐시 효율이 떨어지고 **배포 시간이 불필요하게 증가**합니다

따라서 **이미지 빌드는 Jenkins 파이프라인 단계에서 완료**하고,
Compose는 **이미지 → 컨테이너 생성**만 담당하는 것이 올바른 분리입니다.

### 파이프라인 테스트

`tests/` 디렉토리에 스테이지별 트리거 파일이 있습니다. 파일을 수정하고 push하면 해당 스테이지만 트리거됩니다.

```
tests/
├── frontend/trigger.txt    → Build Frontend
├── backend/trigger.txt     → Build Backend + Deploy App + Health Check
├── nginx/trigger.txt       → Build Nginx + Deploy App
├── monitoring/trigger.txt  → Deploy Monitoring
├── jenkins/trigger.txt     → Build Jenkins
└── compose/trigger.txt     → Deploy App (전체 재배포)
```

```bash
# 예: 백엔드 파이프라인만 테스트
echo "$(date)" >> tests/backend/trigger.txt
git add tests/backend/ && git commit -m "test: backend pipeline" && git push

# 예: Nginx 재배포 테스트
echo "$(date)" >> tests/nginx/trigger.txt
git add tests/nginx/ && git commit -m "test: nginx pipeline" && git push
```

> Jenkinsfile이 `tests/<항목>/` 변경도 감지하도록 설정되어 있습니다.

### 종료

```bash
docker compose -p ever-cicd -f docker-compose.cicd.yml down
```

---

## 4. 모니터링 (Prometheus + Grafana + Node Exporter + Process Exporter)

### 실행

```bash
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
```

> 독립된 `monitoring` 네트워크에서 동작합니다.

### 구성

| 서비스 | 버전 | 역할 |
|--------|------|------|
| Prometheus | v2.48.0 | 메트릭 수집, **15일 보존** |
| Node Exporter | v1.7.0 | 호스트 하드웨어/OS 메트릭 (CPU, 메모리, 디스크, 네트워크) |
| Process Exporter | v0.8.7 | 프로세스별 리소스 메트릭 (CPU, 메모리, FD, 스레드) |
| Grafana | v10.2.0 | 대시보드 시각화 |

### Prometheus 스크랩 대상

| Job | 타겟 | 경로 | 주기 |
|-----|------|------|------|
| `prometheus` | `localhost:9090` | `/metrics` | 15s |
| `fastapi` | `host.docker.internal:8000` | `/api/v1/metrics` | 10s |
| `node-exporter` | `node-exporter:9100` | `/metrics` | 15s |
| `process-exporter` | `process-exporter:9256` | `/metrics` | 15s |

> FastAPI 앱에 `prometheus-fastapi-instrumentator` 또는 커스텀 `/api/v1/metrics` 엔드포인트가 필요합니다.
>
> `host.docker.internal`로 호스트 네트워크를 경유하여 메트릭을 수집합니다.
>
> Node Exporter는 호스트의 `/proc`, `/sys`, `/`를 마운트하여 OS 레벨 메트릭을 수집합니다.
>
> Process Exporter는 `monitoring/process_exporter/config.yml`에 정의된 프로세스를 감시합니다.

### Grafana 자동 프로비저닝

| 항목 | 설정 |
|------|------|
| 데이터소스 | Prometheus (`http://prometheus:9090`) — 자동 등록 |
| 대시보드 | `monitoring/grafana/dashboards/ever-overview.json` — 자동 로드 |
| UI 수정 | 불가 (`allowUiUpdates: false`, 파일 기반 관리) |

### 기본 대시보드 패널 (E-VER v2 - Backend Overview)

| 패널 | 타입 | 메트릭 |
|------|------|--------|
| Request Rate (req/s) | timeseries | `rate(http_requests_total[5m])` |
| Response Latency (p50/p95/p99) | timeseries | `histogram_quantile(...)` |
| Error Rate (5xx) | stat | 5xx 비율 (1% 경고 / 5% 위험) |
| Active Requests | stat | `http_requests_in_progress` (50 경고 / 100 위험) |
| Request Duration Heatmap | heatmap | 응답시간 분포 |
| Top 10 Slowest Endpoints | table | 평균 응답시간 기준 |
| Requests by Status Code | piechart | 상태코드별 비율 |

### 접속 정보

| 서비스 | URL | 계정 |
|--------|-----|------|
| Grafana (직접) | http://127.0.0.1:3000/grafana/ | `admin` / `GRAFANA_PASSWORD` |
| Grafana (프록시) | https://j14m104.p.ssafy.io/grafana/ | 동일 |

### 종료

```bash
docker compose -p ever-mon -f docker-compose.monitoring.yml down
```

---

## 5. 전체 프로덕션 스택 (한번에 기동)

> **기동 순서 중요**: 모니터링/CI·CD 네트워크가 먼저 존재해야 Nginx가 참여 가능

```bash
# 1) 환경 변수 설정
vim .env
cp backend/.env.example backend/.env
vim backend/.env

# 2) 모니터링 (Nginx가 참여할 monitoring 네트워크 생성)
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d

# 3) CI/CD (Nginx가 참여할 cicd 네트워크 생성)
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build

# 4) 앱 코어 (프로덕션) — 반드시 마지막
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

### 전체 종료

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml down
docker compose -p ever-cicd -f docker-compose.cicd.yml down
docker compose -p ever-mon -f docker-compose.monitoring.yml down
```

---

## 6. 볼륨 관리

| 볼륨 | 용도 | 초기화 |
|------|------|--------|
| `pg_data` | PostgreSQL 데이터 | `docker volume rm ever-app_pg_data` |
| `redis_data` | Redis 스냅샷 | `docker volume rm ever-app_redis_data` |
| `ever_jenkins_data` | Jenkins 홈 (플러그인, 작업, 히스토리) | 삭제 시 ref/에서 재복사 |
| `ever_prometheus_data` | 시계열 데이터 (15일 보존) | `docker volume rm ever_prometheus_data` |
| `ever_grafana_data` | Grafana 내부 DB, 사용자 설정 | `docker volume rm ever_grafana_data` |

---

## 7. 파일 구조

```
S14P21M104/
├── .env                                 # compose용 로컬 환경 변수 (수동 생성)
├── docker-compose.yml                   # 앱 코어 (공통 베이스)
├── docker-compose.override.yml          # 개발 환경 오버라이드 (자동 병합)
├── docker-compose.prod.yml              # 프로덕션 오버라이드
├── docker-compose.cicd.yml              # Jenkins CI/CD (독립)
├── docker-compose.monitoring.yml        # Prometheus + Grafana (독립)
├── Jenkinsfile                          # CI/CD 파이프라인 (변경 감지 + 사전 빌드)
│
├── frontend/
│   ├── package.json                     # Next.js 의존성
│   ├── next.config.ts                   # Next.js 설정 (standalone, API rewrites)
│   └── app/
│       ├── layout.tsx                   # 루트 레이아웃
│       ├── page.tsx                     # 메인 페이지
│       └── globals.css                  # 전역 스타일
│
├── backend/
│   ├── .env.example                     # backend 앱 설정 템플릿
│   ├── Dockerfile                       # 멀티스테이지 빌드 (dev / prod 타겟)
│   ├── requirements.txt                 # Python 의존성 (fastapi, uvicorn)
│   └── app/
│       └── main.py                      # FastAPI 엔트리포인트
│
├── nginx/
│   └── conf.d/
│       ├── dev.conf                     # 개발: TLS 없음, 프록시 없음
│       └── prod.conf                    # 프로덕션: TLS + Jenkins/Grafana 프록시
│
├── jenkins/
│   ├── Dockerfile                       # Jenkins 컨트롤러 이미지 (플러그인 + Docker CLI)
│   ├── Dockerfile.agent                 # Jenkins 빌드 에이전트 이미지 (Docker CLI + Compose)
│   ├── plugins.txt                      # 사전 설치 플러그인 목록
│   └── casc/
│       └── jenkins.yaml                 # JCasC 설정 (Docker Cloud + 보안)
│
├── monitoring/
│   ├── prometheus/
│   │   └── prometheus.yml               # 스크랩 설정
│   ├── process_exporter/
│   │   └── config.yml                   # 모니터링 대상 프로세스 패턴
│   └── grafana/
│       ├── dashboards/
│       │   └── ever-overview.json    # 기본 대시보드
│       └── provisioning/
│           ├── datasources/
│           │   └── datasource.yml       # Prometheus 데이터소스 자동 등록
│           └── dashboards/
│               └── dashboard.yml        # 대시보드 파일 프로바이더 설정
│
└── tests/                               # 파이프라인 스테이지별 테스트 트리거
    ├── frontend/trigger.txt
    ├── backend/trigger.txt
    ├── nginx/trigger.txt
    ├── monitoring/trigger.txt
    ├── jenkins/trigger.txt
    └── compose/trigger.txt
```

---

## 8. Quick Reference

```bash
# ── 프로덕션 기동 (순서 중요) ──
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# ── 프로덕션 종료 ──
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml down
docker compose -p ever-cicd -f docker-compose.cicd.yml down
docker compose -p ever-mon -f docker-compose.monitoring.yml down

# ── 개발 ──
docker compose -p ever-app up -d --build
docker compose -p ever-app down

# ── Nginx 설정 변경 후 ──
docker build --target prod -t ever-nginx:latest ./nginx && docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d nginx

# ── Jenkins 이미지 재빌드 (플러그인 변경 시) ──
docker compose -p ever-cicd -f docker-compose.cicd.yml build --no-cache

# ── 로그 확인 ──
docker logs ever-backend -f
docker logs ever-nginx -f
docker logs ever-jenkins -f
docker logs ever-prometheus -f
docker logs ever-grafana -f

# ── 상태 확인 ──
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```
