"""브랜드 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.models.brand import Brand
from app.schemas.brand import BrandCreate, BrandUpdate

logger = logging.getLogger(__name__)


def normalize_brand_name(name: str) -> str:
    """브랜드명을 비교 가능한 형태로 정규화한다."""
    normalized = " ".join(name.split())
    if normalized == "":
        raise ValidationError("브랜드명을 입력해 주세요.")
    return normalized


async def find_active_brand_by_name(
    db: AsyncSession,
    name: str,
    *,
    exclude_brand_id: uuid.UUID | None = None,
) -> Brand | None:
    """활성 브랜드 중 동일 이름(대소문자 무시)을 조회한다."""
    normalized_name = normalize_brand_name(name)
    stmt = select(Brand).where(
        Brand.is_active.is_(True),
        func.lower(func.trim(Brand.name)) == normalized_name.lower(),
    )
    if exclude_brand_id is not None:
        stmt = stmt.where(Brand.id != exclude_brand_id)

    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def ensure_active_brand_name_available(
    db: AsyncSession,
    name: str,
    *,
    exclude_brand_id: uuid.UUID | None = None,
) -> None:
    """활성 브랜드 이름 중복 여부를 검증한다."""
    existing_brand = await find_active_brand_by_name(
        db,
        name,
        exclude_brand_id=exclude_brand_id,
    )
    if existing_brand is not None:
        raise ConflictError("이미 사용 중인 업체명입니다.")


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
    payload_data = payload.model_dump()
    payload_data["name"] = normalize_brand_name(payload_data["name"])
    await ensure_active_brand_name_available(db, payload_data["name"])

    brand = Brand(**payload_data)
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

    if "name" in update_data:
        update_data["name"] = normalize_brand_name(update_data["name"])

    effective_name = update_data.get("name", brand.name)
    effective_is_active = update_data.get("is_active", brand.is_active)
    if effective_is_active:
        await ensure_active_brand_name_available(
            db,
            effective_name,
            exclude_brand_id=brand_id,
        )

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
