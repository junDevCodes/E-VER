"""인증 관련 API 엔드포인트를 제공한다."""

from __future__ import annotations

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.exceptions import ConflictError, UnauthorizedError
from app.core.security import create_access_token
from app.database import get_db
from app.schemas.auth import (
    RefreshTokenRequest,
    TokenResponse,
    UserRegisterRequest,
    UserResponse,
)
from app.models.user import User
from app.services.auth import (
    authenticate_user,
    create_refresh_token,
    register_user,
    revoke_all_refresh_tokens,
    rotate_refresh_token,
    verify_refresh_token,
)

auth_router = APIRouter(tags=["auth"])


def _build_token_response(access_token: str, raw_refresh_token: str) -> TokenResponse:
    """access token과 refresh token을 응답 형식으로 조합한다."""
    return TokenResponse(
        access_token=access_token,
        refresh_token=raw_refresh_token,
    )


def _create_user_access_token(user: User) -> str:
    """사용자 정보를 기반으로 access token을 생성한다."""
    return create_access_token(
        data={"sub": str(user.id), "role": user.role},
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )


@auth_router.post(
    "/register",
    response_model=UserResponse,
    status_code=201,
)
async def register(
    payload: UserRegisterRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """이메일, 비밀번호, 닉네임으로 새 사용자를 등록한다."""
    try:
        user = await register_user(
            db,
            email=payload.email,
            password=payload.password,
            nickname=payload.nickname,
        )
    except ValueError as error:
        raise ConflictError(str(error)) from error

    return UserResponse.model_validate(user)


@auth_router.post("/login", response_model=TokenResponse)
async def login(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """OAuth2 폼 데이터를 사용해 로그인하고 액세스/리프레시 토큰을 반환한다."""
    user = await authenticate_user(db, form_data.username, form_data.password)
    if user is None:
        raise UnauthorizedError("이메일 또는 비밀번호가 올바르지 않습니다.")

    access_token = _create_user_access_token(user)
    raw_refresh, _ = await create_refresh_token(db, user.id)
    return _build_token_response(access_token, raw_refresh)


@auth_router.post("/refresh", response_model=TokenResponse)
async def refresh(
    payload: RefreshTokenRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """리프레시 토큰으로 새 액세스/리프레시 토큰을 발급한다 (토큰 회전)."""
    old_token = await verify_refresh_token(db, payload.refresh_token)
    if old_token is None:
        raise UnauthorizedError("유효하지 않거나 만료된 리프레시 토큰입니다.")

    # 사용자 조회
    user = await db.get(User, old_token.user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("비활성화된 사용자입니다.")

    # 토큰 회전: 기존 토큰 폐기 + 새 토큰 발급
    new_raw_refresh, _ = await rotate_refresh_token(db, old_token)
    access_token = _create_user_access_token(user)
    return _build_token_response(access_token, new_raw_refresh)


@auth_router.post("/logout", status_code=204, response_model=None)
async def logout(
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    """현재 사용자의 모든 리프레시 토큰을 폐기하고 로그아웃한다."""
    await revoke_all_refresh_tokens(db, user.id)


@auth_router.get("/me", response_model=UserResponse)
async def read_me(
    user: Annotated[User, Depends(get_current_user)],
) -> UserResponse:
    """현재 로그인한 사용자 정보를 반환한다."""
    return UserResponse.model_validate(user)
