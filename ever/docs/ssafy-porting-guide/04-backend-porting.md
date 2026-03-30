# 04. Backend Porting

이 문서는 FastAPI backend의 구조, 실행 방식, DB/Alembic 동작, 라우터, 메트릭, 비동기 파이프라인, feature flag를 실제 코드 기준으로 정리한다.

---

## 1. backend의 위치와 역할

backend 루트는 `ever/backend/`다.

핵심 역할:

- 인증/인가
- 사용자/브랜드/의류 CRUD
- 의류 이미지 업로드와 자산 경로 관리
- generate-3d 및 catalog pipeline orchestration
- SDK 공개 API 제공
- 외부 GPU 서비스 health 통합 확인

---

## 2. 런타임과 Dockerfile

### 2.1 실제 Dockerfile 구조

`ever/backend/Dockerfile`은 3단계다.

1. `base`
2. `dev`
3. `prod`

### 2.2 base stage

- 베이스 이미지: `python:3.11-slim`
- `requirements.txt` 설치
- 전체 소스 복사
- `/app/data/uploads`, `/app/data/assets/*` 일부 디렉터리 생성

### 2.3 dev stage

실행 명령:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

특징:

- root 실행
- local 개발 전용
- bind mount와 reload 조합

### 2.4 prod stage

실행 명령:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

특징:

- `appuser` non-root 실행
- UID/GID는 build arg로 주입 가능
- `PROMETHEUS_MULTIPROC_DIR=/tmp/prometheus_multiproc`

즉 운영 메트릭 수집은 multi-worker Uvicorn을 전제로 설계되어 있다.

---

## 3. Python dependency 구성

### 3.1 핵심 패키지

`ever/backend/requirements.txt` 기준 중요 패키지:

- `fastapi==0.115.0`
- `uvicorn[standard]==0.32.0`
- `pydantic==2.10.0`
- `pydantic-settings==2.6.0`
- `sqlalchemy[asyncio]==2.0.36`
- `asyncpg==0.30.0`
- `alembic==1.14.0`
- `aiofiles==24.1.0`
- `gradio_client==2.4.0`
- `prometheus-fastapi-instrumentator>=7.0.0`
- `httpx==0.28.1`
- `pytest==7.4.3`
- `ruff==0.14.8`

### 3.2 중요한 사실

- SQLite 비동기 드라이버 `aiosqlite`도 포함되어 있다.
- 즉 backend는 코드 기본값만 보면 PostgreSQL 전용이 아니다.
- 반대로 Redis 클라이언트 라이브러리는 requirements에 없다.

---

## 4. 설정 시스템

### 4.1 실제 설정 파일

메인 설정은 `ever/backend/app/core/config.py`다.

여기서 Pydantic Settings가 `.env`를 직접 읽는다.

```python
model_config = SettingsConfigDict(
    env_file=".env",
    env_file_encoding="utf-8",
    extra="ignore",
)
```

### 4.2 중요한 default 값

| 항목 | 기본값 |
| --- | --- |
| `app_name` | `AR-VTON API` |
| `debug` | `True` |
| `host` | `0.0.0.0` |
| `port` | `8000` |
| `frontend_origin` | `http://localhost:3000` |
| `database_url` | `sqlite+aiosqlite:///./ever.db` |

### 4.3 경로 관련 설정

실제 경로는 환경변수 없을 때 `PROJECT_ROOT / data / ...` 기준으로 잡힌다.

| 변수 | 기본 경로 |
| --- | --- |
| `UPLOAD_DIR` | `data/uploads` |
| `ASSETS_DIR` | `data/assets` |
| `CATALOG_GENERATED_DIR` | `data/assets/catalog-generated` |
| `FIXED_MODEL_DIR` | `data/assets/models` |
| `INTERNAL_ASSET_LAB_DIR` | `data/internal-lab` |

앱 시작 시 `ensure_directories()`가 필요한 디렉터리를 자동 생성한다.

---

## 5. DB 연결과 세션 구조

### 5.1 실제 연결 코드

`ever/backend/app/database.py` 기준:

- `create_async_engine(settings.database_url)`
- `async_sessionmaker(..., expire_on_commit=False)`

### 5.2 Compose 경로와 네이티브 경로 차이

| 실행 방식 | DB |
| --- | --- |
| 코드 기본값 | SQLite |
| Docker Compose | PostgreSQL |

즉 문서/개발 대화에서 PostgreSQL 기반이라고 이해하되, 코드 default는 SQLite라는 사실을 같이 알고 있어야 한다.

### 5.3 commit/rollback 방식

`get_db()` dependency는 yield 후 commit, 예외 시 rollback한다. 따라서 service 계층에서 commit을 직접 추가로 수행하는 코드와 함께 쓰일 때는 transaction 경계를 주의해서 읽어야 한다.

---

## 6. Alembic과 스키마 초기화

### 6.1 Alembic 설정

- 파일: `ever/backend/alembic.ini`
- 기본 URL: `sqlite+aiosqlite:///./ever.db`
- 실제 실행 시 `ever/backend/alembic/env.py`가 `DATABASE_URL` 환경변수로 override

