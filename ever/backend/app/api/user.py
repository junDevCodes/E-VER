"""사용자 관련 API 엔드포인트를 제공한다.

- /me/body-profiles: 본인 바디 프로필 CRUD
- /: 관리자용 사용자 관리 (목록/생성/수정)
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, require_admin, require_manager_or_admin
from app.database import get_db
from app.models.user import User
from app.schemas.auth import (
    UserCreateRequest,
    UserListResponse,
    UserResponse,
    UserUpdateRequest,
    VendorOnboardingRequest,
    VendorOnboardingResponse,
)
from app.schemas.brand import BrandResponse
from app.schemas.body_profile import (
    UserBodyProfileCreate,
    UserBodyProfileResponse,
    UserBodyProfileUpdate,
)
from app.services.body_profile import (
    create_body_profile,
    list_body_profiles,
    update_body_profile,
)
from app.services.user import (
    create_user,
    list_users,
    onboard_vendor_user,
    update_user,
)

user_router = APIRouter(tags=["users"])


# ── 관리자용 사용자 관리 ──────────────────────────────────


@user_router.post(
    "/me/vendor-onboarding",
    response_model=VendorOnboardingResponse,
    status_code=201,
)
async def onboard_current_user_as_vendor(
    payload: VendorOnboardingRequest,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VendorOnboardingResponse:
    """현재 일반 사용자를 새 브랜드 운영자(vendor)로 전환한다."""
    updated_user, brand = await onboard_vendor_user(
        db,
        user=user,
        brand_name=payload.brand_name,
    )
    return VendorOnboardingResponse(
        user=UserResponse.model_validate(updated_user),
        brand=BrandResponse.model_validate(brand),
    )


@user_router.get(
    "",
    response_model=UserListResponse,
)
async def get_users(
    _admin: Annotated[User, Depends(require_manager_or_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=200)] = None,
    role: Annotated[str | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
) -> UserListResponse:
    """사용자 목록을 조회한다. manager 또는 admin 역할이 필요하다."""
    users, total = await list_users(
        db,
        search=search,
        role=role,
        page=page,
        per_page=per_page,
    )
    return UserListResponse(
        items=[UserResponse.model_validate(u) for u in users],
        total=total,
        page=page,
        per_page=per_page,
    )


@user_router.post(
    "",
    response_model=UserResponse,
    status_code=201,
)
async def create_new_user(
    payload: UserCreateRequest,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """새 사용자를 생성한다. admin 역할만 가능하다."""
    user = await create_user(db, payload)
    return UserResponse.model_validate(user)


@user_router.put(
    "/{user_id}",
    response_model=UserResponse,
)
async def update_existing_user(
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """사용자 정보를 수정한다. admin 역할만 가능하다."""
    user = await update_user(db, user_id, payload)
    return UserResponse.model_validate(user)


# ── 본인 바디 프로필 ──────────────────────────────────────


@user_router.get(
    "/me/body-profiles",
    response_model=list[UserBodyProfileResponse],
)
async def get_my_body_profiles(
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[UserBodyProfileResponse]:
    """현재 사용자의 바디 프로필 목록을 조회한다."""
    profiles = await list_body_profiles(db, user.id)
    return [UserBodyProfileResponse.model_validate(p) for p in profiles]


@user_router.post(
    "/me/body-profiles",
    response_model=UserBodyProfileResponse,
    status_code=201,
)
async def create_my_body_profile(
    payload: UserBodyProfileCreate,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserBodyProfileResponse:
    """새 바디 프로필을 생성한다."""
    profile = await create_body_profile(db, user.id, payload)
    return UserBodyProfileResponse.model_validate(profile)


@user_router.put(
    "/me/body-profiles/{profile_id}",
    response_model=UserBodyProfileResponse,
)
async def update_my_body_profile(
    profile_id: uuid.UUID,
    payload: UserBodyProfileUpdate,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserBodyProfileResponse:
    """기존 바디 프로필을 수정한다."""
    profile = await update_body_profile(db, user.id, profile_id, payload)
    return UserBodyProfileResponse.model_validate(profile)
