"""FastAPI 메인 애플리케이션을 구성한다."""

from __future__ import annotations

import logging
import os
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Request, status
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    generate_latest,
    multiprocess,
)
from prometheus_fastapi_instrumentator import Instrumentator
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.responses import Response
from fastapi.staticfiles import StaticFiles

from app.api import garment, measurement, pipeline
from app.api.asset import router as asset_router
from app.api.internal_health import router as internal_health_router
from app.api.body_preset import router as body_preset_router
from app.api.auth import auth_router
from app.api.body_measurement import router as body_measurement_router
from app.api.brand import brand_router
from app.api.favorite import favorite_router
from app.api.fitting_session import fitting_session_router
from app.api.fitting_session_pipeline import router as fitting_pipeline_router
from app.api.generate_3d import router as generate_3d_router
from app.api.sdk import router as sdk_router
from app.api.sdk_public import router as sdk_public_router
from app.api.user import user_router
from app.core.config import (
    BODY_PRESET_ASSETS_DIR,
    GARMENTS_ASSETS_DIR,
    GLB_DIR,
    RIGGED_DIR,
    THUMBNAIL_ASSETS_DIR,
    UPLOAD_DIR,
    ensure_directories,
    settings,
)
from app.core.exceptions import AppError, ErrorCode
from app.core.trace import (
    TRACE_ID_HEADER,
    generate_trace_id,
    get_trace_id,
    set_trace_id,
)
from app.database import Base, async_session_factory, engine
from app.models import *  # noqa: F401, F403 — ORM 모델 등록
from app.schemas.common import HealthResponse
from app.seed import seed_body_presets
from app.services.auth import seed_admin_user
from app.services.body_preset import update_preset_model_urls
from app.services.garment import seed_sample_garment
from app.services.pipeline import start_background_scanner, stop_background_scanner
from app.services.fitting_session_retention import start_cleanup_worker, stop_cleanup_worker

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
    logger.info("데이터베이스 테이블 생성 완료")

    async with async_session_factory() as db:
        if settings.startup_seed_admin_enabled:
            await seed_admin_user(db)
        if settings.startup_seed_demo_data_enabled:
            await seed_sample_garment(db)
        await seed_body_presets(db)
        await update_preset_model_urls(db)
        await db.commit()

    # 백그라운드 스캐너 시작 — 미처리 의류를 주기적으로 탐지하여 파이프라인을 실행한다.
    if settings.background_scanner_enabled:
        start_background_scanner()
        logger.info("백그라운드 에셋 파이프라인 스캐너를 시작했습니다.")
    else:
        logger.info("백그라운드 스캐너 비활성화 (BACKGROUND_SCANNER_ENABLED=false)")

    # 내부 에셋 랩 stale job 정리
    if settings.internal_asset_lab_enabled:
        from app.internal_asset_lab.service import reconcile_stale_jobs_on_startup
        fixed = reconcile_stale_jobs_on_startup()
        if fixed:
            logger.info("내부 에셋 랩: stale job %d건 정리", fixed)

    # Phase 8: fitting session retention cleanup
    if settings.personal_vton_pipeline_enabled:
        start_cleanup_worker()
        logger.info("Fitting session retention cleanup 시작")

    yield

    # 스캐너 정리
    stop_background_scanner()
    stop_cleanup_worker()

    # 내부 에셋 랩 background task 정리
    if settings.internal_asset_lab_enabled:
        from app.internal_asset_lab.service import cancel_background_tasks
        cancel_background_tasks()


app = FastAPI(
    title=settings.app_name,
    version=settings.api_version,
    description="AR 가상 피팅 백엔드 API",
    docs_url="/api/v1/docs",
    redoc_url="/api/v1/redoc",
    openapi_url="/api/v1/openapi.json",
    lifespan=lifespan,
)