### 6.2 migration 상태

- migration 파일 수: 17개
- 현재 head revision: `e1f2g3merge01`

### 6.3 가장 중요한 포팅 포인트

`ever/backend/app/main.py`의 lifespan이 startup 시 아래를 먼저 수행한다.

```python
await conn.run_sync(Base.metadata.create_all)
```

즉 신규 DB에 대해 backend를 한 번 띄우면 테이블이 자동 생성된다.

그 뒤 `alembic upgrade head`를 실행하면 중복 테이블 에러가 날 수 있다.

### 6.4 안전한 초기화 방식

#### 현재 코드 그대로 유지할 때

1. backend 기동
2. 테이블 자동 생성 완료
3. Alembic revision만 stamp

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic stamp head"
```

#### migration-first 체계로 바꿀 때

1. `create_all()` 제거 또는 조건부 비활성화
2. backend보다 먼저 migration 적용

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic upgrade head"
```

---

## 7. 앱 startup / shutdown 동작

`ever/backend/app/main.py` 실제 lifespan 동작:

### startup

1. `Base.metadata.create_all()`
2. `seed_admin_user()` - flag 활성 시
3. `seed_sample_garment()` - flag 활성 시
4. `seed_body_presets()`
5. `update_preset_model_urls()`
6. background scanner 시작 - flag 활성 시
7. internal asset lab stale job 정리 - flag 활성 시

### shutdown

1. background scanner 중지
2. internal asset lab background task 취소

즉 body preset 관련 seed는 기본적으로 항상 돈다고 이해하는 것이 맞다.

---

## 8. 정적 파일, health, metrics

### 8.1 mount되는 정적 경로

backend는 아래 경로를 직접 mount한다.

- `/static/uploads`
- `/static/glb`
- `/static/rigged`
- `/static/garments`
- `/assets/thumbnails`
- `/assets/garments`
- `/assets/body-presets`

nginx는 이 중 일부를 `/data` bind mount를 통해 직접 서빙한다.

### 8.2 health endpoint

- `/health`
- `/api/v1/health` (schema 제외)

### 8.3 metrics endpoint

- `/api/v1/metrics`

운영에서는 Nginx가 public access를 deny 하므로 외부 브라우저에서 직접 보는 것이 정상 경로가 아니다. Prometheus가 내부 네트워크로 scrape 한다.

---

## 9. CORS와 업로드 제한

### 9.1 CORS

허용 origin은 실제로 아래 집합이다.

- `settings.frontend_origin`
- `http://localhost:3000`
- `http://localhost`

### 9.2 최대 업로드 크기

`max_upload_size_mb` 기본값은 50MB다. middleware가 `Content-Length`를 검사해 multipart가 아닌 일반 요청에서 초과 시 413을 반환한다.

Nginx도 `client_max_body_size 50M`를 사용하므로 프록시와 앱 양쪽 제한이 동일한 편이다.

---

## 10. 실제 등록 라우터

### 10.1 라우터 목록

`app/main.py` 기준 include_router된 실제 라우터는 다음과 같다.

| 태그/도메인 | 대표 prefix |
| --- | --- |
| auth | `/api/v1/auth` |
| users | `/api/v1/users` |
| brands | `/api/v1/brands` |
| garment | `/api/v1/garment` |
| assets | `/api/v1/assets` |
| fitting-sessions | `/api/v1/fitting-sessions` |
| favorites | `/api/v1/favorites` |
| body-measurements | 라우터 내부 정의 |
| body-presets | `/api/v1/body-presets` |
| measurement | `/api/v1/measurement` |
| pipeline | 라우터 내부 정의 |
| internal-generate-3d | `/api/v1/garments/{id}/generate-3d*` |
| sdk | `/api/v1/sdk` |
| sdk-public | `/api/v1/sdk/public` |
| internal health | `/api/v1/internal/dependencies/health` |
| catalog-pipeline | `/api/v1/garments/{id}/catalog-pipeline/*` |
| internal-asset-lab | `/api/v1/internal/asset-lab/*` |

### 10.2 인수인계 시 주의할 naming mismatch

저장소 설명에서는 `garments` 복수형 API처럼 들릴 수 있지만 실제 일반 의류 CRUD 라우터 prefix는 `'/api/v1/garment'` 단수형이다. 반면 generate-3d / catalog-pipeline은 `'/api/v1/garments'` 복수형 prefix를 쓴다. API 사용 시 혼동 주의.

---

## 11. feature flag와 내부 기능

### 11.1 핵심 플래그

