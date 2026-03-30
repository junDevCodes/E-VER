# 01. System Overview

이 문서는 E-VER 프로젝트 전체 구조를 한 번에 이해하기 위한 개요 문서다. 실제 기동 단위, 서비스 역할, 네트워크, 포트, 파일 경로, 데이터 흐름을 정리한다.

---

## 1. 프로젝트 목적과 현재 범위

E-VER는 AR 가상 피팅 플랫폼이다. 저장소 기준 현재 구현 범위는 크게 네 가지다.

1. 업체/사용자용 웹 애플리케이션
2. 의류 이미지 업로드, 카탈로그 관리, 3D 생성 요청 API
3. 외부 GPU 서비스(Trellis/UniRig/VTON/Masking) 연동
4. 운영 인프라(Nginx, Monitoring, Jenkins)

즉 이 프로젝트는 단순 프론트엔드 앱이 아니라, 웹 앱 + 비동기 3D 파이프라인 + 운영 자동화가 결합된 구조다.

---

## 2. 실제 서비스 구성

아래 표는 실제 코드/Compose 기준 구성이다.

| 영역 | 서비스 | 실제 버전/구성 | 검증 파일 |
| --- | --- | --- | --- |
| Frontend | Next.js app | Next 16.1.6, React 19.2.3, TypeScript 5.9.3 | `ever/frontend/package.json` |
| Backend | FastAPI app | FastAPI 0.115.0, Python 3.11, SQLAlchemy async 2.0.36 | `ever/backend/requirements.txt`, `ever/backend/Dockerfile` |
| Reverse Proxy | Nginx | `nginx:1.25-alpine` 기반 dev/prod 이미지 | `ever/nginx/Dockerfile` |
| DB | PostgreSQL | `postgres:16-alpine` | `ever/docker-compose.yml` |
| Cache/Reserved infra | Redis | `redis:7-alpine` | `ever/docker-compose.yml` |
| SDK | `@ssafy-mhk/e-ver` | 1.0.8, Vite library build | `ever/sdk/package.json` |
| Monitoring | Prometheus | 2.48.0 | `ever/docker-compose.monitoring.yml` |
| Monitoring | Grafana | 10.2.1 | `ever/docker-compose.monitoring.yml` |
| Monitoring | Exporters | node/process/postgres/redis exporters | `ever/docker-compose.monitoring.yml` |
| CI/CD | Jenkins | `jenkins/jenkins:lts-jdk21` + Docker CLI/Compose | `ever/jenkins/Dockerfile` |

---

## 3. 최상위 실행 구조

이 프로젝트는 하나의 Compose 파일로 다 올리는 구조가 아니라, 용도가 다른 3개 Compose 프로젝트로 분리되어 있다.

| Compose 프로젝트 | 역할 | 사용하는 파일 |
| --- | --- | --- |
| `ever-app` | 메인 애플리케이션 | `docker-compose.yml` + 개발은 `docker-compose.override.yml`, 운영은 `docker-compose.prod.yml` |
| `ever-mon` | 모니터링 | `docker-compose.monitoring.yml` |
| `ever-cicd` | Jenkins | `docker-compose.cicd.yml` |

운영에서 이 3개는 서로 다른 lifecycle을 가진다.

- 앱 코어는 자주 재배포된다.
- 모니터링은 상대적으로 독립적이다.
- Jenkins는 더 드물게 바뀐다.

이 분리 구조는 `ever/Jenkinsfile`의 변경 감지 전략과도 맞물린다.

---

## 4. 런타임 아키텍처

### 4.1 서비스 연결 그림

```text
Client Browser
  -> Nginx
     -> Frontend (Next.js)
     -> Backend (FastAPI)
     -> Jenkins (/jenkins/)
     -> Grafana (/grafana/)

Backend
  -> PostgreSQL
  -> Redis
  -> Trellis API
  -> UniRig API
  -> Masking API
  -> VTON FLUX API

Prometheus
  -> Backend metrics
  -> node-exporter
  -> process-exporter
  -> postgres-exporter
  -> redis-exporter
```

### 4.2 서비스별 역할

