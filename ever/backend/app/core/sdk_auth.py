"""SDK API 키 인증 의존성을 제공한다."""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections import defaultdict
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError, ErrorCode, ForbiddenError
from app.database import async_session_factory, get_db
from app.models.sdk_config import SdkConfig
from app.models.sdk_request_log import SdkRequestLog
from app.services import sdk as sdk_service

logger = logging.getLogger(__name__)

# ── 비동기 로깅 커넥션 보호 ──────────────────────────────────────
# 동시에 열리는 로깅용 DB 세션 수를 제한하여 커넥션 풀 고갈 방지.
# 세마포어 초과 시 로그를 드롭하되 요청 자체는 차단하지 않는다.
_LOG_SEMAPHORE = asyncio.Semaphore(10)

# ── 인메모리 슬라이딩 윈도우 레이트 리밋 ──────────────────────────
# 제한 사항:
#   - 프로세스 로컬 저장이므로 멀티 워커(gunicorn -w N) 또는 멀티
#     인스턴스 환경에서는 워커/인스턴스별로 독립 카운트된다.
#   - 서버 재시작 시 카운터가 초기화된다.
#   - 프로덕션 수평 확장 시 Redis 기반 레이트 리밋으로 교체해야 한다.
_rate_counters: dict[uuid.UUID, list[float]] = defaultdict(list)
RATE_WINDOW_SECONDS = 60


class ApiKeyUnauthorizedError(AppError):
    """API 키 인증이 실패했을 때 발생한다."""

    def __init__(self, detail: str = "유효하지 않은 API 키입니다.") -> None:
        super().__init__(
            status_code=401,
            code=ErrorCode.UNAUTHORIZED,
            detail=detail,
        )


class RateLimitExceededError(AppError):
    """API 요청 한도를 초과했을 때 발생한다."""

    def __init__(self) -> None:
        super().__init__(
            status_code=429,
            code=ErrorCode.RATE_LIMIT_EXCEEDED,
            detail="API 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.",
        )


def _check_rate_limit(config_id: uuid.UUID, limit: int) -> bool:
    """슬라이딩 윈도우 레이트 리밋을 확인한다."""
    now = time.time()
    window_start = now - RATE_WINDOW_SECONDS

    # 윈도우 밖 요청 제거
    timestamps = _rate_counters[config_id]
    _rate_counters[config_id] = [t for t in timestamps if t > window_start]

    if len(_rate_counters[config_id]) >= limit:
        return False

    _rate_counters[config_id].append(now)
    return True


async def get_sdk_config_from_api_key(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SdkConfig:
    """X-API-Key 헤더에서 SDK 설정을 검증하고 반환한다.

    검증 순서:
    1. X-API-Key 헤더 존재 확인
    2. API 키 해시로 DB 조회 + is_active 확인
    3. Origin 헤더 vs allowed_origins 비교
    4. 레이트 리밋 확인
    """
    api_key = request.headers.get("X-API-Key")
    if not api_key:
        raise ApiKeyUnauthorizedError("X-API-Key 헤더가 필요합니다.")

    config = await sdk_service.validate_api_key(db, api_key)
    if config is None:
        raise ApiKeyUnauthorizedError("유효하지 않은 API 키입니다.")

    # Origin 검증
    origin = request.headers.get("Origin")
    if not sdk_service.check_origin_allowed(config, origin):
        raise ForbiddenError(
            f"허용되지 않은 Origin입니다: {origin or '(없음)'}"
        )

    # 레이트 리밋
    if not _check_rate_limit(config.id, config.rate_limit):
        raise RateLimitExceededError()

    # 비동기 요청 로깅 (fire-and-forget)
    request.state.sdk_config_id = config.id
    request.state.sdk_request_start = time.time()

    return config


async def get_optional_sdk_config_from_api_key(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SdkConfig | None:
    """X-API-Key가 있으면 SDK 설정을 검증하고, 없으면 None을 반환한다."""
    if request.headers.get("X-API-Key") is None:
        return None
    return await get_sdk_config_from_api_key(request, db)


def reset_rate_limit_counter(config_id: uuid.UUID) -> None:
    """특정 SDK 설정의 인메모리 레이트 리밋 카운터를 초기화한다."""
    _rate_counters.pop(config_id, None)


async def _log_sdk_request(
    config_id: uuid.UUID,
    endpoint: str,
    method: str,
    status_code: int,
    latency_ms: int | None,
) -> None:
    """SDK 요청을 비동기로 기록한다. 실패해도 요청 자체는 영향받지 않는다."""
    if not _LOG_SEMAPHORE._value:  # noqa: SLF001 — 세마포어 잔여 슬롯 확인 (논블로킹)
        logger.debug("SDK 로깅 세마포어 포화 — 로그 드롭")
        return
    async with _LOG_SEMAPHORE:
        try:
            async with async_session_factory() as session:
                log = SdkRequestLog(
                    sdk_config_id=config_id,
                    endpoint=endpoint,
                    method=method,
                    status_code=status_code,
                    latency_ms=latency_ms,
                )
                session.add(log)
                await session.commit()
        except Exception:
            logger.warning("SDK 요청 로그 기록 실패", exc_info=True)


def log_sdk_request_background(request: Request, status_code: int) -> None:
    """응답 완료 후 호출하여 SDK 요청 로그를 백그라운드로 기록한다."""
    config_id = getattr(request.state, "sdk_config_id", None)
    if config_id is None:
        return

    start = getattr(request.state, "sdk_request_start", None)
    latency_ms = int((time.time() - start) * 1000) if start else None

    asyncio.ensure_future(
        _log_sdk_request(
            config_id=config_id,
            endpoint=request.url.path,
            method=request.method,
            status_code=status_code,
            latency_ms=latency_ms,
        )
    )


def require_sdk_permission(permission: str):
    """특정 SDK 권한이 필요한 엔드포인트 의존성 팩토리."""

    async def _check(
        config: Annotated[SdkConfig, Depends(get_sdk_config_from_api_key)],
    ) -> SdkConfig:
        permissions = sdk_service.get_permissions(config)
        if permission not in permissions:
            raise ForbiddenError(
                f"이 API 키에는 '{permission}' 권한이 없습니다."
            )
        return config

    return _check
