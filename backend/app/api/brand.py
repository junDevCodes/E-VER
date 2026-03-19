"""브랜드 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.database import get_db
from app.models.user import User
from app.schemas.brand import (
    BrandCreate,
    BrandListResponse,
    BrandResponse,
    BrandUpdate,
)
from app.services.brand import (
    create_brand,
    delete_brand,
    get_brand,
    list_brands,
    update_brand,
)

brand_router = APIRouter(prefix="/api/v1/brands", tags=["brands"])


@brand_router.get(
    "",
    response_model=BrandListResponse,
)
async def get_brands(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=200)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
) -> BrandListResponse:
    """브랜드 목록을 조회한다. 인증 없이 접근 가능하다."""
    brands, total = await list_brands(db, search=search, page=page, per_page=per_page)
    return BrandListResponse(
        items=[BrandResponse.model_validate(b) for b in brands],
        total=total,
        page=page,
        per_page=per_page,
    )


@brand_router.get(
    "/{brand_id}",
    response_model=BrandResponse,
)
async def get_brand_detail(
    brand_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BrandResponse:
    """브랜드 상세를 조회한다. 인증 없이 접근 가능하다."""
    brand = await get_brand(db, brand_id)
    return BrandResponse.model_validate(brand)


@brand_router.post(
    "",
    response_model=BrandResponse,
    status_code=201,
)
async def create_new_brand(
    payload: BrandCreate,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BrandResponse:
    """새 브랜드를 생성한다. admin 역할만 가능하다."""
    brand = await create_brand(db, payload)
    return BrandResponse.model_validate(brand)


@brand_router.put(
    "/{brand_id}",
    response_model=BrandResponse,
)
async def update_existing_brand(
    brand_id: uuid.UUID,
    payload: BrandUpdate,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BrandResponse:
    """브랜드 정보를 수정한다. admin 역할만 가능하다."""
    brand = await update_brand(db, brand_id, payload)
    return BrandResponse.model_validate(brand)


@brand_router.delete(
    "/{brand_id}",
    status_code=204,
    response_model=None,
)
async def delete_existing_brand(
    brand_id: uuid.UUID,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    """브랜드를 소프트 삭제한다. admin 역할만 가능하다."""
    await delete_brand(db, brand_id)
