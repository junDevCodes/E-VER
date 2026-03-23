"""즐겨찾기 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid

from sqlalchemy import delete, func, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.models.favorite import favorites
from app.models.garment import Garment
from app.models.user import User

logger = logging.getLogger(__name__)


async def add_favorite(
    db: AsyncSession,
    user: User,
    garment_id: uuid.UUID,
) -> dict:
    """즐겨찾기를 추가한다.

    - garment 존재 여부를 확인한다.
    - 이미 즐겨찾기되어 있으면 ConflictError를 발생시킨다.
    - 추가된 즐겨찾기의 garment_id, created_at을 반환한다.
    """
    # garment 존재 확인
    garment = await db.get(Garment, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # 이미 즐겨찾기 여부 확인
    existing_stmt = select(favorites).where(
        favorites.c.user_id == user.id,
        favorites.c.garment_id == garment_id,
    )
    existing_result = await db.execute(existing_stmt)
    if existing_result.first() is not None:
        raise ConflictError("이미 즐겨찾기에 추가된 상품입니다.")

    # 즐겨찾기 추가
    insert_stmt = (
        insert(favorites)
        .values(user_id=user.id, garment_id=garment_id)
        .returning(favorites.c.garment_id, favorites.c.created_at)
    )
    result = await db.execute(insert_stmt)
    row = result.first()
    await db.flush()

    logger.info(
        "즐겨찾기 추가 완료: user_id=%s, garment_id=%s",
        user.id,
        garment_id,
    )
    return {"garment_id": row.garment_id, "created_at": row.created_at}


async def list_favorites(
    db: AsyncSession,
    user: User,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list, int]:
    """사용자의 즐겨찾기 목록을 조회한다.

    - created_at 역순으로 정렬한다.
    - 페이지네이션을 적용한다.
    - (items, total) 튜플을 반환한다. items는 Row 객체 리스트이다.
    """
    # 전체 건수 조회
    count_stmt = (
        select(func.count())
        .select_from(favorites)
        .where(favorites.c.user_id == user.id)
    )
    total_result = await db.execute(count_stmt)
    total = total_result.scalar_one()

    # 페이지네이션 적용 목록 조회
    list_stmt = (
        select(favorites.c.garment_id, favorites.c.created_at)
        .where(favorites.c.user_id == user.id)
        .order_by(favorites.c.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    result = await db.execute(list_stmt)
    items = list(result.all())

    logger.info(
        "즐겨찾기 목록 조회 완료: user_id=%s, total=%d, page=%d, per_page=%d",
        user.id,
        total,
        page,
        per_page,
    )
    return items, total


async def remove_favorite(
    db: AsyncSession,
    user: User,
    garment_id: uuid.UUID,
) -> None:
    """즐겨찾기를 삭제한다.

    - 해당 즐겨찾기가 없으면 NotFoundError를 발생시킨다.
    """
    delete_stmt = (
        delete(favorites)
        .where(
            favorites.c.user_id == user.id,
            favorites.c.garment_id == garment_id,
        )
        .returning(favorites.c.garment_id)
    )
    result = await db.execute(delete_stmt)
    deleted = result.first()

    if deleted is None:
        raise NotFoundError("즐겨찾기에 해당 상품이 없습니다.")

    await db.flush()

    logger.info(
        "즐겨찾기 삭제 완료: user_id=%s, garment_id=%s",
        user.id,
        garment_id,
    )
