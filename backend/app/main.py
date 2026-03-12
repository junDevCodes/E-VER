"""FastAPI 메인 애플리케이션을 구성한다."""

from __future__ import annotations

import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api import garment, measurement, pipeline
from app.api.auth import auth_router
from app.core.config import GLB_DIR, RIGGED_DIR, UPLOAD_DIR, settings
from app.database import Base, async_session_factory, engine
from app.models import *  # noqa: F401, F403 — ORM 모델 등록
from app.models.schemas import HealthResponse
from app.services.auth import ensure_auth_schema, seed_admin_user
from app.services.garment import seed_sample_garment

logging.basicConfig(
    level=logging.INFO if settings.debug else logging.WARNING,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger(__name__)


def _should_skip_startup_bootstrap(app: FastAPI) -> bool:
    """테스트 환경에서 시작 시 부트스트랩을 건너뛸지 판단한다."""
    return bool(getattr(app.state, "skip_startup_bootstrap", False))


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """애플리케이션 시작 시 DB 테이블과 기본 시드 데이터를 준비한다."""
    if _should_skip_startup_bootstrap(app):
        yield
        return

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(ensure_auth_schema)
    logger.info("데이터베이스 테이블 생성 완료")

    async with async_session_factory() as db:
        await seed_admin_user(db)
        await seed_sample_garment(db)
        await db.commit()

    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.api_version,
    description="AR 가상 피팅 백엔드 API",
    lifespan=lifespan,
)

allowed_origins = sorted(
    {settings.frontend_origin, "http://localhost:3000", "http://localhost"}
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
app.mount("/static/glb", StaticFiles(directory=str(GLB_DIR)), name="glb")
app.mount("/static/rigged", StaticFiles(directory=str(RIGGED_DIR)), name="rigged")

app.include_router(auth_router, prefix="/api/v1/auth")
app.include_router(garment.router)
app.include_router(measurement.router)
app.include_router(pipeline.router)


@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    """요청 처리 시간과 용량 제한을 기록한다."""
    started_at = time.perf_counter()
    content_length = request.headers.get("content-length")

    if content_length is not None:
        try:
            if int(content_length) > settings.max_upload_size_bytes:
                return JSONResponse(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    content={"detail": "업로드 가능한 최대 용량을 초과했습니다."},
                )
        except ValueError:
            logger.warning(
                "유효하지 않은 Content-Length 헤더를 받았습니다: %s", content_length
            )

    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - started_at) * 1000
    logger.info(
        "%s %s -> %s (%.1fms)",
        request.method,
        request.url.path,
        response.status_code,
        elapsed_ms,
    )
    return response


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    """서버 상태를 반환한다."""
    return HealthResponse(
        status="ok",
        version=settings.api_version,
        timestamp=datetime.now(timezone.utc),
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    """입력 검증 오류를 일관된 형식으로 반환한다."""
    logger.warning("요청 검증 실패: %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "detail": "요청 데이터가 올바르지 않습니다.",
            "errors": jsonable_encoder(exc.errors()),
        },
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """처리되지 않은 예외를 공통 형식으로 반환한다."""
    logger.error("처리되지 않은 예외가 발생했습니다: %s", exc, exc_info=True)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "서버 내부 오류가 발생했습니다."},
    )
