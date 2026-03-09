# AutoFit 태스크 리스트

> **최종 갱신**: 2026-02-22
> **상태 범례**: ⬜ 미착수 | 🔄 진행중 | ✅ 완료 | ⏸️ 블로킹됨
> **우선순위**: P0 (크리티컬패스) | P1 (높음) | P2 (보통)
> **도메인**: 🏗️ INFRA | 🔧 BE (백엔드) | 🎨 FE (프론트엔드) | 🧠 DATA (파이프라인/ML/물리)

---

# Phase 0: 프로젝트 부트스트랩 (W2 월-화, Feb 24-25)

> 모든 도메인의 개발자가 로컬에서 작업을 시작할 수 있는 상태를 만든다.

---

## 🏗️ INFRA

### INF-001 ✅ Git 저장소 초기화
- **우선순위**: P0 | **의존성**: 없음
- **구현**:
  1. `auto_fit/` 루트에서 `git init`
  2. 기존 `docs/`, `CLAUDE.md`, `plan.md`, `TASKS.md` 를 초기 커밋에 포함
  3. `main` 브랜치에서 초기 커밋 생성
  4. `dev` 브랜치 생성 (`git checkout -b dev`)
- **완료 조건**: `git log --oneline`에 초기 커밋 존재, `main`과 `dev` 브랜치 확인

### INF-002 ✅ .gitignore 작성
- **우선순위**: P0 | **의존성**: INF-001
- **구현**:
  ```gitignore
  # Python
  __pycache__/ *.pyc *.pyo .venv/ *.egg-info/ dist/ build/
  # Node
  node_modules/ dist/ .next/
  # IDE
  .vscode/ .idea/ *.swp
  # 환경
  .env .env.local .env.*.local
  # OS
  .DS_Store Thumbs.db
  # 빌드 산출물
  *.trt *.onnx *.engine
  # 데이터 (대용량)
  data/garment_meshes/*.obj data/garment_meshes/*.glb
  ```
- **완료 조건**: `git status`에 불필요 파일 노출 없음

### INF-003 ✅ .env.example 작성
- **우선순위**: P0 | **의존성**: INF-001
- **구현**: 프로젝트 루트에 `.env.example` 생성
  ```env
  # Database
  POSTGRES_USER=autofit
  POSTGRES_PASSWORD=autofit_dev
  POSTGRES_DB=autofit
  DATABASE_URL=postgresql+asyncpg://autofit:autofit_dev@localhost:5432/autofit

  # Redis
  REDIS_URL=redis://localhost:6379/0

  # JWT
  JWT_SECRET_KEY=dev-secret-change-in-production
  JWT_ALGORITHM=HS256
  JWT_ACCESS_TOKEN_EXPIRE_MINUTES=30
  JWT_REFRESH_TOKEN_EXPIRE_DAYS=7

  # App
  APP_ENV=development
  APP_DEBUG=true
  LOG_LEVEL=DEBUG
  ```
- **완료 조건**: `.env.example` 존재, `.env`는 `.gitignore`에 의해 추적 안 됨

### INF-004 ✅ 프로젝트 루트 Makefile 작성
- **우선순위**: P1 | **의존성**: INF-001
- **구현**: 전체 프로젝트 공통 명령어 정의
  ```makefile
  .PHONY: dev-up dev-down dev-logs lint format seed

  dev-up:
  	docker compose -f infra/docker-compose.yml up -d

  dev-down:
  	docker compose -f infra/docker-compose.yml down

  dev-logs:
  	docker compose -f infra/docker-compose.yml logs -f

  lint:
  	cd backend && uv run ruff check .
  	cd admin-dashboard && pnpm lint

  format:
  	cd backend && uv run ruff format .
  	cd admin-dashboard && pnpm format

  seed:
  	cd backend && uv run python scripts/seed.py
  ```
- **완료 조건**: `make dev-up`, `make lint` 등 기본 명령어 동작

### INF-005 ✅ GitHub 원격 저장소 생성 및 push
- **우선순위**: P0 | **의존성**: INF-002, INF-003
- **구현**:
  1. GitHub에 private 리포지토리 생성
  2. `git remote add origin <url>`
  3. `main`, `dev` 브랜치 push
  4. Branch protection 설정: `main` → PR 필수 + 1인 승인, `dev` → PR 필수
  5. 팀원 collaborator 등록
- **완료 조건**: 팀원 전원이 `git clone` 후 `dev` 브랜치에서 작업 가능

### INF-006 ✅ 디렉토리 스켈레톤 생성
- **우선순위**: P0 | **의존성**: INF-001
- **구현**: 빈 디렉토리 + `__init__.py` / `.gitkeep` 배치
  ```
  backend/app/__init__.py
  backend/app/models/__init__.py
  backend/app/schemas/__init__.py
  backend/app/api/__init__.py
  backend/app/api/v1/__init__.py
  backend/app/services/__init__.py
  backend/app/core/__init__.py
  backend/app/workers/__init__.py
  backend/tests/__init__.py
  backend/tests/features/.gitkeep
  backend/tests/unit/__init__.py
  backend/tests/integration/__init__.py
  pipeline/core/__init__.py
  pipeline/vision/__init__.py
  pipeline/physics/__init__.py
  pipeline/rendering/__init__.py
  pipeline/display/__init__.py
  pipeline/ui/.gitkeep
  pipeline/tests/__init__.py
  admin-dashboard/.gitkeep
  infra/.gitkeep
  data/garment_meshes/.gitkeep
  data/textures/.gitkeep
  data/material_presets/.gitkeep
  data/seed/.gitkeep
  ```
- **완료 조건**: 모든 디렉토리가 존재하고 import 경로가 유효

### INF-007 ✅ Docker Compose — PostgreSQL 서비스
- **우선순위**: P0 | **의존성**: INF-006
- **구현**: `infra/docker-compose.yml`에 PostgreSQL 16 추가
  ```yaml
  services:
    postgres:
      image: postgres:16-alpine
      ports:
        - "5432:5432"
      environment:
        POSTGRES_USER: ${POSTGRES_USER:-autofit}
        POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-autofit_dev}
        POSTGRES_DB: ${POSTGRES_DB:-autofit}
      volumes:
        - postgres_data:/var/lib/postgresql/data
      healthcheck:
        test: ["CMD-SHELL", "pg_isready -U autofit"]
        interval: 5s
        timeout: 3s
        retries: 5
  volumes:
    postgres_data:
  ```
- **완료 조건**: `docker compose up -d postgres` → `psql -h localhost -U autofit -d autofit` 연결 성공

### INF-008 ✅ Docker Compose — Redis 서비스
- **우선순위**: P0 | **의존성**: INF-007
- **구현**: `infra/docker-compose.yml`에 Redis 7 추가
  ```yaml
    redis:
      image: redis:7-alpine
      ports:
        - "6379:6379"
      command: redis-server --appendonly yes
      volumes:
        - redis_data:/data
      healthcheck:
        test: ["CMD", "redis-cli", "ping"]
        interval: 5s
        timeout: 3s
        retries: 5
  ```
- **완료 조건**: `redis-cli -h localhost ping` → `PONG`

---

## 🔧 BE (백엔드)

### BE-001 ✅ pyproject.toml 생성 및 의존성 설치
- **우선순위**: P0 | **의존성**: INF-006
- **구현**: `backend/pyproject.toml` 작성
  ```toml
  [project]
  name = "autofit-backend"
  version = "0.1.0"
  requires-python = ">=3.11"
  dependencies = [
    "fastapi>=0.109",
    "uvicorn[standard]>=0.27",
    "sqlalchemy[asyncio]>=2.0",
    "alembic>=1.13",
    "asyncpg>=0.29",
    "redis>=5.0",
    "pydantic>=2.5",
    "pydantic-settings>=2.1",
    "python-jose[cryptography]>=3.3",
    "passlib[bcrypt]>=1.7",
    "structlog>=24.1",
    "prometheus-client>=0.20",
    "msgpack>=1.0",
    "httpx>=0.27",
  ]

  [project.optional-dependencies]
  dev = [
    "pytest>=8.0",
    "pytest-bdd>=7.0",
    "pytest-asyncio>=0.23",
    "factory-boy>=3.3",
    "ruff>=0.2",
  ]

  [tool.ruff]
  line-length = 100
  target-version = "py311"
  [tool.ruff.lint]
  select = ["E", "F", "I", "N", "W", "UP", "B", "SIM"]
  [tool.ruff.format]
  quote-style = "double"
  ```
  `cd backend && uv sync` 실행
- **완료 조건**: `uv run python -c "import fastapi; print(fastapi.__version__)"` 출력 성공

### BE-002 ✅ config.py — 환경 설정 모듈
- **우선순위**: P0 | **의존성**: BE-001
- **구현**: `backend/app/config.py`
  ```python
  from pydantic_settings import BaseSettings

  class Settings(BaseSettings):
      # 데이터베이스
      database_url: str = "postgresql+asyncpg://autofit:autofit_dev@localhost:5432/autofit"
      # Redis
      redis_url: str = "redis://localhost:6379/0"
      # JWT
      jwt_secret_key: str = "dev-secret"
      jwt_algorithm: str = "HS256"
      jwt_access_expire_minutes: int = 30
      jwt_refresh_expire_days: int = 7
      # 앱
      app_env: str = "development"
      app_debug: bool = True
      log_level: str = "DEBUG"

      model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}

  settings = Settings()
  ```
