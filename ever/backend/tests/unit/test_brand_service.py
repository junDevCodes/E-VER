"""브랜드 서비스 단위 테스트이다."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.models.brand import Brand
from app.schemas.brand import BrandCreate, BrandUpdate
from app.services.brand import (
    create_brand,
    delete_brand,
    get_brand,
    list_brands,
    update_brand,
)


class TestListBrands:
    """브랜드 목록 조회 테스트."""

    @pytest.mark.asyncio
    async def test_활성_브랜드만_반환한다(self, async_session: AsyncSession) -> None:
        active = Brand(name="활성 브랜드", contact_email="a@t.com")
        inactive = Brand(name="비활성 브랜드", contact_email="b@t.com", is_active=False)
        async_session.add_all([active, inactive])
        await async_session.flush()

        brands, total = await list_brands(async_session)
        names = [b.name for b in brands]
        assert "활성 브랜드" in names
        assert "비활성 브랜드" not in names
        assert total >= 1

    @pytest.mark.asyncio
    async def test_검색어로_필터링한다(self, async_session: AsyncSession) -> None:
        unique = uuid.uuid4().hex[:6]
        brand = Brand(name=f"유니크브랜드{unique}", contact_email=f"{unique}@t.com")
        async_session.add(brand)
        await async_session.flush()

        brands, total = await list_brands(async_session, search=f"유니크브랜드{unique}")
        assert total == 1
        assert brands[0].name == f"유니크브랜드{unique}"

    @pytest.mark.asyncio
    async def test_페이지네이션이_정상_동작한다(self, async_session: AsyncSession) -> None:
        for i in range(3):
            uid = uuid.uuid4().hex[:6]
            async_session.add(Brand(name=f"페이지브랜드{uid}", contact_email=f"p{uid}@t.com"))
        await async_session.flush()

        brands, total = await list_brands(async_session, page=1, per_page=2)
        assert len(brands) <= 2
        assert total >= 3


class TestGetBrand:
    """브랜드 단건 조회 테스트."""

    @pytest.mark.asyncio
    async def test_존재하는_브랜드를_반환한다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        brand = await get_brand(async_session, test_brand.id)
        assert brand.id == test_brand.id

    @pytest.mark.asyncio
    async def test_존재하지_않는_브랜드_시_NotFoundError(
        self,
        async_session: AsyncSession,
    ) -> None:
        with pytest.raises(NotFoundError):
            await get_brand(async_session, uuid.uuid4())


class TestCreateBrand:
    """브랜드 생성 테스트."""

    @pytest.mark.asyncio
    async def test_브랜드를_생성한다(self, async_session: AsyncSession) -> None:
        payload = BrandCreate(
            name="새 브랜드",
            contact_email="new@test.com",
            logo_url="https://example.com/logo.png",
        )
        brand = await create_brand(async_session, payload)
        assert brand.id is not None
        assert brand.name == "새 브랜드"
        assert brand.contact_email == "new@test.com"
        assert brand.is_active is True


class TestUpdateBrand:
    """브랜드 수정 테스트."""

    @pytest.mark.asyncio
    async def test_이름만_수정하면_다른_필드는_유지된다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        original_email = test_brand.contact_email
        payload = BrandUpdate(name="수정된 브랜드")
        brand = await update_brand(async_session, test_brand.id, payload)
        assert brand.name == "수정된 브랜드"
        assert brand.contact_email == original_email

    @pytest.mark.asyncio
    async def test_빈_업데이트는_변경_없이_반환한다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        payload = BrandUpdate()
        brand = await update_brand(async_session, test_brand.id, payload)
        assert brand.name == test_brand.name

    @pytest.mark.asyncio
    async def test_존재하지_않는_브랜드_수정_시_NotFoundError(
        self,
        async_session: AsyncSession,
    ) -> None:
        payload = BrandUpdate(name="없는 브랜드")
        with pytest.raises(NotFoundError):
            await update_brand(async_session, uuid.uuid4(), payload)


class TestDeleteBrand:
    """브랜드 소프트 삭제 테스트."""

    @pytest.mark.asyncio
    async def test_소프트_삭제하면_is_active가_False가_된다(
        self,
        async_session: AsyncSession,
    ) -> None:
        brand = Brand(name="삭제 대상", contact_email="del@t.com")
        async_session.add(brand)
        await async_session.flush()

        await delete_brand(async_session, brand.id)
        await async_session.refresh(brand)
        assert brand.is_active is False

    @pytest.mark.asyncio
    async def test_존재하지_않는_브랜드_삭제_시_NotFoundError(
        self,
        async_session: AsyncSession,
    ) -> None:
        with pytest.raises(NotFoundError):
            await delete_brand(async_session, uuid.uuid4())
