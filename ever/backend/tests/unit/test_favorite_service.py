"""즐겨찾기 서비스 단위 테스트이다."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.user import User
from app.schemas.garment import PipelineStage
from app.services.favorite import add_favorite, list_favorites, remove_favorite


async def _create_garment(session: AsyncSession, brand: Brand) -> Garment:
    """테스트용 의류를 생성한다."""
    garment = Garment(
        name="테스트 의류",
        description="테스트용",
        brand_id=brand.id,
        category="top",
        asset_status=PipelineStage.READY,
    )
    session.add(garment)
    await session.flush()
    return garment


class TestAddFavorite:
    """즐겨찾기 추가 테스트."""

    @pytest.mark.asyncio
    async def test_즐겨찾기_추가_성공(
        self,
        async_session: AsyncSession,
        general_user: User,
        test_brand: Brand,
    ) -> None:
        garment = await _create_garment(async_session, test_brand)
        result = await add_favorite(async_session, general_user, garment.id)
        assert result["garment_id"] == garment.id
        assert result["created_at"] is not None

    @pytest.mark.asyncio
    async def test_존재하지_않는_의류에_즐겨찾기_추가_시_NotFoundError(
        self,
        async_session: AsyncSession,
        general_user: User,
    ) -> None:
        fake_id = uuid.uuid4()
        with pytest.raises(NotFoundError):
            await add_favorite(async_session, general_user, fake_id)

    @pytest.mark.asyncio
    async def test_중복_즐겨찾기_추가_시_ConflictError(
        self,
        async_session: AsyncSession,
        general_user: User,
        test_brand: Brand,
    ) -> None:
        garment = await _create_garment(async_session, test_brand)
        await add_favorite(async_session, general_user, garment.id)
        with pytest.raises(ConflictError):
            await add_favorite(async_session, general_user, garment.id)


class TestListFavorites:
    """즐겨찾기 목록 조회 테스트."""

    @pytest.mark.asyncio
    async def test_즐겨찾기가_없으면_빈_목록과_총수_0을_반환한다(
        self,
        async_session: AsyncSession,
        general_user: User,
    ) -> None:
        items, total = await list_favorites(async_session, general_user)
        assert items == []
        assert total == 0

    @pytest.mark.asyncio
    async def test_페이지네이션이_정상_동작한다(
        self,
        async_session: AsyncSession,
        general_user: User,
        test_brand: Brand,
    ) -> None:
        # 3개 의류를 즐겨찾기에 추가
        for _ in range(3):
            garment = await _create_garment(async_session, test_brand)
            await add_favorite(async_session, general_user, garment.id)

        # 첫 페이지 (per_page=2)
        items, total = await list_favorites(async_session, general_user, page=1, per_page=2)
        assert len(items) == 2
        assert total == 3

        # 두 번째 페이지
        items2, total2 = await list_favorites(async_session, general_user, page=2, per_page=2)
        assert len(items2) == 1
        assert total2 == 3


class TestRemoveFavorite:
    """즐겨찾기 삭제 테스트."""

    @pytest.mark.asyncio
    async def test_즐겨찾기_삭제_성공(
        self,
        async_session: AsyncSession,
        general_user: User,
        test_brand: Brand,
    ) -> None:
        garment = await _create_garment(async_session, test_brand)
        await add_favorite(async_session, general_user, garment.id)
        await remove_favorite(async_session, general_user, garment.id)

        items, total = await list_favorites(async_session, general_user)
        assert total == 0

    @pytest.mark.asyncio
    async def test_존재하지_않는_즐겨찾기_삭제_시_NotFoundError(
        self,
        async_session: AsyncSession,
        general_user: User,
    ) -> None:
        fake_id = uuid.uuid4()
        with pytest.raises(NotFoundError):
            await remove_favorite(async_session, general_user, fake_id)
