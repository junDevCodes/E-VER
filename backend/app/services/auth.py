"""사용자 인증 관련 비즈니스 로직을 제공한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import inspect, select, text, update
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import (
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from app.models.enums import UserRole
from app.models.refresh_token import RefreshToken
from app.models.user import User

DEFAULT_ADMIN_EMAIL = "admin@autofit.com"
DEFAULT_ADMIN_PASSWORD = "admin1234"
DEFAULT_ADMIN_NICKNAME = "관리자"


def ensure_auth_schema(connection: Connection) -> None:
    """기존 데이터베이스에 인증 컬럼이 없으면 보완한다."""
    inspector = inspect(connection)
    if "users" not in inspector.get_table_names():
        return

    column_names = {column["name"] for column in inspector.get_columns("users")}
    if "password_hash" not in column_names:
        connection.execute(
            text("ALTER TABLE users ADD COLUMN password_hash VARCHAR(255)")
        )
        connection.execute(
            text("UPDATE users SET password_hash = '' WHERE password_hash IS NULL")
        )


def _now() -> datetime:
    """현재 UTC 시각을 반환한다."""
    return datetime.now(timezone.utc)


def _normalize_email(email: str) -> str:
    """이메일을 비교 가능한 형식으로 정규화한다."""
    return email.strip().lower()


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """이메일로 사용자를 조회한다."""
    stmt = select(User).where(User.email == _normalize_email(email)).limit(1)
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def register_user(
    db: AsyncSession,
    email: str,
    password: str,
    nickname: str,
) -> User:
    """중복 이메일을 확인한 뒤 일반 사용자를 생성한다."""
    normalized_email = _normalize_email(email)
    existing_user = await get_user_by_email(db, normalized_email)
    if existing_user is not None:
        raise ValueError("이미 사용 중인 이메일입니다.")

    user = User(
        email=normalized_email,
        name=nickname.strip(),
        password_hash=hash_password(password),
        role=UserRole.USER.value,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    return user


async def authenticate_user(
    db: AsyncSession,
    email: str,
    password: str,
) -> User | None:
    """이메일과 비밀번호를 검증하고 로그인 가능한 사용자를 반환한다."""
    user = await get_user_by_email(db, email)
    if user is None or not user.is_active:
        return None

    if not verify_password(password, user.password_hash):
        return None

    user.last_login_at = _now()
    await db.flush()
    return user


async def create_refresh_token(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> tuple[str, RefreshToken]:
    """새 리프레시 토큰을 생성하고 DB에 저장한다.

    반환값은 (평문 토큰, DB 레코드) 튜플이다.
    평문 토큰은 클라이언트에 전달하고, DB에는 해시만 저장한다.
    """
    raw_token = generate_refresh_token()
    token_hash = hash_refresh_token(raw_token)
    expires_at = _now() + timedelta(days=settings.refresh_token_expire_days)

    refresh_token = RefreshToken(
        user_id=user_id,
        token_hash=token_hash,
        expires_at=expires_at,
    )
    db.add(refresh_token)
    await db.flush()
    return raw_token, refresh_token


async def verify_refresh_token(
    db: AsyncSession,
    raw_token: str,
) -> RefreshToken | None:
    """평문 리프레시 토큰을 검증하고 유효한 DB 레코드를 반환한다.

    만료, 폐기, 존재하지 않는 토큰은 None을 반환한다.
    """
    token_hash = hash_refresh_token(raw_token)
    stmt = (
        select(RefreshToken)
        .where(
            RefreshToken.token_hash == token_hash,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > _now(),
        )
        .limit(1)
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def rotate_refresh_token(
    db: AsyncSession,
    old_token: RefreshToken,
) -> tuple[str, RefreshToken]:
    """기존 리프레시 토큰을 폐기하고 새 토큰을 발급한다 (토큰 회전)."""
    new_raw, new_record = await create_refresh_token(db, old_token.user_id)
    old_token.revoked_at = _now()
    old_token.replaced_by = new_record.id
    await db.flush()
    return new_raw, new_record


async def revoke_all_refresh_tokens(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> int:
    """사용자의 모든 활성 리프레시 토큰을 일괄 폐기한다."""
    stmt = (
        update(RefreshToken)
        .where(
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=_now())
    )
    result = await db.execute(stmt)
    await db.flush()
    return result.rowcount


async def seed_admin_user(
    db: AsyncSession,
    email: str = DEFAULT_ADMIN_EMAIL,
    password: str = DEFAULT_ADMIN_PASSWORD,
    nickname: str = DEFAULT_ADMIN_NICKNAME,
) -> User:
    """개발용 관리자 계정을 생성하거나 최신 상태로 맞춘다."""
    normalized_email = _normalize_email(email)
    password_hash = hash_password(password)
    existing_user = await get_user_by_email(db, normalized_email)

    if existing_user is not None:
        existing_user.name = nickname
        existing_user.password_hash = password_hash
        existing_user.role = UserRole.ADMIN.value
        existing_user.is_active = True
        await db.flush()
        return existing_user

    user = User(
        email=normalized_email,
        name=nickname,
        password_hash=password_hash,
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    return user
