# STEP 2 - TASK 3: FastAPI 백엔드 API 서버

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP2_TASK3 |
| 선행 작업 | STEP1_TASK1 완료 |
| 병렬 그룹 | STEP 2 (TASK 1,2,4와 동시 실행 가능) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/backend` |

## 프로젝트 컨텍스트
AR-VTON 파이프라인의 백엔드 서버를 구축한다. 의류 이미지 업로드, 리깅 실행, 리깅된 GLB 서빙, 신체 측정 처리, 파이프라인 상태 관리를 담당한다.

TRELLIS.2 3D 생성은 스킵하되, 파이프라인 구조에는 해당 단계의 자리를 유지한다 (향후 교체 가능하도록).

## 작업 목표
1. FastAPI 앱 구조 완성 (라우터, 미들웨어, 설정)
2. 의류 관리 API (업로드, 리깅, 모델 조회)
3. 신체 측정 API (contract_api 통합)
4. 파이프라인 상태 API
5. 정적 파일 서빙 (GLB, 이미지)
6. CORS, 에러 핸들링, 로깅

## 상세 작업 지시

### 1. 의존성 설치

`backend/requirements.txt` 확인 및 설치:

```
fastapi==0.115.0
uvicorn[standard]==0.32.0
python-multipart==0.0.12
pydantic==2.10.0
aiofiles==24.1.0
python-dotenv==1.0.1
```

```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/backend
pip install -r requirements.txt
```

### 2. 설정 모듈

`backend/app/core/config.py`:

```python
"""앱 설정 및 경로 관리"""
from pathlib import Path
from pydantic_settings import BaseSettings

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PROJECT_ROOT = BASE_DIR.parent
UPLOAD_DIR = BASE_DIR / "uploads"
ASSETS_DIR = PROJECT_ROOT / "assets"
GLB_DIR = ASSETS_DIR / "glb"
RIGGED_DIR = ASSETS_DIR / "rigged"
MEASUREMENT_DIR = PROJECT_ROOT / "measurement"

# 디렉토리 생성
for d in [UPLOAD_DIR, GLB_DIR, RIGGED_DIR]:
    d.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    app_name: str = "AR-VTON API"
    debug: bool = True
    host: str = "0.0.0.0"
    port: int = 8000
    frontend_origin: str = "http://localhost:3000"
    max_upload_size_mb: int = 50

    class Config:
        env_file = ".env"


settings = Settings()
```

참고: `pydantic-settings` 패키지가 필요하면 requirements.txt에 추가한다 (`pydantic-settings==2.6.0`). pydantic v2에서는 BaseSettings가 별도 패키지로 분리되었다.

### 3. Pydantic 스키마 모델

`backend/app/models/schemas.py`:

```python
"""API 요청/응답 스키마 정의"""
from pydantic import BaseModel, Field
from enum import Enum
from datetime import datetime


class PipelineStage(str, Enum):
    UPLOADED = "uploaded"
    TRELLIS_PENDING = "trellis_pending"      # TRELLIS.2 대기 (현재 스킵)
    TRELLIS_COMPLETE = "trellis_complete"     # TRELLIS.2 완료
    RIGGING_PENDING = "rigging_pending"
    RIGGING_IN_PROGRESS = "rigging_in_progress"
    RIGGING_COMPLETE = "rigging_complete"
    RIGGING_FAILED = "rigging_failed"
    READY = "ready"                          # 프론트엔드 사용 가능


class GarmentCreate(BaseModel):
    name: str = Field(..., max_length=100)
    description: str = Field(default="", max_length=500)


class GarmentResponse(BaseModel):
    id: str
    name: str
    description: str
    stage: PipelineStage
    original_image_url: str | None = None
    glb_url: str | None = None
    rigged_glb_url: str | None = None
    created_at: datetime
    updated_at: datetime


class GarmentListResponse(BaseModel):
    items: list[GarmentResponse]
    total: int


