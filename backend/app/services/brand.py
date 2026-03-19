"""브랜드 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.models.brand import Brand
from app.schemas.brand import BrandCreate, BrandUpdate

logger = logging.getLogger(__name__)


async def list_brands(
    db: AsyncSession,
    *,
    search: str | None = None,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[Brand], int]:
    """브랜드 목록을 페이지네이션, 검색과 함께 조회한다.

    활성 브랜드만 반환한다.
    반환값은 (브랜드 목록, 전체 건수) 튜플이다.
    """
    base_query = select(Brand).where(Brand.is_active.is_(True))
    count_query = select(func.count()).select_from(Brand).where(Brand.is_active.is_(True))

    if search is not None:
        search_pattern = f"%{search}%"
        base_query = base_query.where(Brand.name.ilike(search_pattern))
        count_query = count_query.where(Brand.name.ilike(search_pattern))

    total_result = await db.execute(count_query)
    total = total_result.scalar_one()

    offset = (page - 1) * per_page
    items_query = (
        base_query
        .order_by(Brand.created_at.desc())
        .offset(offset)
        .limit(per_page)
    )
    result = await db.execute(items_query)
    brands = list(result.scalars().all())

    return brands, total


async def get_brand(db: AsyncSession, brand_id: uuid.UUID) -> Brand:
    """브랜드 상세를 조회한다. 없으면 NotFoundError를 발생한다."""
    result = await db.execute(select(Brand).where(Brand.id == brand_id))
    brand = result.scalar_one_or_none()
    if brand is None:
        raise NotFoundError("브랜드를 찾을 수 없습니다.")
    return brand


async def create_brand(db: AsyncSession, payload: BrandCreate) -> Brand:
    """새 브랜드를 생성한다."""
    brand = Brand(**payload.model_dump())
    db.add(brand)
    await db.flush()
    await db.refresh(brand)
    return brand


async def update_brand(
    db: AsyncSession,
    brand_id: uuid.UUID,
    payload: BrandUpdate,
) -> Brand:
    """브랜드 정보를 수정한다."""
    brand = await get_brand(db, brand_id)

    update_data = payload.model_dump(exclude_unset=True)
    if not update_data:
        return brand

    for field, value in update_data.items():
        setattr(brand, field, value)

    brand.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(brand)
    return brand


async def delete_brand(db: AsyncSession, brand_id: uuid.UUID) -> None:
    """브랜드를 소프트 삭제한다 (is_active = False)."""
    brand = await get_brand(db, brand_id)
    brand.is_active = False
    brand.updated_at = datetime.now(timezone.utc)
    await db.flush()