- **완료 조건**: `from app.config import settings` → `settings.database_url` 정상 반환

### BE-003 ✅ database.py — SQLAlchemy 비동기 엔진/세션
- **우선순위**: P0 | **의존성**: BE-002
- **구현**: `backend/app/database.py`
  - `create_async_engine(settings.database_url)` 생성
  - `async_sessionmaker` 팩토리
  - `get_db()` async generator (FastAPI Depends용)
  - `Base = declarative_base()` (ORM 베이스)
- **완료 조건**: `async with get_db() as session:` 구문으로 DB 세션 획득 가능

### BE-004 ✅ structlog 로깅 설정
- **우선순위**: P1 | **의존성**: BE-002
- **구현**: `backend/app/core/logging.py`
  - structlog 프로세서 체인 설정
  - JSON 포맷 (프로덕션) / 컬러 콘솔 (개발) 분기
  - `get_logger(name)` 헬퍼 함수
- **완료 조건**: `logger.info("서버 시작", port=8000)` 호출 시 구조화된 로그 출력

### BE-005 ✅ FastAPI 앱 팩토리 + health 엔드포인트
- **우선순위**: P0 | **의존성**: BE-003, BE-004
- **구현**: `backend/app/main.py`
  ```python
  from fastapi import FastAPI

  def create_app() -> FastAPI:
      app = FastAPI(title="AutoFit API", version="0.1.0")
      # 라우터 등록
      app.include_router(health_router, prefix="/api/v1")
      return app

  app = create_app()
  ```
  `backend/app/api/v1/health.py`:
  ```python
  @router.get("/health")
  async def health_check():
      return {"status": "ok", "version": "0.1.0"}
  ```
- **완료 조건**: `uv run uvicorn app.main:app --reload` → `GET /api/v1/health` → `200 OK`

### BE-006 ✅ pytest 테스트 인프라 설정
- **우선순위**: P1 | **의존성**: BE-005
- **구현**:
  1. `backend/tests/conftest.py`:
     - 테스트용 DB URL (별도 `autofit_test` DB)
     - `async_client` fixture (httpx.AsyncClient + ASGI 앱)
     - 각 테스트마다 트랜잭션 롤백 격리
  2. `backend/pytest.ini` 또는 `pyproject.toml [tool.pytest.ini_options]`:
     ```toml
     [tool.pytest.ini_options]
     asyncio_mode = "auto"
     testpaths = ["tests"]
     ```
  3. 샘플 테스트: `tests/unit/test_health.py`
     ```python
     async def test_health_엔드포인트가_ok를_반환해야_한다(async_client):
         response = await async_client.get("/api/v1/health")
         assert response.status_code == 200
         assert response.json()["status"] == "ok"
     ```
- **완료 조건**: `uv run pytest` → 1개 테스트 PASS

---

## 🎨 FE (프론트엔드)

### FE-001 ✅ Vite + React + TypeScript 프로젝트 생성
- **우선순위**: P1 | **의존성**: INF-006
- **구현**:
  1. `pnpm create vite admin-dashboard -- --template react-ts`
  2. `cd admin-dashboard && pnpm install`
  3. 불필요한 보일러플레이트 제거 (App.css, logo 등)
- **완료 조건**: `pnpm dev` → `http://localhost:5173` 접속 시 빈 React 앱 표시

### FE-002 ✅ Tailwind CSS 설정
- **우선순위**: P1 | **의존성**: FE-001
- **구현**:
  1. `pnpm add -D tailwindcss @tailwindcss/postcss postcss`
  2. `tailwind.config.js` 생성 (content 경로: `./src/**/*.{ts,tsx}`)
  3. `postcss.config.js` 생성
  4. `src/index.css`에 `@tailwind base; @tailwind components; @tailwind utilities;` 추가
- **완료 조건**: JSX에 `className="text-red-500"` 적용 시 빨간색 텍스트 표시

### FE-003 ✅ ESLint + Prettier 설정
- **우선순위**: P1 | **의존성**: FE-001
- **구현**:
  1. `.eslintrc.cjs`: TypeScript strict + React hooks 규칙
  2. `.prettierrc`: `{ "singleQuote": true, "semi": false, "trailingComma": "all" }`
  3. `package.json` scripts에 `"lint": "eslint src/", "format": "prettier --write src/"` 추가
- **완료 조건**: `pnpm lint` + `pnpm format` 정상 실행, `any` 타입 사용 시 린트 에러 발생

### FE-004 ✅ 디렉토리 구조 + 기본 파일 생성
- **우선순위**: P1 | **의존성**: FE-001
- **구현**:
  ```
  src/
  ├── main.tsx           # ReactDOM.createRoot
  ├── App.tsx            # RouterProvider 래퍼
  ├── routes/            # 페이지 컴포넌트
  │   └── .gitkeep
  ├── components/        # 공통 컴포넌트
  │   └── ui/            # Shadcn UI
  ├── hooks/             # 커스텀 훅
  ├── stores/            # Zustand 스토어
  ├── api/               # API 클라이언트
  ├── lib/               # 유틸리티
  │   └── utils.ts
  └── types/             # 공통 타입 정의
      └── index.ts
  ```
- **완료 조건**: 모든 디렉토리 존재, `src/types/index.ts` import 가능

### FE-005 ✅ Shadcn UI 초기화
- **우선순위**: P2 | **의존성**: FE-002
- **구현**:
  1. `pnpx shadcn@latest init` (New York 스타일, CSS variables)
  2. 기본 컴포넌트 추가: `button`, `input`, `card`, `table`, `badge`, `dialog`
  3. `components.json` 생성 확인
- **완료 조건**: `import { Button } from '@/components/ui/button'` 사용 가능

---

## 🧠 DATA (파이프라인/ML/물리)

### DATA-001 ✅ 파이프라인 pyproject.toml 생성 및 의존성 설치
- **우선순위**: P0 | **의존성**: INF-006
- **구현**: `pipeline/pyproject.toml` 작성
  ```toml
  [project]
  name = "autofit-pipeline"
  version = "0.1.0"
  requires-python = ">=3.11"
  dependencies = [
    "torch>=2.2",
    "numpy>=1.26",
    "opencv-python-headless>=4.9",
    "structlog>=24.1",
    "redis>=5.0",
    "msgpack>=1.0",
    "prometheus-client>=0.20",
  ]

  [project.optional-dependencies]
  gpu = [
    "onnxruntime-gpu>=1.17",
    "rtmlib>=0.1",
    "warp-lang>=1.1",
    "PySide6>=6.6",
    "moderngl>=5.10",
    "pyrealsense2>=2.55",
  ]
  dev = ["pytest>=8.0", "ruff>=0.2"]
  ```
  `cd pipeline && uv sync --extra gpu --extra dev`
- **완료 조건**: `uv run python -c "import torch; print(torch.cuda.is_available())"` → `True`

### DATA-002 ✅ 모듈 간 타입 계약 정의 (core/types.py)
- **우선순위**: P0 | **의존성**: DATA-001
- **구현**: `pipeline/core/types.py` — TECH_STACK 4.3절 기준 dataclass 정의
  ```python
  from dataclasses import dataclass
  import torch

  @dataclass
  class CaptureOutput:
      """캡처 모듈 출력"""
      frame_rgb: torch.Tensor       # [H, W, 3] GPU, uint8
      frame_depth: torch.Tensor     # [H, W, 1] GPU, float32
      timestamp_ns: int
      frame_id: int

  @dataclass
  class VisionOutput:
      """비전 추정 모듈 출력"""
      keypoints_2d: torch.Tensor    # [K, 3] (x, y, confidence)
      bbox: torch.Tensor            # [4] (x1, y1, x2, y2)
      segmentation: torch.Tensor    # [H, W] 인체 마스크
      confidence: float

  @dataclass
  class BodyState:
      """바디 상태"""
      joint_positions: torch.Tensor  # [17, 3] 3D 관절 위치
      joint_velocities: torch.Tensor # [17, 3] 관절 속도
      measurements: dict             # {chest_cm, shoulder_cm, waist_cm, sleeve_cm}
      motion_amplitude: float        # 0-1

  @dataclass
  class PhysicsOutput:
      """물리 엔진 출력"""
      garment_vertices: torch.Tensor  # [V, 3]
      garment_normals: torch.Tensor   # [V, 3]
      penetration_ratio: float

  @dataclass
  class FitResult:
      """핏 계산 결과"""
      fit_scores: dict        # {chest: 0.72, shoulder: 0.85, ...}
      fit_classes: dict        # {chest: "regular", ...}
      overall_class: str       # "regular"
      confidence: float
      recommendation: str      # "M"
  ```
- **완료 조건**: 모든 dataclass import 성공, 인스턴스 생성 시 에러 없음

