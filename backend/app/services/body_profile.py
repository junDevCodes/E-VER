"""사용자 바디 프로필 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.models.user_body_profile import UserBodyProfile
from app.schemas.body_profile import UserBodyProfileCreate, UserBodyProfileUpdate

logger = logging.getLogger(__name__)


async def list_body_profiles(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> list[UserBodyProfile]:
    """사용자의 바디 프로필 목록을 조회한다."""
    stmt = (
        select(UserBodyProfile)
        .where(UserBodyProfile.user_id == user_id)
        .order_by(UserBodyProfile.created_at.desc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def create_body_profile(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: UserBodyProfileCreate,
) -> UserBodyProfile:
    """새 바디 프로필을 생성한다.

    is_default가 True인 경우 기존 기본 프로필의 is_default를 해제한다.
    동일 사용자에게 같은 이름의 프로필이 존재하면 ConflictError를 발생한다.
    """
    if payload.is_default:
        await _clear_default_profile(db, user_id)

    profile = UserBodyProfile(
        user_id=user_id,
        **payload.model_dump(),
    )
    db.add(profile)

    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        logger.warning("바디 프로필 생성 실패: user_id=%s, name=%s", user_id, payload.profile_name)
        raise ConflictError(
            f"'{payload.profile_name}' 이름의 프로필이 이미 존재합니다."
        ) from exc

    await db.refresh(profile)
    return profile


async def update_body_profile(
    db: AsyncSession,
    user_id: uuid.UUID,
    profile_id: uuid.UUID,
    payload: UserBodyProfileUpdate,
) -> UserBodyProfile:
    """기존 바디 프로필을 수정한다.

    본인 소유 프로필만 수정 가능하다.
    is_default를 True로 변경하면 기존 기본 프로필을 해제한다.
    """
    profile = await _get_own_profile(db, user_id, profile_id)

    update_data = payload.model_dump(exclude_unset=True)
    if not update_data:
        return profile

    # 기본 프로필 전환 처리
    if update_data.get("is_default") is True:
        await _clear_default_profile(db, user_id)

    for field, value in update_data.items():
        setattr(profile, field, value)

    profile.updated_at = datetime.now(timezone.utc)

    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        new_name = update_data.get("profile_name", profile.profile_name)
        raise ConflictError(
            f"'{new_name}' 이름의 프로필이 이미 존재합니다."
        ) from exc

    await db.refresh(profile)
    return profile


async def _get_own_profile(
    db: AsyncSession,
    user_id: uuid.UUID,
    profile_id: uuid.UUID,
) -> UserBodyProfile:
    """본인 소유의 프로필을 조회한다. 없으면 NotFoundError를 발생한다."""
    stmt = select(UserBodyProfile).where(
        UserBodyProfile.id == profile_id,
        UserBodyProfile.user_id == user_id,
    )
    result = await db.execute(stmt)
    profile = result.scalar_one_or_none()

    if profile is None:
        raise NotFoundError("바디 프로필을 찾을 수 없습니다.")

    return profile


async def _clear_default_profile(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> None:
    """사용자의 기존 기본 프로필을 해제한다."""
    stmt = (
        update(UserBodyProfile)
        .where(
            UserBodyProfile.user_id == user_id,
            UserBodyProfile.is_default.is_(True),
        )
        .values(is_default=False)
    )
    await db.execute(stmt)
