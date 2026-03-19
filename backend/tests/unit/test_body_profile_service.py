"""바디 프로필 서비스 단위 테스트를 제공한다."""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.schemas.body_profile import UserBodyProfileCreate, UserBodyProfileUpdate
from app.services.auth import register_user
from app.services.body_profile import (
    create_body_profile,
    list_body_profiles,
    update_body_profile,
)


@pytest_asyncio.fixture
async def test_user(async_session: AsyncSession):
    """테스트용 사용자를 생성한다."""
    return await register_user(
        async_session,
        email="bodytest@example.com",
        password="password1234",
        nickname="바디테스트",
    )


@pytest_asyncio.fixture
async def other_user(async_session: AsyncSession):
    """다른 사용자를 생성한다."""
    return await register_user(
        async_session,
        email="other@example.com",
        password="password1234",
        nickname="다른사용자",
    )


class TestListBodyProfiles:
    """바디 프로필 목록 조회를 검증한다."""

    @pytest.mark.asyncio
    async def test_프로필이_없으면_빈_목록을_반환한다(
        self, async_session: AsyncSession, test_user
    ):
        result = await list_body_profiles(async_session, test_user.id)
        assert result == []

    @pytest.mark.asyncio
    async def test_생성된_프로필을_최신순으로_반환한다(
        self, async_session: AsyncSession, test_user
    ):
        await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="프로필A"),
        )
        await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="프로필B"),
        )

        result = await list_body_profiles(async_session, test_user.id)

        assert len(result) == 2
        assert result[0].profile_name == "프로필B"
        assert result[1].profile_name == "프로필A"

    @pytest.mark.asyncio
    async def test_다른_사용자의_프로필은_조회되지_않는다(
        self, async_session: AsyncSession, test_user, other_user
    ):
        await create_body_profile(
            async_session,
            other_user.id,
            UserBodyProfileCreate(profile_name="다른프로필"),
        )

        result = await list_body_profiles(async_session, test_user.id)
        assert result == []


class TestCreateBodyProfile:
    """바디 프로필 생성을 검증한다."""

    @pytest.mark.asyncio
    async def test_기본_프로필을_생성한다(
        self, async_session: AsyncSession, test_user
    ):
        payload = UserBodyProfileCreate(
            profile_name="기본 프로필",
            height_cm=175.0,
            shoulder_width_cm=45.0,
            chest_circumference_cm=95.0,
        )

        profile = await create_body_profile(async_session, test_user.id, payload)

        assert profile.profile_name == "기본 프로필"
        assert float(profile.height_cm) == 175.0
        assert float(profile.shoulder_width_cm) == 45.0
        assert float(profile.chest_circumference_cm) == 95.0
        assert profile.user_id == test_user.id
        assert profile.is_default is False

    @pytest.mark.asyncio
    async def test_동일_이름_프로필_생성_시_충돌_에러를_발생한다(
        self, async_session: AsyncSession, test_user
    ):
        await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="중복테스트"),
        )

        with pytest.raises(ConflictError):
            await create_body_profile(
                async_session,
                test_user.id,
                UserBodyProfileCreate(profile_name="중복테스트"),
            )

    @pytest.mark.asyncio
    async def test_기본_프로필_설정_시_기존_기본을_해제한다(
        self, async_session: AsyncSession, test_user
    ):
        first = await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="첫번째", is_default=True),
        )
        assert first.is_default is True

        second = await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="두번째", is_default=True),
        )

        await async_session.refresh(first)
        assert first.is_default is False
        assert second.is_default is True


class TestUpdateBodyProfile:
    """바디 프로필 수정을 검증한다."""

    @pytest.mark.asyncio
    async def test_측정값을_수정한다(
        self, async_session: AsyncSession, test_user
    ):
        profile = await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="수정대상", height_cm=170.0),
        )

        updated = await update_body_profile(
            async_session,
            test_user.id,
            profile.id,
            UserBodyProfileUpdate(height_cm=180.0),
        )

        assert float(updated.height_cm) == 180.0
        assert updated.profile_name == "수정대상"

    @pytest.mark.asyncio
    async def test_다른_사용자의_프로필_수정_시_NotFound를_발생한다(
        self, async_session: AsyncSession, test_user, other_user
    ):
        profile = await create_body_profile(
            async_session,
            other_user.id,
            UserBodyProfileCreate(profile_name="타인프로필"),
        )

        with pytest.raises(NotFoundError):
            await update_body_profile(
                async_session,
                test_user.id,
                profile.id,
                UserBodyProfileUpdate(height_cm=180.0),
            )

    @pytest.mark.asyncio
    async def test_존재하지_않는_프로필_수정_시_NotFound를_발생한다(
        self, async_session: AsyncSession, test_user
    ):
        with pytest.raises(NotFoundError):
            await update_body_profile(
                async_session,
                test_user.id,
                uuid.uuid4(),
                UserBodyProfileUpdate(height_cm=180.0),
            )

    @pytest.mark.asyncio
    async def test_기본_프로필_전환_시_기존_기본을_해제한다(
        self, async_session: AsyncSession, test_user
    ):
        first = await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="A", is_default=True),
        )
        second = await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="B"),
        )

        await update_body_profile(
            async_session,
            test_user.id,
            second.id,
            UserBodyProfileUpdate(is_default=True),
        )

        await async_session.refresh(first)
        await async_session.refresh(second)
        assert first.is_default is False
        assert second.is_default is True

    @pytest.mark.asyncio
    async def test_빈_업데이트는_기존_값을_유지한다(
        self, async_session: AsyncSession, test_user
    ):
        profile = await create_body_profile(
            async_session,
            test_user.id,
            UserBodyProfileCreate(profile_name="유지테스트", height_cm=170.0),
        )

        updated = await update_body_profile(
            async_session,
            test_user.id,
            profile.id,
            UserBodyProfileUpdate(),
        )

        assert float(updated.height_cm) == 170.0
        assert updated.profile_name == "유지테스트"
