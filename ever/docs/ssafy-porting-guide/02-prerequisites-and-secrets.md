# 02. Prerequisites and Secrets

이 문서는 E-VER를 실제로 포팅하기 전에 반드시 준비해야 하는 개발 도구, 계정, 환경변수, 인증서, 토큰을 정리한다.

---

## 1. 필수 소프트웨어

### 1.1 공통 필수

| 항목 | 권장 버전/조건 | 이유 |
| --- | --- | --- |
| Docker Engine | 24.x 이상 | Compose v2, buildx, multi-stage 이미지 빌드 |
| Docker Compose | v2.x | 모든 배포/개발 명령이 Compose 기반 |
| Git | 최신 | 소스 checkout |
| Git LFS | 필수 | Jenkinsfile이 `git lfs pull`을 강제 |

### 1.2 로컬 네이티브 실행 시 추가

| 항목 | 권장 버전 | 사용 위치 |
| --- | --- | --- |
| Python | 3.11 | backend 로컬 실행 |
| Node.js | 20 계열 | frontend/sdk 로컬 실행 |
| Corepack | 활성화 필요 | pnpm 버전 고정 |
| pnpm | 9.15.9 | frontend packageManager 값 |

### 1.3 GPU 서비스 포팅 시 추가

| 항목 | 용도 |
| --- | --- |
| Google Colab A100 런타임 | Trellis / UniRig / VTON FLUX |
| 로컬 NVIDIA GPU | Masking |
| ngrok 계정 + reserved domain | 외부 공개 endpoint |
| HuggingFace 계정 + HF_TOKEN | gated model 다운로드 |

---

## 2. 서버/장비 요구사항

### 2.1 앱 서버

실제 compose 기준 서버 역할은 다음과 같다.

- frontend, nginx, backend, db, redis
- 선택적으로 monitoring stack
- 선택적으로 Jenkins

운영 서버는 Linux를 권장한다. 이유는 다음과 같다.

1. Jenkins Dockerfile/agent image가 Debian 계열 기준 명령을 사용한다.
2. `HOST_PROJECT_DIR=/home/ubuntu/ever` 같은 Linux 경로를 전제로 문서와 Jenkinsfile이 작성되어 있다.
3. `/etc/letsencrypt`, `/var/run/docker.sock`, `/proc`, `/sys` 같은 Linux host path bind mount가 monitoring/Jenkins에 직접 사용된다.

### 2.2 GPU 런타임 요구사항

| 서비스 | 권장 런타임 | 최소/권장 GPU |
| --- | --- | --- |
| Trellis | Colab runtime 2025.07, Python 3.11 | A100 40GB 권장, 24GB 이상 필요 |
| UniRig | Colab runtime 2025.07, Python 3.11 | A100 권장 |
| VTON FLUX | Colab A100 | 25~30GB VRAM 필요 |
| Masking | 로컬 Python + torch CUDA | RTX 4050 6GB 동작 이력 존재 |

---

## 3. 필수 계정/비밀값 준비 목록

### 3.1 앱/인프라 관련

| 항목 | 설명 |
| --- | --- |
| `DB_PASSWORD` | PostgreSQL 비밀번호 |
| `REDIS_PASSWORD` | Redis 인증 비밀번호 |
| `SECRET_KEY` | FastAPI JWT/서명용 키 |
| `JENKINS_ADMIN_PASSWORD` | Jenkins 관리자 비밀번호 |
| `GRAFANA_PASSWORD` | Grafana 관리자 비밀번호 |
| `DOCKER_GID` | 호스트 docker.sock 그룹 GID |
| `HOST_PROJECT_DIR` | 운영 서버의 실제 프로젝트 경로 |

### 3.2 인증/메일 관련

| 항목 | 설명 |
| --- | --- |
| Gmail SMTP 계정 | 회원가입/인증 메일 발송 |
| Gmail App Password | SMTP 비밀번호 |
| Google OAuth Client ID | Google 로그인 |
| Google OAuth Client Secret | Google 로그인 |