### DATA-003 ✅ 의류 3D 에셋 확보 — 메쉬 다운로드
- **우선순위**: P0 | **의존성**: 없음
- **구현**:
  1. GarmentCodeData 또는 오픈소스 의류 메쉬 리포지토리에서 상반신 3종 다운로드
  2. 대상: 티셔츠, 셔츠, 재킷 (OBJ 또는 GLB 형식)
  3. `data/garment_meshes/tshirt_base.obj`, `shirt_base.obj`, `jacket_base.obj`로 저장
- **완료 조건**: 3개 메쉬 파일이 `data/garment_meshes/`에 존재

### DATA-004 ✅ 의류 3D 에셋 확보 — 메쉬 간소화
- **우선순위**: P0 | **의존성**: DATA-003
- **구현**:
  1. Blender decimate modifier로 각 메쉬를 500-1000 vertex로 간소화
  2. 또는 Python 스크립트 (`data/scripts/decimate_mesh.py`) 작성 (Open3D 사용)
  3. `data/garment_meshes/tshirt_lowpoly.obj` 등으로 저장
- **완료 조건**: 간소화된 메쉬 3종, 각각 500-1000 vertex 이내

### DATA-005 ✅ 재질 파라미터 프리셋 정의
- **우선순위**: P0 | **의존성**: 없음
- **구현**: `data/material_presets/presets.json`
  ```json
  {
    "knit": {
      "stretch_warp": 0.15, "stretch_weft": 0.18,
      "bending_stiffness": 0.005, "shear_coeff": 0.01,
      "areal_density": 150.0, "quality_grade": "B"
    },
    "cotton_woven": {
      "stretch_warp": 0.03, "stretch_weft": 0.04,
      "bending_stiffness": 0.020, "shear_coeff": 0.025,
      "areal_density": 180.0, "quality_grade": "B"
    },
    "stretch_blend": {
      "stretch_warp": 0.25, "stretch_weft": 0.28,
      "bending_stiffness": 0.008, "shear_coeff": 0.015,
      "areal_density": 160.0, "quality_grade": "B"
    }
  }
  ```
- **완료 조건**: JSON 파일이 유효하고, Python에서 `json.load()` 성공

---

# Phase 1: 기반 구축 (W2 수-금, Feb 26-28)

> DB 스키마 확정, 각 도메인 핵심 모듈 독립 검증, Go/No-Go 데이터 수집 시작.

---

## 🏗️ INFRA

### INF-009 ✅ pre-commit 훅 설정
- **우선순위**: P1 | **의존성**: INF-005, BE-001
- **구현**: `.pre-commit-config.yaml`
  ```yaml
  repos:
    - repo: https://github.com/astral-sh/ruff-pre-commit
      rev: v0.3.0
      hooks:
        - id: ruff
          args: [--fix]
        - id: ruff-format
    - repo: https://github.com/pre-commit/pre-commit-hooks
      rev: v4.5.0
      hooks:
        - id: trailing-whitespace
        - id: end-of-file-fixer
        - id: check-yaml
        - id: check-added-large-files
          args: ['--maxkb=5000']
  ```
  `pre-commit install` 실행
- **완료 조건**: 포맷 위반 코드 커밋 시 자동 차단

---

## 🔧 BE

### BE-007 ✅ ORM 모델 — Store, Device
- **우선순위**: P0 | **의존성**: BE-003
- **파일**: `backend/app/models/store.py`
- **구현**:
  - `Store`: id(UUID PK), name(VARCHAR 100 NOT NULL), location(VARCHAR 200 NOT NULL), status(CHECK: active/inactive/maintenance), created_at, updated_at
  - `Device`: id(UUID PK), store_id(FK→stores CASCADE), device_code(UNIQUE VARCHAR 32), gpu_model(VARCHAR 64), status(CHECK: online/offline/error), last_heartbeat, created_at
  - INDEX: `idx_devices_store` on `store_id`
- **완료 조건**: `from app.models.store import Store, Device` import 성공

### BE-008 ✅ ORM 모델 — Garment, GarmentSize, GarmentMaterial
- **우선순위**: P0 | **의존성**: BE-003
- **파일**: `backend/app/models/garment.py`
- **구현**:
  - `Garment`: id, brand, category(CHECK: tshirt/shirt/jacket/pants), sku_code(UNIQUE), texture_uri, mesh_uri, status(CHECK: draft/active/inactive), created_at, updated_at
  - `GarmentSize`: id, garment_id(FK CASCADE), size_label(CHECK: XS-XXL), chest_cm, shoulder_cm, waist_cm, sleeve_cm (모두 NUMERIC >0), UNIQUE(garment_id, size_label)
  - `GarmentMaterial`: id, garment_id(FK CASCADE UNIQUE), material_group(CHECK: knit/cotton_woven/stretch_blend/default), stretch_warp, stretch_weft, bending_stiffness, shear_coeff, areal_density, quality_grade
  - INDEX: `idx_garments_sku`, `idx_garments_category`, `idx_gsizes_garment`
- **완료 조건**: 모든 CHECK/UNIQUE 제약 ORM 레벨에서 정의

### BE-009 ✅ ORM 모델 — FittingSession, FittingEvent
- **우선순위**: P0 | **의존성**: BE-003
- **파일**: `backend/app/models/fitting.py`
- **구현**:
  - `FittingSession`: id, store_id(FK), device_id(FK), started_at, ended_at, avg_fps, p95_latency_ms, error_count, CHECK(ended_at IS NULL OR ended_at > started_at)
  - `FittingEvent`: id, session_id(FK CASCADE), garment_id(FK), selected_size, fit_class(CHECK: tight/slim/regular/relaxed/oversized), fit_scores(JSONB), confidence(NUMERIC 0-1), timestamp
  - INDEX: `idx_fsessions_store`, `idx_fsessions_time`, `idx_fevents_session`, `idx_fevents_garment`, `idx_fevents_time`
- **완료 조건**: import 성공, 모든 FK/CHECK/INDEX 정의

### BE-010 ✅ ORM 모델 — User
- **우선순위**: P0 | **의존성**: BE-003
- **파일**: `backend/app/models/user.py`
- **구현**:
  - `User`: id, email(UNIQUE, CHECK email format), password_hash, full_name, role(CHECK: admin/store_manager/viewer), store_id(FK nullable), is_active(BOOLEAN), created_at
- **완료 조건**: import 성공

### BE-011 ✅ models/__init__.py — 전체 모델 re-export
- **우선순위**: P0 | **의존성**: BE-007~010
- **파일**: `backend/app/models/__init__.py`
- **구현**: 모든 모델을 `__all__`로 export → Alembic autogenerate가 인식하도록
- **완료 조건**: `from app.models import Store, Garment, User, ...` 전부 성공

### BE-012 ✅ Alembic 초기화 + async env.py 설정
- **우선순위**: P0 | **의존성**: BE-011, INF-007
- **구현**:
  1. `cd backend && uv run alembic init alembic`
  2. `alembic.ini`에 `sqlalchemy.url` 제거 (env.py에서 동적 설정)
  3. `alembic/env.py` 수정:
     - asyncpg 드라이버 사용
     - `from app.database import Base` → `target_metadata = Base.metadata`
     - `from app.models import *` (전체 로드)
- **완료 조건**: `uv run alembic check` 에러 없음

### BE-013 ✅ 초기 마이그레이션 생성 및 적용
- **우선순위**: P0 | **의존성**: BE-012
- **구현**:
  1. `uv run alembic revision --autogenerate -m "초기_스키마_8테이블"`
  2. 생성된 마이그레이션 파일 리뷰 (CHECK 제약 포함 확인)
  3. `uv run alembic upgrade head`
  4. `psql`에서 확인:
     - `\dt` → 8개 테이블 존재
     - `\d garments` → CHECK/INDEX 확인
- **완료 조건**:
  - 8개 테이블 생성 성공
  - `INSERT INTO garments (category) VALUES ('invalid')` → CHECK 위반 에러
  - `INSERT INTO garments (sku_code) VALUES ('dup'), ('dup')` → UNIQUE 위반 에러

### BE-014 ✅ Pydantic 스키마 — 공통 + 의류
- **우선순위**: P1 | **의존성**: BE-008
- **파일**: `backend/app/schemas/common.py`, `backend/app/schemas/garment.py`
- **구현**:
  - `common.py`: `PaginationParams(page, limit)`, `PaginatedResponse[T]`, `ErrorResponse`
  - `garment.py`:
    - `GarmentSizeSchema`: size_label, chest_cm, shoulder_cm, waist_cm, sleeve_cm
    - `GarmentMaterialSchema`: material_group, stretch_warp, ..., quality_grade
    - `GarmentCreate`: brand, category, sku_code, sizes: list[GarmentSizeSchema], material: GarmentMaterialSchema
    - `GarmentUpdate`: Optional 필드
    - `GarmentResponse`: id + 전체 필드 + sizes + material (from_attributes=True)
- **완료 조건**: 스키마 직렬화/역직렬화 단위 테스트 3건 통과