| 서비스 | 역할 |
| --- | --- |
| `frontend` | 화면 렌더링, 업체 UI, WebAR UI, backend API 호출 |
| `nginx` | 단일 진입점, 정적 파일 서빙, backend/frontend/Jenkins/Grafana 리버스 프록시 |
| `backend` | 인증, 사용자/업체 도메인 API, 3D 파이프라인 orchestration |
| `db` | 정규 데이터 저장 |
| `redis` | 현재는 런타임 필수는 아니지만 인프라 컴포넌트로 유지 |
| `prometheus` | 메트릭 수집 |
| `grafana` | 시각화 |
| `jenkins` | GitLab webhook 기반 CI/CD |

---

## 5. 저장소 구조

실제 서비스 루트는 `ever/`다.

```text
ever/
  backend/
  frontend/
  nginx/
  monitoring/
  jenkins/
  sdk/
  colab/
  data/
  docker-compose.yml
  docker-compose.override.yml
  docker-compose.prod.yml
  docker-compose.monitoring.yml
  docker-compose.cicd.yml
  docker-compose.e2e.yml
  docker-compose.internal.yml
  Jenkinsfile
```

### 5.1 주요 디렉터리 설명

| 경로 | 내용 |
| --- | --- |
| `ever/backend/` | FastAPI API 서버, DB 모델, pipeline orchestration |
| `ever/frontend/` | Next.js 프론트엔드 |
| `ever/nginx/` | dev/prod Nginx 이미지와 설정 |
| `ever/monitoring/` | Prometheus, Grafana, process exporter 설정 |
| `ever/jenkins/` | Jenkins Dockerfile, plugin list, JCasC |
| `ever/sdk/` | 가상 피팅 SDK 소스와 tarball |
| `ever/colab/` | Trellis, UniRig, VTON FLUX 노트북 |
| `ever/data/` | 런타임 생성 파일 bind mount 루트 |

---

## 6. 네트워크 구조

### 6.1 앱 코어 네트워크

| Compose 네트워크 키 | 실제 Docker 네트워크명 | 특성 |
| --- | --- | --- |
| `app_frontend` | `ever_app_frontend` | bridge |
| `app_backend` | `ever_app_backend` | bridge + `internal: true` |

서비스 연결:

- `frontend`: `ever_app_frontend`
- `nginx`: `ever_app_frontend`
- `backend`: `ever_app_frontend`, `ever_app_backend`
- `db`: `ever_app_backend`
- `redis`: `ever_app_backend`

### 6.2 외부 네트워크

| 네트워크명 | 용도 | 비고 |
| --- | --- | --- |
| `ever_monitoring` | monitoring stack + 운영 nginx 연결 | external 네트워크 |
| `ever_cicd` | Jenkins + 운영 nginx 연결 | external 네트워크 |

운영 Nginx는 아래 3개 네트워크를 동시에 물고 있다.

- `ever_app_frontend`
- `ever_monitoring`
- `ever_cicd`

즉 운영 Nginx가 다른 Compose 프로젝트 컨테이너를 컨테이너 이름으로 직접 프록시한다.

---

## 7. 포트 구조

### 7.1 개발 환경 포트

| 서비스 | 포트 |
| --- | --- |
| Nginx | `127.0.0.1:80:80` |
| PostgreSQL | `127.0.0.1:5432:5432` |
| Redis | `127.0.0.1:6379:6379` |

### 7.2 운영 환경 포트

| 서비스 | 포트 |
| --- | --- |
| Nginx | `80:80`, `443:443` |
| Grafana 직접 접속 | `127.0.0.1:3000:3000` |
| Jenkins 직접 접속 | `127.0.0.1:8080:8080`, `127.0.0.1:50000:50000` |

backend/db/redis는 운영에서 직접 외부로 노출하지 않는다.

---

## 8. 볼륨과 파일 지속성

### 8.1 named volume

| 볼륨 | 용도 |
| --- | --- |
| `pg_data` | PostgreSQL 데이터 |
| `redis_data` | Redis 데이터 |
| `frontend_node_modules` | 개발 중 frontend 의존성 캐시 |
| `ever_prometheus_data` | Prometheus TSDB |
| `ever_grafana_data` | Grafana DB/플러그인 |
| `ever_jenkins_data` | Jenkins 홈 |

