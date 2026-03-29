"""인증 관련 API 엔드포인트를 제공한다."""

from __future__ import annotations

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.exceptions import ForbiddenError, UnauthorizedError, ValidationError
from app.core.security import create_access_token, create_email_verification_token
from app.database import get_db
from app.models.user import User
from app.schemas.auth import (
    EmailVerificationResponse,
    GoogleAuthorizationResponse,
    GoogleLoginRequest,
    LoginRequest,
    ResendVerificationEmailRequest,
    TokenResponse,
    UserRegisterRequest,
    UserRegistrationResponse,
    UserResponse,
)
from app.services.auth import (
    authenticate_google_user,
    authenticate_user,
    create_google_authorization,
    create_refresh_token,
    get_user_by_id,
    register_user,
    resend_verification_email,
    revoke_refresh_token,
    rotate_refresh_token,
    verify_refresh_token,
    verify_user_email,
)

auth_router = APIRouter(tags=["auth"])


def _build_token_response(user: User, access_token: str) -> TokenResponse:
    """표준 인증 응답 본문을 생성한다."""
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=settings.access_token_expire_minutes * 60,
        user=UserResponse.model_validate(user),
    )


def _create_user_access_token(user: User) -> str:
    """사용자 정보를 기반으로 access token을 생성한다."""
    return create_access_token(
        data={"sub": str(user.id), "role": user.role},
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )


def _set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    """리프레시 토큰 쿠키를 설정한다."""
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=raw_refresh_token,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
        max_age=settings.refresh_cookie_max_age,
        path=settings.refresh_cookie_path,
    )


def _clear_refresh_cookie(response: Response) -> None:
    """리프레시 토큰 쿠키를 제거한다."""
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=settings.refresh_cookie_path,
    )


def _validate_cookie_origin(request: Request) -> None:
    """쿠키 기반 인증 엔드포인트의 Origin 헤더를 검증한다."""
    origin = request.headers.get("origin")
    if origin is None:
        return

    allowed_origins = {
        settings.frontend_origin,
        "http://localhost",
        "http://localhost:3000",
    }
    if origin not in allowed_origins:
        raise ForbiddenError("허용되지 않은 Origin입니다.")


def _read_refresh_token_cookie(request: Request) -> str:
    """리프레시 토큰 쿠키를 읽는다."""
    refresh_token = request.cookies.get(settings.refresh_cookie_name)
    if not refresh_token:
        raise UnauthorizedError("리프레시 토큰 쿠키가 없습니다.")
    return refresh_token


