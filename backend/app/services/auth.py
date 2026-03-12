"""사용자 인증 관련 비즈니스 로직을 제공한다."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import inspect, select, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, verify_password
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
        role="user",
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
        existing_user.role = "admin"
        existing_user.is_active = True
        await db.flush()
        return existing_user

    user = User(
        email=normalized_email,
        name=nickname,
        password_hash=password_hash,
        role="admin",
        is_active=True,
    )
    db.add(user)
    await db.flush()
    return user
