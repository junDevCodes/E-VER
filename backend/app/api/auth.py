"""인증 관련 API 엔드포인트를 제공한다."""

from __future__ import annotations

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.security import create_access_token
from app.database import get_db
from app.models.schemas import TokenResponse, UserRegisterRequest, UserResponse
from app.models.user import User
from app.services.auth import authenticate_user, register_user

auth_router = APIRouter(tags=["auth"])


@auth_router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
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
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error

    return UserResponse.model_validate(user)


@auth_router.post("/login", response_model=TokenResponse)
async def login(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """OAuth2 폼 데이터를 사용해 로그인하고 액세스 토큰을 반환한다."""
    user = await authenticate_user(db, form_data.username, form_data.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="이메일 또는 비밀번호가 올바르지 않습니다.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = create_access_token(
        data={"sub": str(user.id), "role": user.role},
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )
    return TokenResponse(access_token=access_token)


@auth_router.get("/me", response_model=UserResponse)
async def read_me(
    user: Annotated[User, Depends(get_current_user)],
) -> UserResponse:
    """현재 로그인한 사용자 정보를 반환한다."""
    return UserResponse.model_validate(user)