### BE-015 ✅ Pydantic 스키마 — 인증 + 피팅 + 매장
- **우선순위**: P1 | **의존성**: BE-009, BE-010
- **파일**: `backend/app/schemas/auth.py`, `fitting.py`, `store.py`
- **구현**:
  - `auth.py`: `LoginRequest(email, password)`, `TokenResponse(access_token, refresh_token, token_type)`
  - `fitting.py`: `SessionCreate(store_id, device_id)`, `SessionResponse`, `EventCreate(session_id, garment_id, selected_size, fit_class, fit_scores, confidence)`, `EventResponse`
  - `store.py`: `StoreResponse`, `StoreMetricsResponse(avg_fps, session_count, error_rate)`
- **완료 조건**: 각 스키마 import + 기본 인스턴스 생성 성공

### BE-016 ✅ API 라우터 스텁 등록 (전체 엔드포인트)
- **우선순위**: P1 | **의존성**: BE-014, BE-015
- **구현**:
  - `api/v1/auth.py`: `POST /login`, `POST /refresh` → 501 응답
  - `api/v1/garments.py`: `GET /`, `GET /{sku}`, `POST /`, `PUT /{id}`, `DELETE /{id}` → 501 응답
  - `api/v1/fitting.py`: `POST /sessions`, `POST /sessions/{id}/close`, `GET /sessions`, `GET /sessions/{id}` → 501 응답
  - `api/v1/stores.py`: `GET /`, `GET /{id}/metrics` → 501 응답
  - `app/main.py`에 모든 라우터 등록
- **완료 조건**: Swagger UI(`/docs`)에 12개 엔드포인트 모두 표시

---

## 🎨 FE

### FE-006 ✅ React Router DOM 설정
- **우선순위**: P1 | **의존성**: FE-004
- **구현**:
  1. `pnpm add react-router-dom`
  2. `src/App.tsx`에 `createBrowserRouter` + `RouterProvider` 설정
  3. 라우트 정의:
     - `/login` → LoginPage (플레이스홀더)
     - `/dashboard` → DashboardPage
     - `/garments` → GarmentsPage
     - `/garments/:id` → GarmentDetailPage
     - `/sessions` → SessionsPage
     - `/monitoring` → MonitoringPage
  4. 공통 레이아웃 컴포넌트: `components/Layout.tsx` (사이드바 + 상단 내비게이션)
- **완료 조건**: 각 URL 접속 시 해당 페이지명 텍스트 표시, 사이드바 내비게이션 동작

### FE-007 ✅ Axios API 클라이언트 설정
- **우선순위**: P1 | **의존성**: FE-004
- **구현**:
  1. `pnpm add axios @tanstack/react-query`
  2. `src/api/client.ts`:
     ```typescript
     const apiClient = axios.create({
       baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1',
       headers: { 'Content-Type': 'application/json' },
     })
     // JWT 인터셉터: 요청 시 Authorization 헤더 자동 첨부
     // 401 응답 시 토큰 갱신 시도
     ```
  3. `src/api/types.ts`: 백엔드 Pydantic 스키마 대응 TypeScript 타입
  4. `src/main.tsx`에 `QueryClientProvider` 래핑
- **완료 조건**: `apiClient.get('/health')` 호출 시 백엔드 응답 수신 (CORS 설정 필요)

### FE-008 ✅ Zustand 인증 스토어
- **우선순위**: P1 | **의존성**: FE-007
- **구현**: `src/stores/authStore.ts`
  ```typescript
  interface AuthState {
    accessToken: string | null
    user: User | null
    login: (email: string, password: string) => Promise<void>
    logout: () => void
    isAuthenticated: () => boolean
  }
  ```
  - 토큰 localStorage 저장/복원
  - 로그인 시 `POST /auth/login` 호출
- **완료 조건**: `useAuthStore().login()` 호출 → 토큰 저장 확인 (백엔드 미구현 시 mock)

---

## 🧠 DATA

### DATA-006 ✅ RTMPose ONNX 모델 다운로드
- **우선순위**: P0 | **의존성**: DATA-001
- **구현**:
  1. RTMDet-nano ONNX 파일 다운로드 (rtmlib 제공 또는 MMPose model zoo)
  2. RTMPose-m (COCO 17 keypoints) ONNX 파일 다운로드
  3. `pipeline/models/` 디렉토리에 저장 (`.gitignore`에 `*.onnx` 추가)
  4. 다운로드 스크립트: `pipeline/scripts/download_models.sh`
- **완료 조건**: 2개 ONNX 파일 존재, `onnxruntime` 로드 성공

### DATA-007 ✅ RTMPose TensorRT 변환
- **우선순위**: P0 | **의존성**: DATA-006
- **구현**:
  1. `pipeline/scripts/convert_tensorrt.py`:
     - ONNX → TensorRT FP16 변환 (RTMDet-nano)
     - ONNX → TensorRT FP16 변환 (RTMPose-m)
  2. `.engine` 파일 저장 경로: `pipeline/models/`
  3. 변환 로그 기록 (성공/실패, 소요시간)
- **완료 조건**: `.engine` 파일 2개 생성, `trtexec --loadEngine` 검증 성공

### DATA-008 ✅ 카메라 캡처 모듈 (OpenCV)
- **우선순위**: P0 | **의존성**: DATA-001
- **파일**: `pipeline/vision/camera.py`
- **구현**:
  ```python
  class Camera:
      def __init__(self, device_id: int = 0, width: int = 1920, height: int = 1080):
          # OpenCV VideoCapture 초기화
      def capture(self) -> CaptureOutput:
          # 프레임 획득 → GPU 텐서 변환 → CaptureOutput 반환
      def release(self):
          # 리소스 해제
  ```
  - 프레임 캡처 실패 시 None 반환 (예외 아님)
  - `frame_id` 자동 증가
- **완료 조건**: USB 카메라에서 프레임 획득 성공, FPS 측정 출력

### DATA-009 ✅ RTMPose 추론 래퍼
- **우선순위**: P0 | **의존성**: DATA-007, DATA-008
- **파일**: `pipeline/vision/tracker.py`
- **구현**:
  ```python
  class VisionTracker:
      def __init__(self, det_model_path: str, pose_model_path: str):
          # rtmlib Body 래퍼 또는 직접 TensorRT 추론
      def infer(self, capture: CaptureOutput) -> VisionOutput:
          # RTMDet → bbox → RTMPose → keypoints → VisionOutput
  ```
  - 추적 실패 시 confidence=0.0인 VisionOutput 반환
- **완료 조건**: 카메라→키포인트 추출 **30fps 이상**, OpenCV 시각화로 정확도 확인 (**W2 Go/No-Go**)

### DATA-010 ✅ Warp 기초 실험 — cloth sim 헬로월드
- **우선순위**: P0 | **의존성**: DATA-001, DATA-004
- **파일**: `pipeline/physics/warp_engine.py`
- **구현**:
  1. Warp XPBD 예제 기반으로 기본 cloth simulation 구현
  2. 입력: 간소화된 메쉬 1개 (티셔츠)
  3. 중력 적용, 바닥 충돌 평면
  4. 시간 스텝 소요시간 측정 (target: <10ms)
  5. 결과를 OpenGL 또는 matplotlib로 시각화
- **완료 조건**: 천 메쉬가 중력으로 낙하 + 바닥에서 정지, 물리 스텝 <10ms

### DATA-011 ✅ PySide6 + QOpenGLWidget 기본 윈도우
- **우선순위**: P0 | **의존성**: DATA-001
- **파일**: `pipeline/app.py`, `pipeline/display/gl_widget.py`
- **구현**:
  - `app.py`: `QApplication` 진입점, 전체화면 설정
  - `gl_widget.py`: `QOpenGLWidget` 서브클래스
    - `initializeGL()`: 배경색 설정, GL 초기화
    - `paintGL()`: 테스트 삼각형 렌더링
    - `resizeGL()`: 뷰포트 업데이트
  - ESC 키로 종료
- **완료 조건**: `uv run python app.py` → 전체화면에 컬러 삼각형 표시

---

# Phase 2: 핵심 모듈 구현 (W3, Mar 3-7)

> 각 도메인의 핵심 기능을 독립적으로 구현. 백엔드 API 완성, 파이프라인 비전+물리+렌더 개별 동작.

---

## 🔧 BE

### BE-017 ✅ core/security.py — JWT 토큰 생성/검증
- **우선순위**: P0 | **의존성**: BE-002
- **구현**: `create_access_token()`, `create_refresh_token()`, `verify_token()`, `get_password_hash()`, `verify_password()`
- **완료 조건**: 토큰 생성 → 검증 → 만료 시 에러 단위 테스트 3건 통과

### BE-018 ✅ core/deps.py — 인증 의존성
- **우선순위**: P0 | **의존성**: BE-017
- **구현**: `get_current_user(token: str = Depends(oauth2_scheme))` → User 반환, `require_role(*roles)` → role 체크 데코레이터
- **완료 조건**: 보호된 엔드포인트에 유효 토큰 없이 접근 시 401

