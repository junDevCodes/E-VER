"""바디 프로필 API 통합 테스트를 제공한다."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.services.body_profile import create_body_profile
from app.schemas.body_profile import UserBodyProfileCreate


BASE_URL = "/api/v1/users/me/body-profiles"


class TestGetBodyProfiles:
    """GET /api/v1/users/me/body-profiles 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_프로필_없을_때_빈_목록을_반환한다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
        )

        assert response.status_code == 200
        assert response.json() == []

    @pytest.mark.asyncio
    async def test_생성된_프로필_목록을_반환한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        general_user: User,
        user_token: str,
    ):
        await create_body_profile(
            async_session,
            general_user.id,
            UserBodyProfileCreate(profile_name="테스트프로필", height_cm=175.0),
        )

        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
        )

        assert response.status_code == 200
        data = response.json()
        assert len(data) == 1
        assert data[0]["profile_name"] == "테스트프로필"
        assert data[0]["height_cm"] == 175.0

    @pytest.mark.asyncio
    async def test_인증_없이_접근하면_401을_반환한다(
        self, async_client: AsyncClient
    ):
        response = await async_client.get(BASE_URL)
        assert response.status_code == 401


class TestCreateBodyProfile:
    """POST /api/v1/users/me/body-profiles 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_프로필을_생성하면_201과_생성된_데이터를_반환한다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
            json={
                "profile_name": "새 프로필",
                "height_cm": 175.0,
                "shoulder_width_cm": 45.0,
                "chest_circumference_cm": 95.0,
            },
        )

        assert response.status_code == 201
        data = response.json()
        assert data["profile_name"] == "새 프로필"
        assert data["height_cm"] == 175.0
        assert data["shoulder_width_cm"] == 45.0
        assert "id" in data
        assert "created_at" in data
        assert "updated_at" in data

    @pytest.mark.asyncio
    async def test_측정값_없이_이름만으로_생성할_수_있다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
            json={"profile_name": "빈 프로필"},
        )

        assert response.status_code == 201
        data = response.json()
        assert data["profile_name"] == "빈 프로필"
        assert data["height_cm"] is None

    @pytest.mark.asyncio
    async def test_동일_이름_중복_생성_시_409를_반환한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        general_user: User,
        user_token: str,
    ):
        await create_body_profile(
            async_session,
            general_user.id,
            UserBodyProfileCreate(profile_name="중복이름"),
        )

        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
            json={"profile_name": "중복이름"},
        )

        assert response.status_code == 409

    @pytest.mark.asyncio
    async def test_잘못된_측정값은_422를_반환한다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
            json={"profile_name": "잘못된 값", "height_cm": -10},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_기본_프로필로_설정할_수_있다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
            json={"profile_name": "기본", "is_default": True},
        )

        assert response.status_code == 201
        assert response.json()["is_default"] is True


class TestUpdateBodyProfile:
    """PUT /api/v1/users/me/body-profiles/{id} 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_프로필_측정값을_수정할_수_있다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        general_user: User,
        user_token: str,
    ):
        profile = await create_body_profile(
            async_session,
            general_user.id,
            UserBodyProfileCreate(profile_name="수정대상", height_cm=170.0),
        )

        response = await async_client.put(
            f"{BASE_URL}/{profile.id}",
            headers={"Authorization": f"Bearer {user_token}"},
            json={"height_cm": 180.0},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["height_cm"] == 180.0
        assert data["profile_name"] == "수정대상"

    @pytest.mark.asyncio
    async def test_존재하지_않는_프로필_수정_시_404를_반환한다(
        self, async_client: AsyncClient, user_token: str
    ):
        fake_id = uuid.uuid4()
        response = await async_client.put(
            f"{BASE_URL}/{fake_id}",
            headers={"Authorization": f"Bearer {user_token}"},
            json={"height_cm": 180.0},
        )

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_기본_프로필_전환_시_기존_기본을_해제한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        general_user: User,
        user_token: str,
    ):
        first = await create_body_profile(
            async_session,
            general_user.id,
            UserBodyProfileCreate(profile_name="첫번째", is_default=True),
        )
        second = await create_body_profile(
            async_session,
            general_user.id,
            UserBodyProfileCreate(profile_name="두번째"),
        )

        # 두번째를 기본으로 변경
        response = await async_client.put(
            f"{BASE_URL}/{second.id}",
            headers={"Authorization": f"Bearer {user_token}"},
            json={"is_default": True},
        )

        assert response.status_code == 200
        assert response.json()["is_default"] is True

        # 목록 조회로 첫번째 기본 해제 확인
        list_response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
        )
        profiles = list_response.json()
        first_profile = next(p for p in profiles if p["id"] == str(first.id))
        assert first_profile["is_default"] is False