### 8.2 bind mount

| 경로 | 마운트 대상 | 용도 |
| --- | --- | --- |
| `./data:/data` | backend | 업로드, GLB, 카탈로그 생성 산출물 저장 |
| `./data:/data:ro` | nginx | backend가 만든 정적 파일 서빙 |
| `/etc/letsencrypt:/etc/letsencrypt:ro` | nginx(prod) | TLS 인증서 |
| `/var/run/docker.sock:/var/run/docker.sock` | jenkins | DooD |
| `${HOST_PROJECT_DIR}:${HOST_PROJECT_DIR}` | jenkins | 운영 대상 compose 경로 공유 |

### 8.3 `ever/data/` 실제 구조

검증 시점 실제 디렉터리는 다음과 같다.

```text
ever/data/
  uploads/
  assets/
    body-presets/
    catalog-generated/
    garments/
    glb/
    models/
    rigged/
    thumbnails/
  internal-lab/
    jobs/
```

이 경로는 backend의 `app/core/config.py`와 nginx static alias 설정이 함께 의존한다.

---

## 9. 도메인과 TLS

운영 기준 도메인은 `j14m104.p.ssafy.io`다.

실제 운영 Nginx 설정은 다음을 사용한다.

- 인증서: `/etc/letsencrypt/live/p.ssafy.io/fullchain.pem`
- 개인키: `/etc/letsencrypt/live/p.ssafy.io/privkey.pem`
- TLS: `TLSv1.3` only

운영 포트 80은 443으로 리다이렉트된다.

---

## 10. 주요 데이터 흐름

### 10.1 일반 웹 요청

```text
Browser -> Nginx -> Frontend or Backend
```

### 10.2 내부 generate-3d 경로

```text
업체/내부 사용자가 의류 이미지 업로드
  -> Backend
  -> Trellis (이미지 -> static GLB)
  -> UniRig (static GLB -> rigged GLB)
  -> Masking (rigged GLB -> clothing-only GLB)
  -> /data/assets/rigged 또는 관련 경로 저장
  -> Nginx가 정적 파일 서빙
```

### 10.3 카탈로그 고정모델 파이프라인 경로

```text
고정 모델 이미지 + 의류 front 이미지 + size 데이터
  -> VTON FLUX analyze/generate
  -> size별 착장 이미지 생성
  -> size별 Trellis
  -> size별 UniRig
  -> size별 Masking
  -> garment_generated_artifacts에 산출물 기록
```

### 10.4 모니터링 데이터 흐름

```text
backend / exporters / host metrics
  -> Prometheus scrape
  -> Grafana dashboard
```

### 10.5 CI/CD 데이터 흐름

```text
GitLab push
  -> Jenkins webhook/pipeline
  -> 변경 파일 감지
  -> 변경된 이미지 build
  -> HOST_PROJECT_DIR에 compose/env 배치
  -> 운영 docker compose up -d
  -> health check
  -> 실패 시 rollback
```

---

## 11. 앱 코어와 외부 GPU 계층의 분리 이해

인수인계 시 가장 중요한 개념은 앱 코어와 AI 파이프라인을 분리해서 이해하는 것이다.

### 11.1 앱 코어만으로 가능한 것

- 웹 서버 기동
- 사용자/브랜드/의류 CRUD
- 인증
- 프론트/백엔드 개발
- DB/모니터링/Jenkins 구성

### 11.2 외부 GPU 서비스가 있어야 가능한 것

- 이미지 기반 3D 생성
- 자동 리깅
- 마스킹 GLB 생성
- VTON 기반 카탈로그 full pipeline

즉 처음 포팅할 때는 앱 코어부터 성공시키고, 이후 외부 GPU 서비스 연결을 단계적으로 붙여야 한다.

---

## 12. 이 문서 다음에 읽을 것

- 환경 준비와 토큰/비밀값: `02-prerequisites-and-secrets.md`
- 로컬 개발 환경 재현: `03-local-development.md`