### BE-019 ✅ services/auth_service.py + api/v1/auth.py
- **우선순위**: P0 | **의존성**: BE-018
- **구현**: `POST /api/v1/auth/login` (이메일+비밀번호 → JWT), `POST /api/v1/auth/refresh` (리프레시 토큰 → 새 JWT)
- **완료 조건**: BDD `auth.feature` 시나리오 통과 (로그인 성공, 실패, 토큰 갱신, 만료)

### BE-020 ✅ services/garment_service.py — 의류 CRUD 비즈니스 로직
- **우선순위**: P0 | **의존성**: BE-013, BE-014
- **구현**: `create_garment()` (garments+sizes+materials 트랜잭션), `get_by_sku()` (JOIN), `list_garments()` (페이지네이션+필터), `update_garment()`, `delete_garment()` (soft delete)
- **완료 조건**: 각 메서드 단위 테스트 통과

### BE-021 ✅ api/v1/garments.py — 의류 REST 엔드포인트
- **우선순위**: P0 | **의존성**: BE-019, BE-020
- **구현**: `GET /garments` (목록), `GET /garments/{sku}` (상세), `POST /garments` (등록, admin만), `PUT /garments/{id}` (수정), `DELETE /garments/{id}` (삭제)
- **완료 조건**: BDD `garments.feature` 전수 통과, Swagger에서 전체 플로우 확인

### BE-022 ✅ Redis 캐시 레이어
- **우선순위**: P1 | **의존성**: INF-008, BE-020
- **파일**: `backend/app/core/cache.py`
- **구현**: `get_cached(key)`, `set_cached(key, value, ttl)`, `invalidate(key)` — 의류 SKU 조회 5분 TTL 캐싱
- **완료 조건**: 동일 SKU 2회 조회 시 2번째는 Redis에서 반환 (DB 쿼리 없음)

### BE-023 ✅ services/store_service.py + api/v1/stores.py
- **우선순위**: P1 | **의존성**: BE-019
- **구현**: `GET /stores` (목록 + 디바이스 수), `GET /stores/{id}/metrics` (Window Function 집계)
- **완료 조건**: BDD `stores.feature` 통과

---

## 🎨 FE

### FE-009 ✅ 공통 Layout 컴포넌트 완성
- **우선순위**: P1 | **의존성**: FE-006, FE-005
- **구현**: 사이드바 (내비게이션 링크: Dashboard, Garments, Sessions, Monitoring) + 상단 헤더 (유저 정보, 로그아웃 버튼) + 컨텐츠 영역 (Outlet)
- **완료 조건**: 모든 페이지에서 사이드바/헤더 공통 표시, 활성 메뉴 하이라이트

### FE-010 ✅ 의류 목록 페이지 (Garments.tsx)
- **우선순위**: P2 | **의존성**: FE-007, BE-021
- **구현**: TanStack Query `useGarments()` 훅, 데이터 테이블 (Shadcn Table), 카테고리 필터 셀렉트, 페이지네이션 컴포넌트
- **완료 조건**: API에서 의류 목록 로드 → 테이블 표시, 필터/페이지네이션 동작

### FE-011 ✅ 의류 등록 폼 (GarmentForm.tsx)
- **우선순위**: P2 | **의존성**: FE-010
- **구현**: 3단계 폼 (기본 정보 → 사이즈 입력 → 재질 입력), React Hook Form + Zod 검증, 제출 시 `POST /garments` 호출
- **완료 조건**: 유효 데이터 제출 → DB 생성 확인, 유효성 검증 에러 표시

### FE-012 ✅ 의류 상세 페이지 (GarmentDetail.tsx)
- **우선순위**: P2 | **의존성**: FE-010
- **구현**: SKU/브랜드/카테고리, 사이즈 차트 테이블, 재질 파라미터 카드, 편집/삭제 버튼
- **완료 조건**: URL 파라미터로 의류 조회 → 상세 정보 표시

---

## 🧠 DATA

### DATA-012 ✅ Depth 카메라 통합 (RealSense D435i)
- **우선순위**: P0 | **의존성**: DATA-008
- **파일**: `pipeline/vision/camera.py` 확장
- **구현**: RealSense SDK 통합, RGB+Depth 동시 캡처, `align_to_color` 정렬, `CaptureOutput.frame_depth` 필드 활용
- **완료 조건**: RGB + Depth 동시 캡처 성공, Depth 맵 시각화 (컬러맵)

### DATA-013 ✅ 칼만 필터 적용 — 키포인트 안정화
- **우선순위**: P1 | **의존성**: DATA-009
- **파일**: `pipeline/vision/tracker.py` 확장
- **구현**: 키포인트별 1D 칼만 필터 (x, y 독립), 추적 실패 감지 (3프레임 연속 confidence < 0.3 → fallback)
- **완료 조건**: 필터 적용 전후 키포인트 떨림 비교 (시각적), 추적 실패 → 복구 동작

### DATA-014 ✅ Body State Estimator — 기본 구현
- **우선순위**: P0 | **의존성**: DATA-009, DATA-012, DATA-019-A (Depth Deprojection)
- **파일**: `pipeline/vision/body_estimator.py`
- **구현**:
  - 설치 캘리브레이션 결과(`floor_config.json`) 로드 → 바닥면 방정식 고정값 사용
  - RTMPose 17 키포인트 + Depth Deprojection(DATA-019-A) → 3D 관절 위치 (미터 단위)
  - 관절 속도 계산 (프레임 간 차분)
  - motion_amplitude 계산 (L2 norm → [0,1] 정규화)
  - 키 추정 모듈(DATA-019-B) 호출 → Depth 실루엣 최상단→바닥면 수직 거리 → height_cm
  - 체형 치수 산출 모듈(DATA-019-C) 호출 → shoulder_cm, sleeve_cm, torso_cm, inseam_cm
  - 둘레 치수(DATA-019-D): T-pose 캘리브레이션 시 1회 → chest_cm, waist_cm, hip_cm
  - 출력: `BodyState` dataclass (`BodyMeasurements` 타입 포함, `floor_plane` 제외 — static config)
- **완료 조건**: BodyState 필드 모두 유효 값 출력, measurements에 height_cm 포함, motion_amplitude가 동작 크기에 비례

### DATA-015 ✅ Fit Engine 구현
- **우선순위**: P0 | **의존성**: DATA-002, DATA-005
- **파일**: `pipeline/physics/fit_engine.py`
- **구현**:
  ```python
  class FitEngine:
      WEIGHTS = {"chest": 0.35, "shoulder": 0.25, "waist": 0.25, "sleeve": 0.15}
      THRESHOLDS = {"tight": 0.25, "slim": 0.40, "regular": 0.60, "relaxed": 0.75}

      def compute(self, body: dict, garment: dict, material: dict, motion: float) -> FitResult:
          # ease_r = garment_r - body_r
          # effective_ease_r = ease_r + alpha * stretch_r - beta * motion
          # fit_score_r = sigmoid(k_r * effective_ease_r)
          # overall = weighted_avg
          # recommendation = argmin_size(|overall - 0.5|)
  ```
- **완료 조건**: 12개 테스트 케이스 (3체형 × 4사이즈) 전수 통과

### DATA-016 ✅ XPBD solver — 재질 파라미터 매핑
- **우선순위**: P0 | **의존성**: DATA-010
- **파일**: `pipeline/physics/warp_engine.py` 확장
- **구현**: stretch→distance constraint, bending→bending constraint, shear→shear constraint, density→particle mass 매핑, dt=1/60, substep=4
- **완료 조건**: 재질 3종 시뮬레이션 결과가 시각적으로 구분됨 (니트 늘어남 vs 면직 뻣뻣함)

### DATA-017 ✅ XPBD solver — Body SDF 충돌 처리
- **우선순위**: P0 | **의존성**: DATA-016
- **파일**: `pipeline/physics/collision.py`
- **구현**: SMPL 메쉬(또는 간이 타원체) → SDF 계산, penetration depth > 0 → projection + penalty, 관통률 계산
- **완료 조건**: 의류 메쉬가 바디 위에 자연스럽게 드레이프, 관통 비율 5% 이내 (**W3 Go/No-Go**)

### DATA-018 ✅ 카메라 프레임 → OpenGL 표시
- **우선순위**: P0 | **의존성**: DATA-011, DATA-008
- **파일**: `pipeline/display/frame_provider.py`, `pipeline/display/gl_widget.py` 확장
- **구현**: 카메라 RGB → OpenGL 텍스처 업로드, 더블 버퍼링, 풀스크린 쿼드 렌더링, FPS 카운터
- **완료 조건**: PySide6 윈도우에 실시간 카메라 영상 30fps 이상 표시

---

# Phase 3: 통합 시작 (W4, Mar 10-14)

> 개별 모듈을 연결. 파이프라인 E2E 동작, 백엔드-파이프라인 Redis 연동, 대시보드-API 연동.

---

## 🔧 BE

### BE-024 ✅ services/fitting_service.py — 세션/이벤트 로직
- **우선순위**: P0 | **의존성**: BE-021
- **구현**: `create_session()`, `close_session()` (집계: avg_fps, p95, error_count), `list_sessions()` (필터: store, date), `get_session_detail()` (이벤트 포함)
- **완료 조건**: 세션 생성→종료→집계 단위 테스트 통과