### 3.3 GPU/모델 관련

| 항목 | 설명 |
| --- | --- |
| `HF_TOKEN` | HuggingFace gated model 접근 |
| ngrok auth token | 노트북/마스킹 서버의 외부 공개용 |
| ngrok reserved domain | 고정 URL 유지 |
| Trellis API URL / KEY | backend 연동용 |
| UniRig API URL / KEY | backend 연동용 |
| Masking API URL / KEY | backend 연동용 |
| VTON FLUX API URL / KEY | backend 연동용 |

### 3.4 TLS 관련

| 항목 | 설명 |
| --- | --- |
| `/etc/letsencrypt/live/p.ssafy.io/fullchain.pem` | 운영 인증서 체인 |
| `/etc/letsencrypt/live/p.ssafy.io/privkey.pem` | 운영 개인키 |

---

## 4. 환경변수 파일 체계

이 프로젝트는 3종류의 환경변수 파일을 사용한다.

| 파일 | 용도 | 누가 읽는가 |
| --- | --- | --- |
| `ever/.env` | Docker Compose 변수 치환 | Docker Compose |
| `ever/backend/.env` | backend 앱 설정 | Pydantic Settings |
| `ever/frontend/.env`, `.env.local` | frontend build/runtime 설정 | Next.js |

이 세 파일은 역할이 다르므로 혼동하면 안 된다.

---

## 5. 루트 `ever/.env`

### 5.1 현재 저장소 상태

검증 시점 저장소의 실제 `ever/.env`는 다음 3개만 포함한다.

```dotenv
DB_PASSWORD=dev_password
REDIS_PASSWORD=dev_redis_password
SECRET_KEY=dev-secret-key-not-for-production
```

즉 예제라기보다 로컬 개발용 샘플에 가깝다.

### 5.2 운영 시 반드시 추가할 값

```dotenv
DB_PASSWORD=<strong-db-password>
REDIS_PASSWORD=<strong-redis-password>
SECRET_KEY=<32-byte-random-or-long-secret>
JENKINS_ADMIN_PASSWORD=<jenkins-admin-password>
GRAFANA_PASSWORD=<grafana-admin-password>
DOCKER_GID=<host-docker-group-gid>
HOST_PROJECT_DIR=/home/ubuntu/ever
```

### 5.3 생성 방법

```bash
openssl rand -hex 32
stat -c '%g' /var/run/docker.sock
```

### 5.4 왜 루트 `.env`가 중요한가

Compose에서 아래 항목이 직접 참조된다.

- PostgreSQL password
- Redis password
- backend의 `DATABASE_URL`
- backend의 `SECRET_KEY`
- postgres-exporter DSN
- Jenkins/Grafana 운영 비밀번호 기본값

특히 `REDIS_PASSWORD`는 `${REDIS_PASSWORD:?REDIS_PASSWORD must be set}`로 강제되어 비워 두면 compose가 아예 실행되지 않는다.

---

## 6. `backend/.env`

### 6.1 시작 파일

기본값은 `ever/backend/.env.example`에서 시작한다.

```bash
cd ever
cp backend/.env.example backend/.env
```

### 6.2 주요 그룹

#### Core

- `APP_NAME`
- `DEBUG`
- `HOST`
- `PORT`
- `FRONTEND_ORIGIN`
- `DATABASE_URL`
- `SECRET_KEY`
- `JWT_ALGORITHM`
- `ACCESS_TOKEN_EXPIRE_MINUTES`
- `REFRESH_TOKEN_EXPIRE_DAYS`

#### Email/Auth