| 플래그 | 의미 |
| --- | --- |
| `INTERNAL_GENERATE_3D_ENABLED` | 내부 generate-3d API 허용 |
| `CATALOG_FIXED_MODEL_PIPELINE_ENABLED` | 고정 모델 카탈로그 파이프라인 허용 |
| `INTERNAL_ASSET_LAB_ENABLED` | 내부 asset lab 라우터/서비스 활성화 |
| `AUTO_PIPELINE_ON_FRONT_UPLOAD` | front 이미지 업로드 후 자동 파이프라인 트리거 |
| `BACKGROUND_SCANNER_ENABLED` | scanner loop 활성화 |
| `STARTUP_SEED_ADMIN_ENABLED` | startup 시 admin 계정 seed |
| `STARTUP_SEED_DEMO_DATA_ENABLED` | startup 시 demo garment seed |
| `E2E_EXPOSE_VERIFY_TOKEN` | E2E용 이메일 인증 토큰 노출 |

### 11.2 내부 generate-3d

실제 API:

- `POST /api/v1/garments/{garment_id}/generate-3d`
- `GET /api/v1/garments/{garment_id}/generate-3d/status`

동작 요약:

- VTON fullbody 이미지 우선, 없으면 front 이미지 사용
- Trellis runtime이 없으면 503
- pipeline lock 중복 실행 방지

### 11.3 카탈로그 고정모델 파이프라인

실제 API:

- `POST /api/v1/garments/{garment_id}/catalog-pipeline/run`
- `GET /api/v1/garments/{garment_id}/catalog-pipeline/status`
- `GET /api/v1/garments/{garment_id}/catalog-assets`

동작 요약:

- 사전 healthcheck로 VTON/Trellis/UniRig/Masking 상태 확인
- 의류 size가 없으면 기본 M/L/XL을 자동 생성
- size별 VTON 이미지 및 final GLB artifact upsert

### 11.4 internal asset lab

실제 API:

- `/api/v1/internal/asset-lab/runtime`
- `/api/v1/internal/asset-lab/garments/jobs`
- `/api/v1/internal/asset-lab/avatars/jobs`
- `/api/v1/internal/asset-lab/jobs/{job_id}`
- `/api/v1/internal/asset-lab/jobs/{job_id}/artifacts/{artifact_key}`

주의:

- 문서상 internal dev 전용이며 인증이 없다.
- runtime status 응답 코드에 설정 필드 mismatch 버그가 있다.

---

## 12. 비동기 파이프라인 구조

### 12.1 일반 3D pipeline

핵심 구현: `ever/backend/app/services/pipeline.py`

순서:

1. Trellis (이미지 기반일 때만)
2. UniRig
3. Masking

### 12.2 동시성 제어

- garment별 `asyncio.Lock`
- UniRig semaphore
- Masking semaphore

### 12.3 scanner loop

background scanner는 `rigging_scan_interval_seconds` 주기로 미처리/실패/stuck garment를 스캔한다.

실제 recovery 대상 상태:

- `UPLOADED`
- `TRELLIS_PENDING`
- `TRELLIS_COMPLETE`
- `RIGGING_PENDING`
- `RIGGING_IN_PROGRESS`
- `RIGGING_FAILED`

### 12.4 중요한 실패 정책

Masking은 fail-open이 아니라 fail-closed다. 즉 UniRig 결과 백업 파일이 있어도 masking이 실패하면 최종 asset status는 실패로 남는다.

---

## 13. 외부 의존성 health endpoint

실제 endpoint:

```text
GET /api/v1/internal/dependencies/health
```

확인 대상 서비스:

- VTON FLUX
- Trellis
- UniRig
- Masking

응답 상태 예시:

- `ok`
- `not_configured`
- `unreachable`

포팅 후 외부 GPU 서비스 연동을 검증할 때 가장 먼저 확인해야 할 endpoint다.

---

## 14. Redis 관련 실제 사실

backend compose service는 `REDIS_URL`을 environment로 주입받는다. 하지만 실제 코드 grep 기준:

- `REDIS_URL` 사용 코드 없음
- Redis client dependency 없음

즉 현재 backend 애플리케이션은 Redis를 실사용하지 않는다. 다만 compose, exporter, redis container는 그대로 존재한다.

이 구조 때문에 아래 현상이 발생한다.

1. Redis password 없으면 compose는 실패
2. 그런데 backend 애플리케이션 동작 자체는 Redis 없이도 논리상 가능

---

## 15. 운영 시 유용한 backend 검증 명령

### 15.1 health

```bash
docker exec ever-backend python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8000/health').status)"
```

### 15.2 metrics

```bash
docker exec ever-backend python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8000/api/v1/metrics').status)"
```

### 15.3 Alembic current

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic current"
```

### 15.4 외부 GPU health

```bash
curl http://localhost/api/v1/internal/dependencies/health
```

---

## 16. 포팅 시 반드시 기억할 backend 리스크

1. startup `create_all()`과 Alembic이 동시에 존재한다.
2. Redis는 인프라상 있으나 앱 런타임 필수는 아니다.
3. internal asset lab에는 설정 필드 mismatch 버그가 있다.
4. generate-3d와 catalog pipeline은 feature flag 기반이다.
5. static file 경로와 nginx alias는 `ever/data/` 구조와 강하게 결합돼 있다.

---

## 17. 다음 단계

- frontend와 SDK 상세: `05-frontend-sdk-porting.md`
- 외부 GPU pipeline: `06-ai-pipeline-porting.md`
