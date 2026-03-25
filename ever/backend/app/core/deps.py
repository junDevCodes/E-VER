"""인증/인가 의존성을 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import verify_token
from app.database import get_db
from app.models.enums import UserRole
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    db: Annotated[AsyncSession, Depends(get_db)],
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> User:
    """현재 인증된 사용자를 반환한다."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("인증 정보를 확인할 수 없습니다.")

    token = credentials.credentials
    try:
        payload = verify_token(token)
        user_id = uuid.UUID(payload.sub)
    except (ValueError, TypeError) as error:
        raise UnauthorizedError("인증 정보를 확인할 수 없습니다.") from error

    result = await db.execute(
        select(User)
        .options(selectinload(User.credential), selectinload(User.oauth_accounts))
        .where(User.id == user_id)
        .limit(1)
    )
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise UnauthorizedError("인증 정보를 확인할 수 없습니다.")

    return user


async def require_admin(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """admin 역할이 필요한 요청에서 현재 사용자를 검증한다."""
    if user.role_enum != UserRole.ADMIN:
        raise ForbiddenError("관리자 권한이 필요합니다.")

    return user


async def require_manager_or_admin(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """manager 또는 admin 역할이 필요한 요청에서 현재 사용자를 검증한다."""
    if not user.role_enum.has_admin_access():
        raise ForbiddenError("관리자 또는 매니저 권한이 필요합니다.")

    return user


async def require_body_avatar_access(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """body-avatar 기능 접근이 허용된 사용자를 검증한다.

    허용: user, manager, admin. 차단: vendor.
    요청에 user_id를 받지 않으며, 현재 로그인 사용자 자신만 대상이다.
    """
    if user.role_enum == UserRole.VENDOR:
        raise ForbiddenError("Vendor 계정은 body avatar 생성을 사용할 수 없습니다.")
    return user


async def require_vendor_access(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """vendor 이상 역할(vendor, manager, admin)이 필요한 요청에서 현재 사용자를 검증한다."""
    if not user.role_enum.has_vendor_access():
        raise ForbiddenError("운영자 권한이 필요합니다.")

    return user


async def get_optional_user(
    db: Annotated[AsyncSession, Depends(get_db)],
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> User | None:
    """인증 토큰이 있으면 사용자를 반환하고, 없으면 None을 반환한다.

    게스트 접근과 로그인 접근을 모두 허용하는 엔드포인트에서 사용한다.
    토큰이 유효하지 않으면 UnauthorizedError를 발생시킨다.
    """
    if credentials is None:
        return None

    token = credentials.credentials
    try:
        payload = verify_token(token)
        user_id = uuid.UUID(payload.sub)
    except (ValueError, TypeError) as error:
        raise UnauthorizedError("인증 정보를 확인할 수 없습니다.") from error

    result = await db.execute(
        select(User)
        .options(selectinload(User.credential), selectinload(User.oauth_accounts))
        .where(User.id == user_id)
        .limit(1)
    )
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise UnauthorizedError("인증 정보를 확인할 수 없습니다.")

    return user


def verify_brand_access(user: User, brand_id: uuid.UUID) -> None:
    """사용자가 해당 브랜드에 접근 권한이 있는지 검증한다.

    - admin/manager: 모든 브랜드 접근 가능
    - vendor: 자기 brand_id와 일치할 때만 접근 가능
    - user: 접근 불가

    권한이 없으면 ForbiddenError를 발생시킨다.
    """
    role = user.role_enum

    if role.has_admin_access():
        return

    if role == UserRole.VENDOR:
        if user.brand_id == brand_id:
            return
        raise ForbiddenError("해당 브랜드에 대한 접근 권한이 없습니다.")

    raise ForbiddenError("운영자 권한이 필요합니다.")