# ── Prometheus 메트릭 계측 ──
# instrument()로 HTTP 요청 자동 계측, expose()는 사용하지 않고 아래 커스텀 엔드포인트 사용
# → uvicorn --workers N 환경에서 PROMETHEUS_MULTIPROC_DIR를 통한 멀티프로세스 안전 수집
Instrumentator(
    excluded_handlers=["/health", "/api/v1/docs", "/api/v1/redoc", "/api/v1/openapi.json"],
).instrument(app)


@app.get("/api/v1/metrics", include_in_schema=False)
async def metrics():
    """Prometheus 메트릭 엔드포인트. 멀티워커 환경에서도 전체 워커의 메트릭을 통합 반환한다."""
    if "PROMETHEUS_MULTIPROC_DIR" in os.environ:
        registry = CollectorRegistry()
        multiprocess.MultiProcessCollector(registry)
        data = generate_latest(registry)
    else:
        data = generate_latest()
    return Response(content=data, media_type=CONTENT_TYPE_LATEST)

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

ensure_directories()
app.mount("/static/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
app.mount("/static/glb", StaticFiles(directory=str(GLB_DIR)), name="glb")
app.mount("/static/rigged", StaticFiles(directory=str(RIGGED_DIR)), name="rigged")
app.mount(
    "/static/garments",
    StaticFiles(directory=str(GARMENTS_ASSETS_DIR)),
    name="garments",
)
app.mount(
    "/assets/thumbnails",
    StaticFiles(directory=str(THUMBNAIL_ASSETS_DIR)),
    name="public-thumbnails",
)
app.mount(
    "/assets/garments",
    StaticFiles(directory=str(GARMENTS_ASSETS_DIR)),
    name="public-garments",
)
app.mount(
    "/assets/body-presets",
    StaticFiles(directory=str(BODY_PRESET_ASSETS_DIR)),
    name="public-body-presets",
)
app.include_router(auth_router, prefix="/api/v1/auth")
app.include_router(user_router, prefix="/api/v1/users")
app.include_router(brand_router)
app.include_router(garment.router)
app.include_router(asset_router)
app.include_router(fitting_session_router)
app.include_router(favorite_router)
app.include_router(body_measurement_router)
app.include_router(body_preset_router)
app.include_router(measurement.router)
app.include_router(pipeline.router)
app.include_router(generate_3d_router)
app.include_router(sdk_router)
app.include_router(sdk_public_router)
app.include_router(internal_health_router)
app.include_router(fitting_pipeline_router)

# 내부 에셋 랩 (feature flag)
if settings.internal_asset_lab_enabled:
    from app.internal_asset_lab.api import router as internal_asset_lab_router
    app.include_router(internal_asset_lab_router)
    logger.info("내부 에셋 랩 활성화: /api/v1/internal/asset-lab/*")


@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    """요청마다 trace_id를 생성하고, 처리 시간과 용량 제한을 기록한다."""
    # 클라이언트가 전달한 trace_id가 있으면 재사용, 없으면 신규 생성
    trace_id = request.headers.get(TRACE_ID_HEADER) or generate_trace_id()
    set_trace_id(trace_id)

    started_at = time.perf_counter()
    content_length = request.headers.get("content-length")
    content_type = request.headers.get("content-type", "")

    if content_length is not None:
        try:
            if (
                not content_type.startswith("multipart/form-data")
                and int(content_length) > settings.max_upload_size_bytes
            ):
                return _build_error_response(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    code=ErrorCode.PAYLOAD_TOO_LARGE,
                    detail="업로드 가능한 최대 용량을 초과했습니다.",
                    trace_id=trace_id,
                )
        except ValueError:
            logger.warning(
                "유효하지 않은 Content-Length 헤더를 받았습니다: %s", content_length
            )

    response = await call_next(request)
    response.headers[TRACE_ID_HEADER] = trace_id
    elapsed_ms = (time.perf_counter() - started_at) * 1000
    logger.info(
        "%s %s -> %s (%.1fms) [trace_id=%s]",
        request.method,
        request.url.path,
        response.status_code,
        elapsed_ms,
        trace_id,
    )
    return response


def _build_error_response(
    *,
    status_code: int,
    code: ErrorCode,
    detail: str,
    trace_id: str | None = None,
    fields: list[dict[str, str]] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """API 명세에 정의된 표준 에러 응답을 생성한다."""
    resolved_trace_id = trace_id or get_trace_id()
    content: dict[str, object] = {
        "detail": detail,
        "code": code.value,
        "trace_id": resolved_trace_id,
    }
    if fields is not None:
        content["fields"] = fields

    response_headers = {TRACE_ID_HEADER: resolved_trace_id}
    if headers:
        response_headers.update(headers)

    return JSONResponse(
        status_code=status_code,
        content=content,
        headers=response_headers,
    )


@app.get("/health", response_model=HealthResponse)
@app.get("/api/v1/health", response_model=HealthResponse, include_in_schema=False)
async def health() -> HealthResponse:
    """서버 상태를 반환한다."""
    return HealthResponse(
        status="ok",
        version=settings.api_version,
        timestamp=datetime.now(timezone.utc),
    )


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    """비즈니스 예외를 표준 에러 응답으로 변환한다."""
    trace_id = get_trace_id()
    logger.warning(
        "비즈니스 에러 [%s]: %s %s — %s [trace_id=%s]",
        exc.code.value,
        request.method,
        request.url.path,
        exc.detail,
        trace_id,
    )
    fields = [f.to_dict() for f in exc.fields] if exc.fields else None
    return _build_error_response(
        status_code=exc.status_code,
        code=exc.code,
        detail=exc.detail,
        trace_id=trace_id,
        fields=fields,
        headers=exc.headers,
    )


_HTTP_STATUS_TO_ERROR_CODE: dict[int, ErrorCode] = {
    400: ErrorCode.VALIDATION_ERROR,
    401: ErrorCode.UNAUTHORIZED,
    403: ErrorCode.FORBIDDEN,
    404: ErrorCode.NOT_FOUND,
    409: ErrorCode.CONFLICT,
    413: ErrorCode.PAYLOAD_TOO_LARGE,
    415: ErrorCode.UNSUPPORTED_MEDIA_TYPE,
    422: ErrorCode.UNPROCESSABLE_ENTITY,
    429: ErrorCode.RATE_LIMIT_EXCEEDED,
    503: ErrorCode.SERVICE_UNAVAILABLE,
}


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    """FastAPI 내장 HTTPException을 표준 에러 응답으로 변환한다."""
    trace_id = get_trace_id()
    code = _HTTP_STATUS_TO_ERROR_CODE.get(exc.status_code, ErrorCode.INTERNAL_ERROR)
    headers = dict(exc.headers) if exc.headers else None
    return _build_error_response(
        status_code=exc.status_code,
        code=code,
        detail=str(exc.detail),
        trace_id=trace_id,
        headers=headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    """입력 검증 오류를 표준 에러 응답으로 변환한다."""
    trace_id = get_trace_id()
    logger.warning(
        "요청 검증 실패: %s %s [trace_id=%s]",
        request.method,
        request.url.path,
        trace_id,
    )
    fields = [
        {
            "field": ".".join(str(loc) for loc in err.get("loc", [])),
            "reason": err.get("msg", ""),
        }
        for err in exc.errors()
    ]
    return _build_error_response(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        code=ErrorCode.UNPROCESSABLE_ENTITY,
        detail="요청 데이터가 올바르지 않습니다.",
        trace_id=trace_id,
        fields=fields if fields else None,
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """처리되지 않은 예외를 표준 에러 응답으로 변환한다."""
    trace_id = get_trace_id()
    logger.error(
        "처리되지 않은 예외가 발생했습니다: %s [trace_id=%s]",
        exc,
        trace_id,
        exc_info=True,
    )
    return _build_error_response(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        code=ErrorCode.INTERNAL_ERROR,
        detail="서버 내부 오류가 발생했습니다.",
        trace_id=trace_id,
    )
