"""피팅 세션 API 엔드포인트를 제공한다.

- POST /fitting-sessions: 세션 생성 (게스트/로그인 공용)
- GET /fitting-sessions/admin: 관리자용 전체 세션 조회
- PUT /fitting-sessions/{session_id}: 세션 업데이트 (로그인 사용자만)
- GET /fitting-sessions: 세션 이력 조회 (로그인 사용자만)
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_optional_user, require_manager_or_admin
from app.core.sdk_auth import get_optional_sdk_config_from_api_key
from app.database import get_db
from app.models.sdk_config import SdkConfig
from app.models.user import User
from app.schemas.fitting_session import (
    FittingSessionAdminListResponse,
    FittingSessionAdminResponse,
    FittingSessionCreate,
    FittingSessionListResponse,
    FittingSessionResponse,
    FittingSessionUpdate,
)
from app.services.fitting_session import (
    create_fitting_session,
    list_all_fitting_sessions,
    list_fitting_sessions,
    update_fitting_session,
)

fitting_session_router = APIRouter(
    prefix="/api/v1/fitting-sessions",
    tags=["fitting-sessions"],
)


@fitting_session_router.post(
    "",
    response_model=FittingSessionResponse,
    status_code=201,
)
async def create_session(
    payload: FittingSessionCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User | None, Depends(get_optional_user)],
    sdk_config: Annotated[
        SdkConfig | None, Depends(get_optional_sdk_config_from_api_key)
    ],
) -> FittingSessionResponse:
    """피팅 세션을 생성한다.

    - 인증 없이 호출하면 게스트 세션(user_id=NULL)이 생성된다.
    - 인증 토큰이 있으면 로그인 사용자 세션이 생성된다.
    - garment_id는 필수이며, variant_id, body_preset_id, body_profile_id는 선택이다.
    """
    session = await create_fitting_session(
        db,
        payload,
        user,
        sdk_config_id=sdk_config.id if sdk_config is not None else None,
        sdk_brand_id=sdk_config.brand_id if sdk_config is not None else None,
    )
    return FittingSessionResponse.model_validate(session)


@fitting_session_router.get(
    "/admin",
    response_model=FittingSessionAdminListResponse,
)
async def list_admin_sessions(
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(require_manager_or_admin)],
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
) -> FittingSessionAdminListResponse:
    """관리자용 전체 피팅 세션 목록을 조회한다.

    - admin 또는 manager 역할만 호출 가능하다.
    - 모든 사용자의 세션을 garment 정보와 함께 반환한다.
    """
    items, total = await list_all_fitting_sessions(db, page, per_page)
    return FittingSessionAdminListResponse(
        items=[FittingSessionAdminResponse.model_validate(s) for s in items],
        total=total,
        page=page,
        per_page=per_page,
    )


@fitting_session_router.put(
    "/{session_id}",
    response_model=FittingSessionResponse,
)
async def update_session(
    session_id: UUID,
    payload: FittingSessionUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> FittingSessionResponse:
    """피팅 세션을 업데이트한다.

    - 로그인 사용자만 호출 가능하다.
    - 본인 세션만 업데이트할 수 있다.
    """
    session = await update_fitting_session(db, session_id, payload, user)
    return FittingSessionResponse.model_validate(session)


@fitting_session_router.get(
    "",
    response_model=FittingSessionListResponse,
)
async def list_sessions(
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
) -> FittingSessionListResponse:
    """사용자의 피팅 세션 이력을 조회한다.

    - 로그인 사용자만 호출 가능하다.
    - 본인의 세션만 반환한다.
    """
    items, total = await list_fitting_sessions(db, user, page, per_page)
    return FittingSessionListResponse(
        items=[FittingSessionResponse.model_validate(s) for s in items],
        total=total,
        page=page,
        per_page=per_page,
    )