class RigRequest(BaseModel):
    use_blender: bool = Field(default=True, description="True=Blender 리깅, False=Fallback")


class RigResponse(BaseModel):
    status: str
    message: str
    rigged_glb_url: str | None = None


class MeasurementInput(BaseModel):
    height_cm: float = Field(..., gt=100, lt=250)
    weight_kg: float | None = Field(default=None, gt=20, lt=300)
    shoulder_width_px: float | None = None
    hip_width_px: float | None = None
    landmarks: list[dict] | None = None


class MeasurementResult(BaseModel):
    shoulder_width_cm: float | None = None
    chest_circumference_cm: float | None = None
    waist_circumference_cm: float | None = None
    hip_width_cm: float | None = None
    arm_length_cm: float | None = None
    recommended_size: str | None = None


class TryOnConfig(BaseModel):
    garment_id: str
    measurement: MeasurementResult | None = None
    physics_enabled: bool = True
    debug_mode: bool = False


class PipelineStatus(BaseModel):
    garment_id: str
    stage: PipelineStage
    progress: float = Field(ge=0, le=1)
    message: str = ""


class HealthResponse(BaseModel):
    status: str
    version: str
    timestamp: datetime
```

### 4. 의류 관리 서비스

`backend/app/services/garment.py`:

```python
"""의류 관리 서비스 — 인메모리 저장소 (프로토타입용)"""
import uuid
import shutil
from datetime import datetime
from pathlib import Path
from app.core.config import UPLOAD_DIR, GLB_DIR, RIGGED_DIR
from app.models.schemas import GarmentResponse, PipelineStage


# 인메모리 저장소 (프로토타입용, 프로덕션에서는 DB 사용)
_garments: dict[str, dict] = {}


def _init_sample_garment():
    """사전 생성된 샘플 의류 등록"""
    sample_glb = GLB_DIR / "sample_garment.glb"
    rigged_glb = RIGGED_DIR / "sample_garment_rigged.glb"

    garment_id = "sample-001"
    stage = PipelineStage.READY if rigged_glb.exists() else PipelineStage.TRELLIS_COMPLETE
    rigged_url = f"/static/rigged/sample_garment_rigged.glb" if rigged_glb.exists() else None

    _garments[garment_id] = {
        "id": garment_id,
        "name": "Sample T-Shirt",
        "description": "TRELLIS.2로 생성된 샘플 의류 (사전 준비본)",
        "stage": stage,
        "original_image_url": None,
        "glb_url": f"/static/glb/sample_garment.glb" if sample_glb.exists() else None,
        "rigged_glb_url": rigged_url,
        "created_at": datetime.now(),
        "updated_at": datetime.now(),
    }


# 초기화
_init_sample_garment()


def list_garments() -> list[dict]:
    return list(_garments.values())


def get_garment(garment_id: str) -> dict | None:
    return _garments.get(garment_id)


async def create_garment(name: str, description: str, image_data: bytes | None = None) -> dict:
    garment_id = str(uuid.uuid4())[:8]
    now = datetime.now()

    image_url = None
    if image_data:
        img_path = UPLOAD_DIR / f"{garment_id}.png"
        img_path.write_bytes(image_data)
        image_url = f"/static/uploads/{garment_id}.png"

    garment = {
        "id": garment_id,
        "name": name,
        "description": description,
        "stage": PipelineStage.UPLOADED,
        "original_image_url": image_url,
        "glb_url": None,
        "rigged_glb_url": None,
        "created_at": now,
        "updated_at": now,
    }

    # TRELLIS.2 스킵: 사전 GLB가 있으면 바로 trellis_complete로
    sample_glb = GLB_DIR / "sample_garment.glb"
    if sample_glb.exists():
        garment_glb = GLB_DIR / f"{garment_id}.glb"
        shutil.copy2(sample_glb, garment_glb)
        garment["glb_url"] = f"/static/glb/{garment_id}.glb"
        garment["stage"] = PipelineStage.TRELLIS_COMPLETE

    _garments[garment_id] = garment
    return garment