@auth_router.post(
    "/register",
    response_model=UserRegistrationResponse,
    status_code=201,
    summary="일반 이메일 회원가입",
)
async def register(
    payload: UserRegisterRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserRegistrationResponse:
    """이메일/비밀번호 회원가입 후 인증 메일을 발송한다."""
    user = await register_user(
        db,
        email=payload.email,
        password=payload.password,
        name=payload.name,
    )
    response = UserRegistrationResponse.model_validate(user)
    if settings.e2e_expose_verify_token:
        token = create_email_verification_token(
            user_id=str(user.id),
            email=user.email,
            expires_delta=timedelta(
                minutes=settings.email_verification_expire_minutes,
            ),
        )
        response.e2e_verify_token = token
    return response


@auth_router.post(
    "/login",
    response_model=TokenResponse,
    summary="이메일 로그인",
)
async def login(
    payload: LoginRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """이메일/비밀번호 로그인 후 access token을 반환하고 refresh cookie를 설정한다."""
    user = await authenticate_user(
        db,
        email=payload.email,
        password=payload.password,
    )
    access_token = _create_user_access_token(user)
    raw_refresh, _ = await create_refresh_token(db, user_id=user.id)
    _set_refresh_cookie(response, raw_refresh)
    return _build_token_response(user, access_token)


@auth_router.post(
    "/refresh",
    response_model=TokenResponse,
    summary="Access token 재발급",
)
async def refresh(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """refresh cookie를 회전시키며 새 access token을 발급한다."""
    _validate_cookie_origin(request)
    raw_refresh_token = _read_refresh_token_cookie(request)
    old_token = await verify_refresh_token(db, raw_token=raw_refresh_token)
    user = await get_user_by_id(db, old_token.user_id, with_auth=True)
    if user is None or not user.is_active:
        raise UnauthorizedError("비활성화된 사용자입니다.")

    new_raw_refresh, _ = await rotate_refresh_token(db, old_token=old_token)
    access_token = _create_user_access_token(user)
    _set_refresh_cookie(response, new_raw_refresh)
    return _build_token_response(user, access_token)


@auth_router.post(
    "/logout",
    status_code=204,
    response_model=None,
    summary="로그아웃",
)
async def logout(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """현재 refresh cookie를 폐기하고 로그아웃한다."""
    _validate_cookie_origin(request)
    refresh_token = request.cookies.get(settings.refresh_cookie_name)
    if refresh_token:
        await revoke_refresh_token(db, raw_token=refresh_token)
    _clear_refresh_cookie(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@auth_router.get(
    "/me",
    response_model=UserResponse,
    summary="현재 로그인 사용자 조회",
)
async def read_me(
    user: Annotated[User, Depends(get_current_user)],
) -> UserResponse:
    """현재 로그인한 사용자 정보를 반환한다."""
    return UserResponse.model_validate(user)


@auth_router.post(
    "/verify-email/resend",
    status_code=204,
    response_model=None,
    summary="이메일 인증 메일 재전송",
)
async def resend_email_verification(
    payload: ResendVerificationEmailRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """미인증 사용자에게 이메일 인증 메일을 다시 보낸다."""
    await resend_verification_email(db, email=payload.email)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@auth_router.get(
    "/verify-email",
    response_model=EmailVerificationResponse,
    summary="이메일 인증 완료",
)
async def confirm_email_verification(
    token: Annotated[str, Query(min_length=1)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> EmailVerificationResponse | RedirectResponse:
    """메일 링크 클릭으로 이메일 인증을 완료한다."""
    try:
        await verify_user_email(db, token=token)
    except ValidationError:
        if settings.email_verification_failure_redirect_url:
            return RedirectResponse(
                settings.email_verification_failure_redirect_url,
                status_code=status.HTTP_303_SEE_OTHER,
            )
        raise

    if settings.email_verification_success_redirect_url:
        return RedirectResponse(
            settings.email_verification_success_redirect_url,
            status_code=status.HTTP_303_SEE_OTHER,
        )
    return EmailVerificationResponse(verified=True)


@auth_router.get(
    "/google/authorize",
    response_model=GoogleAuthorizationResponse,
    summary="Google OAuth 인가 URL 생성",
)
async def google_authorize(
    redirect_uri: Annotated[str, Query(min_length=1, max_length=2048)],
) -> GoogleAuthorizationResponse:
    """프론트엔드가 Google 로그인으로 이동할 인가 URL을 생성한다."""
    authorization_url, state, expires_in = create_google_authorization(
        redirect_uri=redirect_uri,
    )
    return GoogleAuthorizationResponse(
        authorization_url=authorization_url,
        state=state,
        expires_in=expires_in,
    )


@auth_router.post(
    "/google/callback",
    response_model=TokenResponse,
    summary="Google OAuth 코드 교환",
)
async def google_callback(
    payload: GoogleLoginRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenResponse:
    """Google authorization code를 사용자 세션으로 교환한다."""
    user = await authenticate_google_user(
        db,
        code=payload.code,
        state=payload.state,
        redirect_uri=payload.redirect_uri,
    )
    access_token = _create_user_access_token(user)
    raw_refresh, _ = await create_refresh_token(db, user_id=user.id)
    _set_refresh_cookie(response, raw_refresh)
    return _build_token_response(user, access_token)