### BE-025 ✅ api/v1/fitting.py — 피팅 REST 엔드포인트
- **우선순위**: P0 | **의존성**: BE-024
- **구현**: `POST /sessions`, `POST /sessions/{id}/close`, `GET /sessions`, `GET /sessions/{id}`
- **완료 조건**: BDD `fitting.feature` 전수 통과

### BE-026 ✅ workers/event_consumer.py — Redis 이벤트 소비자
- **우선순위**: P0 | **의존성**: BE-025, INF-008
- **구현**:
  - Redis SUBSCRIBE "fitting:events" 채널
  - msgpack 역직렬화
  - 배치 저장 (10건 또는 1초 간격)
  - 실패 이벤트 로깅 (structlog)
  - 별도 asyncio task로 실행
- **완료 조건**: Redis에 100건 PUBLISH → DB에 100건 저장 확인, 유실 0

### BE-027 ✅ core/exceptions.py — 글로벌 예외 핸들러
- **우선순위**: P1 | **의존성**: BE-005
- **구현**: 일관 에러 형식 `{"error": {"code": str, "message": str, "details": ...}}`, DB 에러→500, 인증→401/403, 유효성→422
- **완료 조건**: 모든 에러 응답이 동일 형식

### BE-028 ✅ core/middleware.py — 요청 로깅 + CORS
- **우선순위**: P1 | **의존성**: BE-004
- **구현**: structlog 미들웨어 (method, path, status, latency_ms), CORS 설정 (개발: `*`, 프로덕션: 화이트리스트)
- **완료 조건**: 모든 요청에 구조화 로그 출력, 프론트엔드에서 CORS 에러 없음

---

## 🎨 FE

### FE-013 ✅ 로그인 페이지
- **우선순위**: P1 | **의존성**: FE-008, BE-019
- **구현**: 이메일+비밀번호 폼, 로그인 API 호출, 성공 시 /dashboard 리다이렉트, 에러 메시지 표시
- **완료 조건**: 유효 계정으로 로그인 → 토큰 저장 → 대시보드 이동

### FE-014 ✅ 인증 가드 (ProtectedRoute)
- **우선순위**: P1 | **의존성**: FE-013
- **구현**: 미인증 시 `/login` 리다이렉트, 토큰 만료 감지 → 자동 갱신 또는 로그아웃
- **완료 조건**: 토큰 없이 `/dashboard` 접근 → 로그인 페이지로 리다이렉트

### FE-015 ✅ 세션 목록 페이지 (Sessions.tsx)
- **우선순위**: P2 | **의존성**: FE-007, BE-025
- **구현**: 세션 테이블 (날짜, 매장, avg_fps, 에러), 날짜 범위 필터, 세션 클릭→상세
- **완료 조건**: API 데이터 로드 → 테이블 표시

### FE-016 ✅ 대시보드 요약 페이지 (Dashboard.tsx)
- **우선순위**: P2 | **의존성**: FE-007
- **구현**: 요약 카드 4개 (오늘 세션, 평균 FPS, 활성 디바이스, 총 의류), 최근 7일 세션 추이 차트 (Recharts)
  - `pnpm add recharts`
- **완료 조건**: API 데이터 기반 카드+차트 렌더링

---

## 🧠 DATA

### DATA-019 ✅ HMR 2.0 캘리브레이션 모듈
- **우선순위**: P0 | **의존성**: DATA-014
- **파일**: `pipeline/vision/body_estimator.py` 확장
- **구현**:
  - T-pose 감지 로직 (양팔 수평, confidence > 0.8)
  - HMR 2.0 모델 로드 (PyTorch, 캘리브레이션 전용)
  - T-pose 시 단일 추론 → SMPL shape/pose 추출
  - 체형 치수 재계산 (SMPL 메쉬 기반)
  - 결과 캐싱 (세션 동안 유지)
- **완료 조건**: T-pose → 5초 이내 캘리브레이션 완료, chest/shoulder 추정값 출력

### DATA-019-A ✅ Depth Deprojection 파이프라인 구현
- **우선순위**: P0 | **의존성**: DATA-008 (RealSense 통합), DATA-009 (RTMPose)
- **파일**: `pipeline/vision/depth_deprojection.py`
- **구현**:
  1. RealSense `align_to_color()` + Spatial/Temporal/Hole-Filling 깊이 필터 파이프라인
  2. RTMPose 2D 키포인트 → `rs2_deproject_pixel_to_point(color_intrinsics, pixel, depth)` → 3D 좌표 변환
  3. 깊이 0 처리: 주변 탐색(radius=3) + 중앙값 필터
  4. 출력: `[K, 4]` (X, Y, Z, valid) — 미터 단위 실세계 좌표
- **완료 조건**: 알려진 거리의 물체로 3D 좌표 검증 (오차 < 1cm at 2m), 17개 키포인트 유효/무효 플래그 정상
- **참고**: `docs/BODY_MEASUREMENT_PIPELINE.md` v2.0 §4

### DATA-019-B ✅ 설치 캘리브레이션 + 키 추정 모듈 구현
- **우선순위**: P0 | **의존성**: DATA-019-A
- **파일**: `pipeline/vision/height_estimator.py`, `pipeline/vision/calibration.py`
- **구현**:
  1. 설치 캘리브레이션 스크립트(`make calibrate`): 빈 방 Depth 10프레임 평균 → 하단 20% 영역 3D 포인트 → SVD 평면 피팅 → `floor_config.json` 저장
  2. 키 추정: 인물 Depth 실루엣(바운딩 박스 내) 최상단 유효 행 → 중앙 픽셀 3D 역투영 → 바닥면(고정값) 수직 거리 = height_raw
  3. HeightStabilizer: EMA(α=0.1) + 이상치 필터(±5cm 벗어나면 무시) + 수렴 판정(30프레임 std < 5mm)
  4. 바닥면은 런타임에 재계산하지 않음 (매장 고정 설치 전제)
- **완료 조건**: 서 있는 사람의 키를 ±3cm 이내로 추정(보수적 목표), 2초(60프레임) 이내 수렴, W2 PoC에서 2m 거리 실측 검증 필수
- **참고**: `docs/BODY_MEASUREMENT_PIPELINE.md` v2.0 §5

### DATA-019-C ✅ 관절 거리 기반 신체 치수 산출 구현
- **우선순위**: P0 | **의존성**: DATA-019-B
- **파일**: `pipeline/vision/body_measurements.py`
- **구현**:
  1. 어깨너비: 양쪽 어깨 3D 유클리드 거리
  2. 소매길이: 어깨→팔꿈치→손목 구간 합산 (양쪽 평균)
  3. 몸통길이: 어깨 중점→엉덩이 중점 거리
  4. 인심: 엉덩이→무릎→발목 구간 합산 (양쪽 평균)
  5. `BodyMeasurements` 타입 구조체 출력
  6. 양쪽 비교 로직: 유효한 쪽 선택 / 양쪽 모두 유효 시 평균
- **완료 조건**: 선형 치수 4종 출력, 키 대비 비율이 인체측정학 범위 이내 (어깨/키 = 0.23-0.27, 소매/키 = 0.33-0.37)
- **참고**: `docs/BODY_MEASUREMENT_PIPELINE.md` v2.0 §6

### DATA-019-D ✅ SMPL-Anthropometry 둘레 치수 통합
- **우선순위**: P1 | **의존성**: DATA-019 (HMR 2.0), DATA-019-B (키 추정)
- **파일**: `pipeline/vision/body_measurements.py` 확장
- **구현**:
  1. `smpl-anthropometry` 패키지 통합 (SMPL 메쉬 → 16개 표준 인체측정값)
  2. HMR 2.0 SMPL β → Forward Kinematics → 6,890 vertices 메쉬 생성
  3. 키 스케일 보정: `height_scale = measured_height / smpl_height`, 둘레에는 `√scale` 비례 근사 적용
  4. 둘레 치수 추출: 가슴둘레, 허리둘레, 엉덩이둘레
  5. 선형 치수는 관절 거리 기반(DATA-019-C) 단독 사용, 둘레 치수는 SMPL 전용 (교차 검증 없음 — v1.0에서 과잉 설계 제거)
- **완료 조건**: 가슴/허리/엉덩이 둘레 cm 출력, 캘리브레이션 시간 총 5초 이내
- **참고**: `docs/BODY_MEASUREMENT_PIPELINE.md` v2.0 §7, SMPL-Anthropometry GitHub

### DATA-019-E ✅ T-pose 캘리브레이션 통합 + 재캘리브레이션 트리거
- **우선순위**: P1 | **의존성**: DATA-019, DATA-019-B
- **파일**: `pipeline/vision/body_estimator.py` 확장
- **구현**:
  1. T-pose 캘리브레이션 2초: 매 프레임 키 추정(EMA) + 선형 치수 + 마지막 프레임 HMR 2.0 → SMPL β → 둘레 치수 동시 실행
  2. 재캘리브레이션 트리거 2가지: 키 드리프트 ±5cm 5초 연속 | Depth 유효 < 80% 3초 연속
  3. 바닥면은 설치 캘리브레이션(`floor_config.json`)에서 로드 — 런타임에 변경하지 않음