- `EMAIL_VERIFICATION_*`
- `SMTP_*`
- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`

#### Paths

- `UPLOAD_DIR`
- `ASSETS_DIR`
- `CATALOG_GENERATED_DIR`
- `FIXED_MODEL_DIR`
- `INTERNAL_ASSET_LAB_DIR`

#### 3D/AI Pipeline

- `VTON_FLUX_*`
- `TRELLIS_*`
- `UNIRIG_*`
- `MASKING_*`

#### Feature Flags

- `INTERNAL_GENERATE_3D_ENABLED`
- `CATALOG_FIXED_MODEL_PIPELINE_ENABLED`
- `INTERNAL_ASSET_LAB_ENABLED`
- `AUTO_PIPELINE_ON_FRONT_UPLOAD`
- `BACKGROUND_SCANNER_ENABLED`
- `STARTUP_SEED_ADMIN_ENABLED`
- `STARTUP_SEED_DEMO_DATA_ENABLED`
- `E2E_EXPOSE_VERIFY_TOKEN`

### 6.3 Compose와의 우선순위

중요: Compose에서 backend 서비스에 `environment:`로 직접 넣는 값이 `env_file`보다 우선한다.

즉 컨테이너에서 실제 반영되는 값은 아래와 같다.

- `DATABASE_URL`: Compose 값 우선
- `SECRET_KEY`: Compose 값 우선
- `UPLOAD_DIR`, `ASSETS_DIR`: Compose 값 우선
- 기타 미지정 항목: `backend/.env` 사용

따라서 `backend/.env`를 바꿨는데도 컨테이너 내 값이 안 바뀌는 경우 Compose `environment`를 먼저 확인해야 한다.

### 6.4 개발에서 자주 바꾸는 항목

| 변수 | 개발 시 흔한 값 |
| --- | --- |
| `DEBUG` | `true` |
| `FRONTEND_ORIGIN` | `http://localhost` 또는 `http://localhost:3000` |
| `STARTUP_SEED_ADMIN_ENABLED` | 필요 시 `true` |
| `STARTUP_SEED_DEMO_DATA_ENABLED` | 필요 시 `true` |
| `AUTO_PIPELINE_ON_FRONT_UPLOAD` | 환경에 따라 `true`/`false` |
| `BACKGROUND_SCANNER_ENABLED` | local debug 시 `false`로 끄기도 함 |

---

## 7. `frontend/.env`

### 7.1 공식 예제 파일 값

`ever/frontend/.env.example` 기준 공개 변수는 아래와 같다.

```dotenv
NEXT_PUBLIC_TEST_API_HOST="http://localhost:3000/api"
NEXT_PUBLIC_EVER_API_BASE_URL="http://localhost:8000/api/v1"
NEXT_PUBLIC_ENABLE_AVATAR_TRYON="true"
NEXT_PUBLIC_ENABLE_RUNTIME_BONE_FALLBACK="true"
NEXT_PUBLIC_DEFAULT_BODY_GENDER="male"
NEXT_PUBLIC_BODY_PRESET_RENDER_MODE="rigged_avatar"
NEXT_PUBLIC_E2E_MOCKS="0"
```

### 7.2 코드상 추가로 쓰이는 변수

실제 코드 grep 결과 아래 값도 쓰인다.

- `NEXT_PUBLIC_EVER_API_KEY`
- `NEXT_PUBLIC_PROMO_VIDEO_URL`
- `INTERNAL_ASSET_LAB_ENABLED`

즉 화면/문서 예시까지 정확히 재현하려면 `.env.example` 외 값도 채워야 한다.

### 7.3 개발용 추천 예시

```dotenv
NEXT_PUBLIC_TEST_API_HOST="http://localhost:3000/api"
NEXT_PUBLIC_EVER_API_BASE_URL="http://localhost:8000/api/v1"
NEXT_PUBLIC_ENABLE_AVATAR_TRYON="true"
NEXT_PUBLIC_ENABLE_RUNTIME_BONE_FALLBACK="true"
NEXT_PUBLIC_DEFAULT_BODY_GENDER="male"
NEXT_PUBLIC_BODY_PRESET_RENDER_MODE="rigged_avatar"
NEXT_PUBLIC_E2E_MOCKS="0"
NEXT_PUBLIC_EVER_API_KEY=""
NEXT_PUBLIC_PROMO_VIDEO_URL=""
INTERNAL_ASSET_LAB_ENABLED="false"
```

