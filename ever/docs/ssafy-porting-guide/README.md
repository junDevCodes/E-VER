# E-VER SSAFY 포팅 가이드

작성 기준: 2026-03-30

이 폴더는 E-VER 프로젝트의 공식 포팅 가이드 묶음이다. 모든 문서는 `ever/` 하위 실제 소스 코드, Compose 파일, Jenkinsfile, Colab 노트북, backend 서비스 코드, monitoring 설정을 직접 읽고 검증한 뒤 작성했다.

가이드 원칙은 단순하다.

1. 설명보다 코드가 우선이다.
2. 기존 문서보다 실제 구현이 우선이다.
3. 로컬 개발 환경 구축부터 운영 배포, 장애 대응, 인수인계 체크리스트까지 한 번에 따라갈 수 있어야 한다.

---

## 1. 문서 읽는 순서

처음 인수인계받은 사람은 아래 순서대로 읽는 것을 권장한다.

1. `01-system-overview.md`
2. `02-prerequisites-and-secrets.md`
3. `03-local-development.md`
4. `04-backend-porting.md`
5. `05-frontend-sdk-porting.md`
6. `06-ai-pipeline-porting.md`
7. `07-monitoring-nginx-cicd.md`
8. `08-production-deployment.md`
9. `09-troubleshooting-and-known-mismatches.md`
10. 필요 시 `10-command-reference.md`, `11-verified-file-index.md`

---

## 2. 문서 구성

| 파일 | 목적 |
| --- | --- |
| `01-system-overview.md` | 시스템 전체 구조, 서비스 구성, 네트워크/포트/볼륨, 데이터 흐름 |
| `02-prerequisites-and-secrets.md` | 필수 소프트웨어, 계정, 토큰, 환경변수 파일 체계 |
| `03-local-development.md` | Docker Compose 기반 개발 환경 구축, 네이티브 실행, E2E 실행 |
| `04-backend-porting.md` | FastAPI, DB, Alembic, 백그라운드 파이프라인, 내부 API |
| `05-frontend-sdk-porting.md` | Next.js, SDK tarball 연동, 환경변수, 테스트/빌드 포인트 |
| `06-ai-pipeline-porting.md` | Trellis/UniRig/Masking/VTON FLUX 포팅과 실제 계약 차이 |
| `07-monitoring-nginx-cicd.md` | Nginx, Prometheus, Grafana, Jenkins, JCasC, Jenkinsfile |
| `08-production-deployment.md` | 운영 서버 초기 세팅, 수동 배포, Jenkins 배포, 백업/복구 |
| `09-troubleshooting-and-known-mismatches.md` | 장애 대응, 문서-코드 불일치, 인수인계 리스크 |
| `10-command-reference.md` | 자주 쓰는 명령 모음 |
| `11-verified-file-index.md` | 본 가이드 작성에 실제로 검증한 파일 목록 |

---

## 3. 빠른 시작

### 3.1 로컬 개발 환경 최소 절차

```bash
cd ever
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 루트 .env는 직접 작성
cat > .env <<'EOF'
DB_PASSWORD=dev_password
REDIS_PASSWORD=dev_redis_password
SECRET_KEY=dev-secret-key-not-for-production
EOF

docker compose -p ever-app up -d --build
```

접속:

- `http://localhost`
- `http://localhost/api/v1/health`

### 3.2 운영 초기 세팅 최소 절차

```bash
cd ever

docker network create --driver bridge ever_monitoring || true
docker network create --driver bridge ever_cicd || true

docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build
```

운영 주소:

- `https://j14m104.p.ssafy.io`
- `https://j14m104.p.ssafy.io/api/v1/`
- `https://j14m104.p.ssafy.io/jenkins/`
- `https://j14m104.p.ssafy.io/grafana/`

---

## 4. 이 프로젝트에서 가장 먼저 알아야 하는 핵심 사실

### 4.1 앱 코어는 Docker Compose 기반 5개 서비스다

- frontend
- nginx
- backend
- db
- redis

### 4.2 운영은 앱/모니터링/CI-CD 3개 Compose 프로젝트로 분리된다

- `ever-app`
- `ever-mon`
- `ever-cicd`

### 4.3 backend는 startup 시 `create_all()`을 실행한다

즉 신규 DB에서 backend를 먼저 띄운 뒤 `alembic upgrade head`를 실행하면 중복 테이블 문제가 날 수 있다. 포팅 시 이 점을 반드시 이해해야 한다.

### 4.4 Redis는 compose에는 포함되지만 현재 backend 런타임 필수 의존성은 아니다

Redis 컨테이너는 뜨지만, 실제 backend Python 코드와 dependency에는 Redis 사용이 없다. 다만 compose interpolation 단계에서는 `REDIS_PASSWORD`를 여전히 요구한다.

### 4.5 frontend는 SDK를 registry가 아니라 로컬 tarball로 받는다

`ever/frontend/package.json`은 아래 의존성을 사용한다.

```json
"@ssafy-mhk/e-ver": "file:../sdk/.tarballs/ssafy-mhk-e-ver-1.0.8.tgz"
```

즉 `ever/sdk/.tarballs/ssafy-mhk-e-ver-1.0.8.tgz`가 없으면 설치/빌드가 깨진다.

### 4.6 AI 파이프라인은 서버 내부가 아니라 외부 GPU 서비스 의존이다

- Trellis: Colab A100
- UniRig: Colab A100
- VTON FLUX: Colab A100
- Masking: 로컬 GPU 서버

backend는 이 서비스들을 HTTP task contract로 호출한다.

### 4.7 현재 저장소에는 하드코딩된 ngrok 토큰과 API key가 있다

기업 제출/실운영 전에 반드시 회전하거나 Secret 관리 체계로 이전해야 한다.

---

## 5. 권장 인수인계 방식

팀 차원에서 새 개발자에게 아래 순서로 넘기는 것이 가장 안전하다.

1. 앱 코어만 Docker Compose로 먼저 기동시켜 개발 환경을 재현한다.
2. backend/DB/파일 경로 구조를 이해시킨다.
3. frontend + SDK tarball 구조를 이해시킨다.
4. 모니터링과 Jenkins를 붙인다.
5. 마지막으로 Colab/로컬 GPU 파이프라인을 재현한다.

AI 파이프라인까지 한 번에 붙이려고 하면 대부분 토큰, HF gated model, ngrok reserved domain, GPU 런타임 조건에서 막힌다. 앱 코어와 외부 GPU 계층을 분리해서 포팅하는 것이 가장 안전하다.

---

## 6. 관련 상위 문서

현재 저장소에는 이 폴더 외에도 다음 문서가 존재한다.

- `ever/docs/README.md`
- `ever/SETUP_GUIDE.md`
- `ever/docs/05-jenkins-cicd.md`

다만 이 폴더가 가장 최신의 코드 검증 기반 포팅 문서다. 충돌 시 이 폴더 문서와 실제 코드를 우선한다.