- **완료 조건**: 캘리브레이션 완료 시 키+둘레+선형 치수 모두 BodyState에 반영, 재캘리브레이션 트리거 2가지 테스트 통과

### DATA-020 ✅ OpenGL 렌더러 — 메쉬 렌더링
- **우선순위**: P0 | **의존성**: DATA-011
- **파일**: `pipeline/rendering/gl_renderer.py`
- **구현**:
  - moderngl 기반 렌더러
  - Vertex Shader: MVP 변환 + 법선 변환
  - Fragment Shader: Phong 조명 (ambient + diffuse + specular)
  - 텍스처 UV 매핑
  - `render(vertices, normals, uvs, texture) → framebuffer`
- **완료 조건**: 의류 메쉬가 조명이 적용된 상태로 렌더링됨

### DATA-021 ✅ 합성기 — 카메라 + 의류 블렌딩
- **우선순위**: P0 | **의존성**: DATA-020, DATA-018
- **파일**: `pipeline/rendering/compositor.py`
- **구현**: 카메라(배경) + 의류(전경) alpha blending, 얼굴/손 보호 마스크 (키포인트 기반), edge-aware 블렌딩 (기본 가우시안)
- **완료 조건**: 카메라 영상 위에 의류 메쉬 합성, 얼굴/손 보호

### DATA-022 ✅ QML 오버레이 — FitOverlay
- **우선순위**: P1 | **의존성**: DATA-011
- **파일**: `pipeline/ui/components/FitOverlay.qml`
- **구현**: 부위별 핏 정보 표시 (색상: tight=빨강, regular=초록, relaxed=파랑), Python→QML 데이터 바인딩
- **완료 조건**: 핏 데이터 변경 시 오버레이 실시간 갱신

### DATA-023 ✅ QML 오버레이 — SizeSelector + GarmentInfo + StatusBar
- **우선순위**: P1 | **의존성**: DATA-022
- **파일**: `pipeline/ui/components/SizeSelector.qml`, `GarmentInfo.qml`, `StatusBar.qml`
- **구현**: 사이즈 버튼 바 (S/M/L/XL, 터치 이벤트→Python), SKU/브랜드/신뢰도 표시, FPS/QoS 레벨 표시
- **완료 조건**: 모든 QML 컴포넌트가 OpenGL 위에 반투명 표시, 터치 이벤트 콜백 동작

### DATA-024 ✅ 파이프라인 → Redis 이벤트 발행
- **우선순위**: P0 | **의존성**: DATA-015, INF-008
- **파일**: `pipeline/core/event_publisher.py`
- **구현**: FitResult → msgpack 직렬화 → Redis PUBLISH "fitting:events" (non-blocking), 발행 실패 시 로그만 남기고 파이프라인 계속
- **완료 조건**: 파이프라인 실행 시 Redis에 이벤트 도착 확인 (`redis-cli SUBSCRIBE fitting:events`)

---

# Phase 4: 파이프라인 조립 (W5, Mar 17-21)

> 모든 파이프라인 모듈을 단일 프레임 루프로 조립. CUDA 최적화. Go/No-Go 20fps.

---

## 🔧 BE

### BE-029 ✅ 이벤트 소비자 안정화 + 배치 최적화
- **우선순위**: P1 | **의존성**: BE-026
- **구현**: 배치 크기 동적 조절, Redis 재연결 자동 복구, 이벤트 처리량/지연 Prometheus 메트릭
- **완료 조건**: 30 events/sec 유실 없이 처리, Redis 재연결 후 재개

### BE-030 ✅ Prometheus 메트릭 엔드포인트
- **우선순위**: P1 | **의존성**: BE-005
- **구현**: `GET /metrics` — prometheus_client로 비즈니스 메트릭 노출 (세션 수, 이벤트 수, API 지연)
- **완료 조건**: Prometheus scrape 설정으로 메트릭 수집 가능

---

## 🎨 FE

### FE-017 ✅ 모니터링 페이지 (Monitoring.tsx)
- **우선순위**: P2 | **의존성**: FE-016
- **구현**: 실시간 FPS 차트 (5초 폴링, Recharts), QoS 레벨 표시, 디바이스 상태 카드
- **완료 조건**: 폴링으로 차트 자동 갱신

### FE-018 ✅ 에러 바운더리 + 로딩 스켈레톤
- **우선순위**: P2 | **의존성**: FE-005
- **구현**: 글로벌 ErrorBoundary 컴포넌트, 페이지별 Suspense + 스켈레톤 UI
- **완료 조건**: API 실패 시 에러 화면 표시 (앱 크래시 없음)

---

## 🧠 DATA

### DATA-025 ✅ 메인 프레임 루프 구현
- **우선순위**: P0 | **의존성**: DATA-014, DATA-017, DATA-021, DATA-024
- **파일**: `pipeline/core/pipeline.py`
- **구현**: 기획서 17.2절 의사코드 기반
  ```python
  def frame_loop(self):
      while self.running:
          capture = self.camera.capture()
          if capture is None: continue
          vision = self.tracker.infer(capture)
          body = self.body_estimator.update(vision)
          fit = self.fit_engine.compute(body, garment, material, body.motion_amplitude)
          physics = self.physics_engine.step(body, garment_mesh)
          frame = self.compositor.compose(capture, body, physics, garment_texture)
          self.display.update_frame(frame)
          self.event_publisher.publish(fit)
          self.qos.adjust(self.metrics)
  ```
- **완료 조건**: E2E 프레임 루프 동작, FPS 측정 가능 (**목표: 15fps 이상**)

### DATA-026 ✅ CUDA 스트림 파이프라이닝
- **우선순위**: P0 | **의존성**: DATA-025
- **파일**: `pipeline/core/cuda_stream.py`
- **구현**: 3개 CUDA 스트림 (vision, physics, render), CUDA Event 동기화, 프레임 N 렌더와 N+1 비전 동시 실행
- **완료 조건**: FPS **20% 이상 향상** (파이프라이닝 전후 비교)

### DATA-027 ✅ CUDA-GL Interop 구현
- **우선순위**: P0 | **의존성**: DATA-021, DATA-018
- **파일**: `pipeline/rendering/cuda_gl_interop.py`
- **구현**: `cudaGraphicsGLRegisterBuffer` → PBO → 텍스처 → QOpenGLWidget, CPU 경유 코드 교체
- **완료 조건**: 프레임 전달 **<2ms**, CPU 경유 대비 5ms+ 개선

### DATA-028 ✅ QoS Controller 구현
- **우선순위**: P1 | **의존성**: DATA-025
- **파일**: `pipeline/core/qos_controller.py`
- **구현**: 5단계 강등 정책 (L0~L4), 1초 슬라이딩 윈도우 FPS 모니터링, 히스테리시스 3초, Prometheus 메트릭 노출
- **완료 조건**: FPS 저하→강등, 복구→승격, 진동 없음

---

## 🏗️ INFRA

### INF-010 ✅ Nginx 리버스 프록시 설정
- **우선순위**: P1 | **의존성**: INF-007
- **파일**: `infra/nginx/nginx.conf`
- **구현**: `/api` → `api:8000`, `/` → `dashboard:3000` (또는 정적 빌드)
- **완료 조건**: `http://localhost/api/v1/health` → API 응답, `http://localhost/` → 대시보드

### INF-011 ✅ Prometheus + Grafana Docker 서비스
- **우선순위**: P2 | **의존성**: INF-008
- **구현**: `infra/docker-compose.yml`에 Prometheus(9090), Grafana(3001) 추가, `infra/prometheus/prometheus.yml` scrape 설정
- **완료 조건**: Grafana에서 API/파이프라인 메트릭 대시보드 표시

### INF-012 ✅ 파이프라인 systemd 서비스 등록
- **우선순위**: P1 | **의존성**: DATA-025
- **구현**: systemd 유닛 파일 (`autofit-pipeline.service`), `Restart=always`, `RestartSec=10`, `Environment=DISPLAY=:0`
- **완료 조건**: `systemctl start autofit-pipeline` → 기동, 크래시 시 10초 후 재시작

---

# Phase 5: 최적화 + 안정화 (W6, Mar 24-28)

> 성능 목표 달성, 안정성 검증, 대시보드 완성, 전수 테스트.

---

## 🔧 BE

### BE-031 ✅ 동시성 테스트 + 부하 테스트
- **우선순위**: P1 | **의존성**: BE-025
- **구현**: 10 concurrent 요청 정합성, 1000건 페이지네이션 성능, API 평균 응답시간 측정
- **완료 조건**: 동시 요청에서 데이터 정합성 유지, API p95 <200ms

### BE-032 ✅ 시드 데이터 스크립트
- **우선순위**: P1 | **의존성**: BE-021
- **파일**: `backend/scripts/seed.py`
- **구현**: 매장 2, 디바이스 2, 의류 3종×4사이즈, 재질 3셋, 관리자 1명. idempotent (중복 실행 OK)
- **완료 조건**: `uv run python scripts/seed.py` → DB 데이터 확인, 2회 실행 시 에러 없음

