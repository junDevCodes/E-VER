"""즐겨찾기 API 엔드포인트를 제공한다.

- POST /api/v1/favorites: 즐겨찾기 추가
- GET /api/v1/favorites: 즐겨찾기 목록 조회
- DELETE /api/v1/favorites/{garment_id}: 즐겨찾기 삭제
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.favorite import (
    FavoriteCreate,
    FavoriteListResponse,
    FavoriteResponse,
)
from app.services.favorite import (
    add_favorite,
    list_favorites,
    remove_favorite,
)

favorite_router = APIRouter(
    prefix="/api/v1/favorites",
    tags=["favorites"],
)


@favorite_router.post(
    "",
    response_model=FavoriteResponse,
    status_code=201,
)
async def create_favorite(
    payload: FavoriteCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> FavoriteResponse:
    """즐겨찾기를 추가한다.

    - 로그인 사용자만 호출 가능하다.
    - 이미 즐겨찾기한 상품이면 409 CONFLICT를 반환한다.
    """
    result = await add_favorite(db, user, payload.garment_id)
    return FavoriteResponse.model_validate(result)


@favorite_router.get(
    "",
    response_model=FavoriteListResponse,
)
async def get_favorites(
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
) -> FavoriteListResponse:
    """사용자의 즐겨찾기 목록을 조회한다.

    - 로그인 사용자만 호출 가능하다.
    - 본인의 즐겨찾기만 반환한다.
    """
    items, total = await list_favorites(db, user, page, per_page)
    return FavoriteListResponse(
        items=[FavoriteResponse.model_validate(row) for row in items],
        total=total,
        page=page,
        per_page=per_page,
    )


@favorite_router.delete(
    "/{garment_id}",
    status_code=204,
)
async def delete_favorite(
    garment_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> Response:
    """즐겨찾기를 삭제한다.

    - 로그인 사용자만 호출 가능하다.
    - 해당 즐겨찾기가 없으면 404를 반환한다.
    """
    await remove_favorite(db, user, garment_id)
    return Response(status_code=204)