---

## 8. 하드코딩된 민감정보 주의

### 8.1 실제로 하드코딩된 위치

실제 검증 결과 아래 파일에는 ngrok token, reserved domain, API key가 코드에 들어 있다.

- `ever/colab/trellis2/trellis2.ipynb`
- `ever/colab/unirig/unirig.ipynb`
- `ever/colab/vton-flux/vton-flux.ipynb`
- `ever/backend/scripts/masking_server.py`

공통 API key는 코드상 `ever-pipeline-2026`로 통일되어 있다.

### 8.2 포팅 시 해야 할 보안 조치

1. 기존 토큰/키를 폐기한다.
2. 새 ngrok token과 reserved domain을 발급한다.
3. notebook/script에서 하드코딩을 제거한다.
4. 가능하면 Colab Secrets, 환경변수, Jenkins credential, 별도 Secret Manager로 옮긴다.

### 8.3 특히 위험한 부분

VTON 노트북은 서버 시작 시 API key를 출력한다. 이 동작은 실운영 전 제거해야 한다.

---

## 9. HuggingFace 준비

### 9.1 필요한 이유

아래 모델은 gated model 또는 인증이 필요한 모델이다.

- `microsoft/TRELLIS.2-4B`
- `facebook/dinov3-vitl16-pretrain-lvd1689m`
- `black-forest-labs/FLUX.2-klein-base-9B`

### 9.2 체크리스트

- HF 계정 생성
- 각 모델 라이선스 동의
- `HF_TOKEN` 발급
- Colab Secret 또는 환경변수에 저장

### 9.3 자주 보이는 증상

모델 접근 권한이 없으면 403 대신 404처럼 보일 수 있다. 이 프로젝트의 context 문서도 이를 명시하고 있다.

---

## 10. ngrok 준비

### 10.1 필요한 이유

backend는 외부 GPU 서비스를 고정 URL로 호출한다. Colab 런타임이 재시작될 때 URL이 바뀌면 backend 설정과 어긋난다. 그래서 reserved domain이 필요하다.

### 10.2 실제 사용 중인 도메인 예시

검증 시 코드에 남아 있던 값:

- Trellis: `lamentable-aliyah-groovier.ngrok-free.dev`
- UniRig: `shana-togaed-aleshia.ngrok-free.dev`
- VTON FLUX: `ike-unwaived-cleo.ngrok-free.dev`
- Masking: `zena-septate-nylah.ngrok-free.dev`

이 값들은 인수인계 참고용이지 재사용 권장값이 아니다.

---

## 11. 루트/앱 설정 파일 생성 권장 순서

### 11.1 개발 환경

```bash
cd ever
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

cat > .env <<'EOF'
DB_PASSWORD=dev_password
REDIS_PASSWORD=dev_redis_password
SECRET_KEY=dev-secret-key-not-for-production
EOF
```

### 11.2 운영 환경

1. 운영용 `.env` 작성
2. 운영용 `backend/.env` 작성
3. 필요 시 frontend 빌드용 `.env` 준비
4. Jenkins credentials 등록

운영에서는 Jenkins가 `frontend-env`, `backend-env` secret file credential을 사용하므로, 서버 파일과 Jenkins credential의 값이 어긋나지 않게 관리해야 한다.

---

## 12. 사전 점검 명령

### 12.1 Docker / Compose / Git LFS

```bash
docker --version
docker compose version
git lfs version
```

### 12.2 SDK tarball 존재 확인

```bash
ls ever/sdk/.tarballs
```

확인 대상:

- `ssafy-mhk-e-ver-1.0.8.tgz`

### 12.3 운영 서버용 값 확인

```bash
stat -c '%g' /var/run/docker.sock
ls /etc/letsencrypt/live/p.ssafy.io/
```

---

## 13. 다음 단계

환경과 비밀값 준비가 끝났다면 다음 문서로 이동한다.

- 로컬 환경 실제 기동: `03-local-development.md`
- backend 상세 구조: `04-backend-porting.md`