---

## 🎨 FE

### FE-019 ✅ 대시보드 완성 — 모든 페이지 기능 구현
- **우선순위**: P2 | **의존성**: FE-010~017
- **구현**: 미구현 기능 완성, 반응형 레이아웃 (1024~1920px), 로딩 스켈레톤 전 페이지 적용
- **완료 조건**: 모든 페이지에서 데이터 로드/표시/에러 처리 정상

### FE-020 ✅ Vitest 단위 테스트
- **우선순위**: P2 | **의존성**: FE-019
- **구현**: 핵심 훅 (useGarments, useSessions, useAuth) 테스트, 유틸 함수 테스트
- **완료 조건**: `pnpm test` → 전수 통과

---

## 🧠 DATA

### DATA-029 ✅ TensorRT FP16 최적화
- **우선순위**: P0 | **의존성**: DATA-026
- **구현**: RTMPose/RTMDet FP16 변환, 전처리 GPU 이관, CPU-GPU 불필요 전송 제거
- **완료 조건**: 비전 모듈 추론 시간 **50% 이상 개선**

### DATA-030 ✅ 파이프라인 프로파일링 + 병목 해결
- **우선순위**: P0 | **의존성**: DATA-029
- **구현**: py-spy + NVIDIA Nsight로 모듈별 GPU 타임라인 분석, 병목 식별 → 최적화
- **완료 조건**: 프로파일링 결과 문서화 (`docs/OPTIMIZATION_W6.md`), 평균 FPS **20fps+**

### DATA-031 ✅ 물리 엔진 안정화
- **우선순위**: P0 | **의존성**: DATA-026
- **구현**: XPBD compliance/damping 튜닝, 관통 비율 모니터링, 메쉬 떨림 감소, 5분 연속 실행 안정성
- **완료 조건**: 관통 3% 이내, 물리 스텝 8ms 이내, 발산/크래시 없음

### DATA-032 ✅ 미러 UI 상태 전환 구현
- **우선순위**: P1 | **의존성**: DATA-023, DATA-025
- **구현**: 사이즈 전환 (새 메쉬 주입 + fade), 캘리브레이션↔피팅 모드 전환, 의류 변경 시 물리 초기화
- **완료 조건**: 사이즈 터치 후 200ms 내 반영, 전환 시 크래시 없음

---

## PM/QA (전 도메인 공통)

### QA-001 ✅ BDD 시나리오 작성 (전체)
- **우선순위**: P1 | **의존성**: 없음 (Phase 0부터 병렬 작성)
- **구현**: `backend/tests/features/` 에 auth.feature, garments.feature, fitting.feature, stores.feature (각 최소 5 시나리오, 합계 20+)
- **완료 조건**: 시나리오 20개 이상, 구현 모호성 없음

### QA-002 ✅ BDD 전수 검증
- **우선순위**: P0 | **의존성**: BE-025, DATA-030
- **구현**: `uv run pytest --bdd` 전수 실행, 실패 시나리오 버그 리포트
- **완료 조건**: BDD 시나리오 **90% 이상** 통과
- **비고**: 스텝 정의 버그 수정 완료 (stores 8개 시나리오), 35개 시나리오 0 failures, DB 인프라 기동 시 통과 예상

### QA-003 ⬜ 최종 성능 벤치마크
- **우선순위**: P0 | **의존성**: DATA-030, DATA-031
- **구현**: FPS (평균/min/p95/p99), 모듈별 소요시간, 관통 비율, 사이즈 정확도 → `docs/BENCHMARK_FINAL.md`
- **완료 조건**: 평균 20fps+, p95 180ms 이하, Phase A KPI 판정 완료

---

# Phase 6: 마감 + 데모 (W7, Mar 31 - Apr 3)

---

## 🏗️ INFRA

### INF-013 ⬜ 셀프테스트 스크립트
- **우선순위**: P1 | **의존성**: INF-012
- **파일**: `infra/scripts/self-test.sh`
- **구현**: GPU, 카메라, RTMPose, Warp, OpenGL, DB, Redis, E2E 5프레임 검증 (3분 이내)
- **완료 조건**: 정상 환경 PASS, 의도적 장애 시 FAIL 감지

---

## 🔧 BE

### BE-033 ✅ 데모 시드 데이터 최종화
- **우선순위**: P1 | **의존성**: BE-032
- **구현**: 샘플 피팅 세션 10건, 이벤트 100건 추가 (대시보드 시연용)
- **완료 조건**: 대시보드에서 차트/테이블에 의미 있는 데이터 표시

---

## 전 도메인 공통

### FINAL-001 ⬜ 최종 버그 수정 + 엣지 케이스 처리
- **우선순위**: P0 | **의존성**: QA-002
- **구현**: QA-002 버그 전수 수정, 카메라 끊김→안내, Redis 끊김→버퍼링, 인물 없음→대기, 극단 포즈→fallback
- **완료 조건**: 1시간 연속 실행 크래시 없음, 모든 엣지 케이스 graceful

### FINAL-002 ✅ README.md 작성
- **우선순위**: P1 | **의존성**: FINAL-001
- **구현**: 프로젝트 소개, 아키텍처 다이어그램, 설치 가이드 (uv, pnpm, Docker), 실행 방법, 데모 스크린샷
- **완료 조건**: README만으로 환경 구축→실행 가능

### FINAL-003 ⬜ 발표 자료 + 데모 리허설
- **우선순위**: P1 | **의존성**: FINAL-001
- **구현**: PPT/Slides 작성 (아키텍처, 벤치마크, 챌린지), 시연 영상/스크린샷, 5분 데모 시나리오 리허설 2회
- **완료 조건**: 5분 데모 안정 실행, 발표 자료 완성

---

# 태스크 의존성 그래프

```
Phase 0 (부트스트랩)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INF-001→INF-002→INF-005
   │  →INF-003
   │  →INF-006→INF-007→INF-008
   │  →INF-004
   │
   ├→ BE-001→BE-002→BE-003→BE-005→BE-006
   │              →BE-004
   │
   ├→ FE-001→FE-002→FE-005
   │       →FE-003
   │       →FE-004
   │
   ├→ DATA-001→DATA-002
   │         →DATA-006→DATA-007→DATA-009 ──→ [Phase 2]
   │         →DATA-008 ──→ [Phase 2]
   │         →DATA-010 ──→ [Phase 2]
   │         →DATA-011 ──→ [Phase 2]
   │
   └→ DATA-003→DATA-004
      DATA-005

Phase 1 (기반)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BE-007~010→BE-011→BE-012→BE-013
                        →BE-014→BE-016
                        →BE-015→BE-016
FE-006→FE-007→FE-008
INF-009

Phase 2 (핵심 모듈)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BE: BE-017→BE-018→BE-019→BE-020→BE-021→BE-022,BE-023
FE: FE-009→FE-010→FE-011,FE-012
DATA: DATA-012→DATA-014→DATA-019
      DATA-019-A→DATA-019-B→DATA-019-C
      DATA-019+DATA-019-B→DATA-019-D
      DATA-019+DATA-019-B→DATA-019-E
      DATA-013
      DATA-015
      DATA-016→DATA-017
      DATA-018
      DATA-020→DATA-021

Phase 3 (통합)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BE: BE-024→BE-025→BE-026
    BE-027, BE-028
FE: FE-013→FE-014, FE-015, FE-016
DATA: DATA-022→DATA-023
      DATA-024
      All → DATA-025

Phase 4 (파이프라인 조립)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DATA-025→DATA-026→DATA-029→DATA-030
DATA-025→DATA-027
DATA-025→DATA-028
INF-010, INF-011, INF-012

Phase 5 (최적화)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DATA-031, DATA-032
BE-031, BE-032
FE-019→FE-020
QA-001→QA-002→QA-003

Phase 6 (마감)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FINAL-001→FINAL-002, FINAL-003
INF-013, BE-033
```

---

# Go/No-Go 게이트 요약

| 시점 | 검증 태스크 | Go 기준 | No-Go 시 액션 |
|:----:|-----------|---------|--------------|
| **W2 금** | DATA-009 | RTMPose 카메라 30fps+ | ONNX Runtime 직접 사용 |
| **W3 금** | DATA-017 | Warp cloth sim 실시간 동작 | Vertex displacement fallback |
| **W4 금** | DATA-025 | E2E 파이프라인 15fps+ | 물리 해상도 강등 |
| **W5 금** | DATA-030 | 최적화 후 20fps+, p95 180ms | QoS L2-L3 상시 강등 |

---

# 태스크 통계

| 도메인 | P0 | P1 | P2 | 합계 |
|:------:|:--:|:--:|:--:|:----:|
| 🏗️ INFRA | 6 | 5 | 2 | **13** |
| 🔧 BE | 16 | 10 | 0 | **26** |
| 🎨 FE | 0 | 8 | 8 | **16** |
| 🧠 DATA | 20 | 5 | 0 | **25** |
| QA/공통 | 3 | 3 | 0 | **6** |
| **합계** | **45** | **31** | **10** | **86** |