def update_garment_stage(garment_id: str, stage: PipelineStage, **kwargs) -> dict | None:
    garment = _garments.get(garment_id)
    if not garment:
        return None
    garment["stage"] = stage
    garment["updated_at"] = datetime.now()
    garment.update(kwargs)
    return garment
```

### 5. API 라우터 — 의류 관리

`backend/app/api/garment.py`:

```python
"""의류 관리 API 엔드포인트"""
from fastapi import APIRouter, HTTPException, UploadFile, File, Form
from app.models.schemas import (
    GarmentResponse, GarmentListResponse, GarmentCreate,
    RigRequest, RigResponse, PipelineStage, PipelineStatus,
)
from app.services import garment as garment_service
from app.services.rigging import rig_garment
from app.core.config import GLB_DIR, RIGGED_DIR

router = APIRouter(prefix="/api/v1/garment", tags=["garment"])


@router.get("/", response_model=GarmentListResponse)
async def list_garments():
    items = garment_service.list_garments()
    return GarmentListResponse(items=items, total=len(items))


@router.get("/{garment_id}", response_model=GarmentResponse)
async def get_garment(garment_id: str):
    garment = garment_service.get_garment(garment_id)
    if not garment:
        raise HTTPException(404, "Garment not found")
    return garment


@router.post("/upload", response_model=GarmentResponse)
async def upload_garment(
    name: str = Form(...),
    description: str = Form(default=""),
    image: UploadFile | None = File(default=None),
):
    image_data = await image.read() if image else None
    garment = await garment_service.create_garment(name, description, image_data)
    return garment


@router.post("/{garment_id}/rig", response_model=RigResponse)
async def rig_garment_endpoint(garment_id: str, req: RigRequest = RigRequest()):
    garment = garment_service.get_garment(garment_id)
    if not garment:
        raise HTTPException(404, "Garment not found")

    glb_path = garment.get("glb_url")
    if not glb_path:
        raise HTTPException(400, "No GLB model available for rigging")

    # 실제 파일 경로 계산
    glb_filename = glb_path.split("/")[-1]
    input_path = str(GLB_DIR / glb_filename)
    output_path = str(RIGGED_DIR / glb_filename.replace(".glb", "_rigged.glb"))

    garment_service.update_garment_stage(garment_id, PipelineStage.RIGGING_IN_PROGRESS)

    result = await rig_garment(input_path, output_path)

    if result["status"] == "success":
        rigged_url = f"/static/rigged/{glb_filename.replace('.glb', '_rigged.glb')}"
        garment_service.update_garment_stage(
            garment_id, PipelineStage.READY,
            rigged_glb_url=rigged_url,
        )
        return RigResponse(status="success", message="Rigging complete", rigged_glb_url=rigged_url)
    else:
        garment_service.update_garment_stage(garment_id, PipelineStage.RIGGING_FAILED)
        return RigResponse(status="error", message=result["message"])


@router.get("/{garment_id}/status", response_model=PipelineStatus)
async def get_pipeline_status(garment_id: str):
    garment = garment_service.get_garment(garment_id)
    if not garment:
        raise HTTPException(404, "Garment not found")
    return PipelineStatus(
        garment_id=garment_id,
        stage=garment["stage"],
        progress=1.0 if garment["stage"] == PipelineStage.READY else 0.5,
    )
```

### 6. API 라우터 — 신체 측정

`backend/app/api/measurement.py`:

```python
"""신체 측정 API 엔드포인트"""
from fastapi import APIRouter
from app.models.schemas import MeasurementInput, MeasurementResult

router = APIRouter(prefix="/api/v1/measurement", tags=["measurement"])


