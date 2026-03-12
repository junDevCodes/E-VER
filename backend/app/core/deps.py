"""인증/인가 의존성을 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import verify_token
from app.database import get_db
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def _credentials_exception(detail: str) -> HTTPException:
    """인증 실패 응답을 생성한다."""
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    db: Annotated[AsyncSession, Depends(get_db)],
    token: Annotated[str, Depends(oauth2_scheme)],
) -> User:
    """현재 인증된 사용자를 반환한다."""
    try:
        payload = verify_token(token)
        user_id = uuid.UUID(payload.sub)
    except (ValueError, TypeError) as error:
        raise _credentials_exception("인증 정보를 확인할 수 없습니다.") from error

    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise _credentials_exception("인증 정보를 확인할 수 없습니다.")

    return user


async def require_admin(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """관리자 권한이 필요한 요청에서 현재 사용자를 검증한다."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="관리자 권한이 필요합니다.",
        )

    return user
