"""JWT 토큰과 비밀번호 해시 유틸리티를 제공한다."""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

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


def create_access_token(data: dict, expires_delta: timedelta) -> str:
    """지정한 만료 시간을 가진 JWT 액세스 토큰을 생성한다."""
    expire_at = datetime.now(timezone.utc) + expires_delta
    to_encode = data.copy()
    to_encode["exp"] = int(expire_at.timestamp())
    return jwt.encode(
        to_encode,
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )


def verify_token(token: str) -> TokenPayload:
    """JWT 토큰을 검증하고 표준 페이로드를 반환한다."""
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        return TokenPayload.model_validate(payload)
    except ExpiredSignatureError as error:
        raise ValueError("로그인이 만료되었습니다.") from error
    except (InvalidTokenError, ValidationError) as error:
        raise ValueError("유효하지 않은 인증 토큰입니다.") from error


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