# 사이즈 차트 (cm 기준, 남성 상의)
SIZE_CHART = {
    "S":   {"shoulder": (40, 42), "chest": (86, 92),  "waist": (72, 78)},
    "M":   {"shoulder": (42, 44), "chest": (92, 98),  "waist": (78, 84)},
    "L":   {"shoulder": (44, 46), "chest": (98, 104), "waist": (84, 90)},
    "XL":  {"shoulder": (46, 48), "chest": (104, 110),"waist": (90, 96)},
    "2XL": {"shoulder": (48, 50), "chest": (110, 118),"waist": (96, 104)},
}


def recommend_size(shoulder: float | None, chest: float | None) -> str:
    """측정값 기반 사이즈 추천"""
    ref = chest if chest else shoulder
    if ref is None:
        return "M"  # 기본값

    for size, ranges in SIZE_CHART.items():
        key = "chest" if chest else "shoulder"
        low, high = ranges[key]
        if low <= ref <= high:
            return size

    # 범위 밖이면 가장 가까운 사이즈
    return "2XL" if (ref or 0) > 110 else "S"


@router.post("/process", response_model=MeasurementResult)
async def process_measurement(input_data: MeasurementInput):
    """
    신체 측정 데이터를 처리하여 의류 사이즈 파라미터를 반환한다.
    현재는 간소화된 비율 기반 추정. 향후 contract_api 연동으로 교체.
    """
    result = MeasurementResult()

    # 키 기반 비율 추정 (간소화)
    h = input_data.height_cm

    # 어깨 너비 추정 (키의 약 25%)
    result.shoulder_width_cm = round(h * 0.25, 1)

    # 가슴 둘레 추정 (키의 약 55%)
    result.chest_circumference_cm = round(h * 0.55, 1)

    # 허리 둘레 추정 (키의 약 45%)
    result.waist_circumference_cm = round(h * 0.45, 1)

    # 엉덩이 너비 추정 (키의 약 19%)
    result.hip_width_cm = round(h * 0.19, 1)

    # 팔 길이 추정 (키의 약 33%)
    result.arm_length_cm = round(h * 0.33, 1)

    # BMI 보정 (체중 정보가 있는 경우)
    if input_data.weight_kg:
        bmi = input_data.weight_kg / ((h / 100) ** 2)
        if bmi > 25:
            factor = 1 + (bmi - 25) * 0.01
            result.chest_circumference_cm = round(result.chest_circumference_cm * factor, 1)
            result.waist_circumference_cm = round(result.waist_circumference_cm * factor, 1)

    # 사이즈 추천
    result.recommended_size = recommend_size(
        result.shoulder_width_cm,
        result.chest_circumference_cm
    )

    return result
```

### 7. API 라우터 — 파이프라인 상태

`backend/app/api/pipeline.py`:

```python
"""파이프라인 상태 및 설정 API"""
from fastapi import APIRouter
from app.models.schemas import TryOnConfig

router = APIRouter(prefix="/api/v1/tryon", tags=["tryon"])


@router.post("/configure")
async def configure_tryon(config: TryOnConfig):
    """
    가상 피팅 설정을 구성한다.
    프론트엔드에서 의류 선택 + 측정값을 전달하면 최적 파라미터를 반환한다.
    """
    return {
        "garment_id": config.garment_id,
        "physics_enabled": config.physics_enabled,
        "debug_mode": config.debug_mode,
        "garment_scale": {
            "x": 1.0,
            "y": 1.0,
            "z": 1.0,
        },
        "physics_params": {
            "gravity": -9.81,
            "stiffness": 50.0,
            "damping": 0.99,
            "iterations": 5,
        } if config.physics_enabled else None,
    }
```

### 8. 메인 앱 통합

`backend/app/main.py`:

```python
"""FastAPI 메인 앱"""
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from datetime import datetime
import logging

from app.api import garment, measurement, pipeline
from app.core.config import settings, UPLOAD_DIR, ASSETS_DIR

