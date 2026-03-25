"""관리자용 사용자 관리 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.models.brand import Brand
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.auth import UserCreateRequest, UserUpdateRequest
from app.schemas.brand import BrandCreate
from app.services.auth import create_managed_user
from app.services.brand import create_brand

logger = logging.getLogger(__name__)


async def _load_user_with_auth_relations(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> User | None:
    """응답 직렬화에 필요한 인증 관계를 함께 로드한다."""
    result = await db.execute(
        select(User)
        .options(selectinload(User.credential), selectinload(User.oauth_accounts))
        .where(User.id == user_id)
        .limit(1)
    )
    return result.scalar_one_or_none()


async def _ensure_brand_exists(db: AsyncSession, brand_id: uuid.UUID) -> None:
    """지정한 브랜드가 존재하는지 확인한다."""
    brand = await db.get(Brand, brand_id)
    if brand is None:
        raise NotFoundError("브랜드를 찾을 수 없습니다.")


async def list_users(
    db: AsyncSession,
    *,
    search: str | None = None,
    role: str | None = None,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[User], int]:
    """사용자 목록을 페이지네이션, 검색, 역할 필터와 함께 조회한다.

    반환값은 (사용자 목록, 전체 건수) 튜플이다.
    """
    base_query = select(User)
    count_query = select(func.count()).select_from(User)
    base_query = base_query.options(
        selectinload(User.credential),
        selectinload(User.oauth_accounts),
    )

    # 역할 필터
    if role is not None:
        base_query = base_query.where(User.role == role)
        count_query = count_query.where(User.role == role)

    # 이메일 또는 이름 검색
    if search is not None:
        search_pattern = f"%{search}%"
        search_filter = or_(
            User.email.ilike(search_pattern),
            User.name.ilike(search_pattern),
        )
        base_query = base_query.where(search_filter)
        count_query = count_query.where(search_filter)

    # 전체 건수
    total_result = await db.execute(count_query)
    total = total_result.scalar_one()

    # 페이지네이션 적용
    offset = (page - 1) * per_page
    items_query = (
        base_query
        .order_by(User.created_at.desc())
        .offset(offset)
        .limit(per_page)
    )
    result = await db.execute(items_query)
    users = list(result.scalars().all())

    return users, total


async def create_user(
    db: AsyncSession,
    payload: UserCreateRequest,
) -> User:
    """관리자가 새 사용자를 생성한다.

    vendor 역할에는 brand_id가 필수이며, 이메일 중복을 검증한다.
    """
    if payload.brand_id is not None:
        await _ensure_brand_exists(db, payload.brand_id)

    user = await create_managed_user(
        db,
        email=payload.email,
        password=payload.password,
        name=payload.name,
        role=payload.role,
        brand_id=payload.brand_id,
        is_active=payload.is_active,
        email_verified=True,
    )
    return user


async def update_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
) -> User:
    """관리자가 사용자 정보를 수정한다."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise NotFoundError("사용자를 찾을 수 없습니다.")

    update_data = payload.model_dump(exclude_unset=True)
    if not update_data:
        return await _load_user_with_auth_relations(db, user.id) or user

    # vendor 역할 전환 시 brand_id 교차 검증
    new_role = update_data.get("role")
    new_brand_id = update_data.get("brand_id")

    if new_role is not None:
        update_data["role"] = new_role.value

    effective_role = (new_role or UserRole(user.role))
    effective_brand_id = new_brand_id if "brand_id" in update_data else user.brand_id

    if effective_role == UserRole.VENDOR and effective_brand_id is None:
        raise ValidationError("vendor 역할에는 brand_id가 필수입니다.")
    if effective_role != UserRole.VENDOR and effective_brand_id is not None:
        # vendor가 아닌 역할로 전환 시 brand_id 자동 해제
        update_data["brand_id"] = None
    if effective_role == UserRole.VENDOR and effective_brand_id is not None:
        await _ensure_brand_exists(db, effective_brand_id)

    for field, value in update_data.items():
        setattr(user, field, value)

    user.updated_at = datetime.now(timezone.utc)
    await db.flush()
    return await _load_user_with_auth_relations(db, user.id) or user


async def onboard_vendor_user(
    db: AsyncSession,
    *,
    user: User,
    brand_name: str,
) -> tuple[User, Brand]:
    """일반 사용자를 새 브랜드 운영자(vendor)로 전환한다."""
    if user.role_enum != UserRole.USER:
        raise ConflictError("일반 사용자 계정만 업체 등록을 진행할 수 있습니다.")
    if user.brand_id is not None:
        raise ConflictError("이미 브랜드가 연결된 계정입니다.")

    brand = await create_brand(
        db,
        BrandCreate(
            name=brand_name,
            contact_email=user.email,
        ),
    )

    user.role = UserRole.VENDOR.value
    user.brand_id = brand.id
    user.updated_at = datetime.now(timezone.utc)
    await db.flush()

    hydrated_user = await _load_user_with_auth_relations(db, user.id) or user
    return hydrated_user, brand
