"""JWT 토큰과 비밀번호 해시 유틸리티를 제공한다."""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from jwt import ExpiredSignatureError, InvalidTokenError
from passlib.context import CryptContext
from pydantic import BaseModel, ValidationError

from app.core.config import settings
from app.models.enums import UserRole

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


class TokenPayload(BaseModel):
    """액세스 토큰 페이로드 모델이다."""

    sub: str
    role: UserRole
    exp: int
    token_type: str


class EmailVerificationTokenPayload(BaseModel):
    """이메일 인증 토큰 페이로드 모델이다."""

    sub: str
    email: str
    exp: int
    token_type: str


class OAuthStateTokenPayload(BaseModel):
    """OAuth state 토큰 페이로드 모델이다."""

    redirect_uri: str
    exp: int
    token_type: str


def _create_signed_token(
    *,
    data: dict[str, Any],
    expires_delta: timedelta,
    token_type: str,
) -> str:
    """공통 서명 JWT를 생성한다."""
    expire_at = datetime.now(timezone.utc) + expires_delta
    to_encode = data.copy()
    to_encode["exp"] = int(expire_at.timestamp())
    to_encode["token_type"] = token_type
    return jwt.encode(
        to_encode,
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )


def _decode_signed_token(token: str) -> dict[str, Any]:
    """공통 서명 JWT를 디코딩한다."""
    try:
        return jwt.decode(
            token,
            settings.secret_key,
            algorithms=[settings.jwt_algorithm],
        )
    except ExpiredSignatureError as error:
        raise ValueError("토큰이 만료되었습니다.") from error
    except (InvalidTokenError, ValidationError) as error:
        raise ValueError("유효하지 않은 토큰입니다.") from error


def create_access_token(data: dict, expires_delta: timedelta) -> str:
    """지정한 만료 시간을 가진 JWT 액세스 토큰을 생성한다."""
    return _create_signed_token(
        data=data,
        expires_delta=expires_delta,
        token_type="access",
    )


def verify_token(token: str) -> TokenPayload:
    """JWT 토큰을 검증하고 표준 페이로드를 반환한다."""
    try:
        payload = TokenPayload.model_validate(_decode_signed_token(token))
        if payload.token_type != "access":
            raise ValueError("유효하지 않은 인증 토큰입니다.")
        return payload
    except ExpiredSignatureError as error:
        raise ValueError("로그인이 만료되었습니다.") from error
    except (InvalidTokenError, ValidationError) as error:
        raise ValueError("유효하지 않은 인증 토큰입니다.") from error
    except ValueError as error:
        if str(error) == "토큰이 만료되었습니다.":
            raise ValueError("로그인이 만료되었습니다.") from error
        raise


def create_email_verification_token(
    *,
    user_id: str,
    email: str,
    expires_delta: timedelta,
) -> str:
    """이메일 인증 토큰을 생성한다."""
    return _create_signed_token(
        data={"sub": user_id, "email": email},
        expires_delta=expires_delta,
        token_type="email_verification",
    )


def verify_email_verification_token(token: str) -> EmailVerificationTokenPayload:
    """이메일 인증 토큰을 검증한다."""
    payload = EmailVerificationTokenPayload.model_validate(_decode_signed_token(token))
    if payload.token_type != "email_verification":
        raise ValueError("유효하지 않은 이메일 인증 토큰입니다.")
    return payload


def create_oauth_state_token(
    *,
    redirect_uri: str,
    expires_delta: timedelta,
) -> str:
    """Google OAuth state 토큰을 생성한다."""
    return _create_signed_token(
        data={"redirect_uri": redirect_uri},
        expires_delta=expires_delta,
        token_type="google_oauth_state",
    )


def verify_oauth_state_token(token: str) -> OAuthStateTokenPayload:
    """Google OAuth state 토큰을 검증한다."""
    payload = OAuthStateTokenPayload.model_validate(_decode_signed_token(token))
    if payload.token_type != "google_oauth_state":
        raise ValueError("유효하지 않은 OAuth state입니다.")
    return payload


def hash_password(password: str) -> str:
    """평문 비밀번호를 해시한다."""
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    """평문 비밀번호와 해시 값을 비교한다."""
    return pwd_context.verify(plain, hashed)


def generate_refresh_token() -> str:
    """URL 안전한 랜덤 리프레시 토큰을 생성한다."""
    return secrets.token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    """리프레시 토큰을 SHA-256으로 해시한다. 단방향 저장용."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