# 로깅 설정
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="AR Virtual Try-On Backend API",
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 정적 파일 서빙
app.mount("/static/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
app.mount("/static/glb", StaticFiles(directory=str(ASSETS_DIR / "glb")), name="glb")
app.mount("/static/rigged", StaticFiles(directory=str(ASSETS_DIR / "rigged")), name="rigged")

# 라우터 등록
app.include_router(garment.router)
app.include_router(measurement.router)
app.include_router(pipeline.router)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "version": "0.1.0",
        "timestamp": datetime.now().isoformat(),
    }


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled error: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
    )
```

### 9. __init__.py 파일 확인

모든 Python 패키지 디렉토리에 `__init__.py`가 있는지 확인:

```
backend/app/__init__.py           (빈 파일)
backend/app/api/__init__.py       (빈 파일)
backend/app/services/__init__.py  (빈 파일)
backend/app/models/__init__.py    (빈 파일)
backend/app/core/__init__.py      (빈 파일)
```

### 10. 실행 및 테스트

```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

테스트할 엔드포인트:
```bash
# Health check
curl http://localhost:8000/health

# 의류 목록 (샘플 포함)
curl http://localhost:8000/api/v1/garment/

# 샘플 의류 상세
curl http://localhost:8000/api/v1/garment/sample-001

# 신체 측정
curl -X POST http://localhost:8000/api/v1/measurement/process \
  -H "Content-Type: application/json" \
  -d '{"height_cm": 175, "weight_kg": 70}'

# 의류 업로드
curl -X POST http://localhost:8000/api/v1/garment/upload \
  -F "name=Test Garment" \
  -F "description=Test"

# GLB 정적 파일 서빙 (파일이 있는 경우)
curl -I http://localhost:8000/static/glb/sample_garment.glb
```

## 생성/수정 파일 목록

```
backend/
├── app/
│   ├── __init__.py
│   ├── main.py                  (수정 - 전체 구성)
│   ├── api/
│   │   ├── __init__.py
│   │   ├── garment.py           (신규)
│   │   ├── measurement.py       (신규)
│   │   └── pipeline.py          (신규)
│   ├── services/
│   │   ├── __init__.py
│   │   ├── garment.py           (신규)
│   │   └── rigging.py           (STEP2_TASK2에서 생성, 여기서 import)
│   ├── models/
│   │   ├── __init__.py
│   │   └── schemas.py           (신규)
│   └── core/
│       ├── __init__.py
│       └── config.py            (수정 - Settings 클래스 추가)
└── requirements.txt             (수정 - pydantic-settings 추가)
```

## 검증 체크리스트

- [ ] `pip install -r requirements.txt` 성공
- [ ] `uvicorn app.main:app --reload` 실행 시 에러 없이 시작
- [ ] `GET /health` → `{"status": "ok", ...}` 응답
- [ ] `GET /api/v1/garment/` → 샘플 의류 포함된 목록 반환
- [ ] `GET /api/v1/garment/sample-001` → 샘플 의류 상세 정보 반환
- [ ] `POST /api/v1/measurement/process` → 측정 결과 + 사이즈 추천 반환
- [ ] `POST /api/v1/garment/upload` → 새 의류 등록 성공
- [ ] `GET /static/glb/sample_garment.glb` → GLB 파일 서빙 (파일 존재 시)
- [ ] CORS 헤더가 `http://localhost:3000` 에서 정상 작동
- [ ] Swagger UI: `http://localhost:8000/docs` 에서 전체 API 확인 가능

## 주의사항
- 이 프로토타입에서는 데이터베이스를 사용하지 않고 인메모리 딕셔너리를 사용한다. 서버 재시작 시 데이터가 초기화된다.
- `rigging.py` 서비스는 STEP2_TASK2에서 생성된다. 이 Task에서 import할 때 파일이 없으면 빈 폴백 함수를 사용한다.
- `pydantic-settings`가 requirements.txt에 없으면 추가해야 한다. pydantic v2에서 BaseSettings는 별도 패키지다.
- StaticFiles 마운트 시 디렉토리가 존재해야 한다. `config.py`에서 자동 생성하므로 config import가 main.py보다 먼저 실행되어야 한다.
