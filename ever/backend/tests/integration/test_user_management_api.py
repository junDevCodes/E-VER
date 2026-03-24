"""관리자 사용자 관리 API 통합 테스트를 제공한다."""

from __future__ import annotations

import uuid
from datetime import timedelta

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import create_access_token
from app.models.brand import Brand
from app.models.enums import UserRole
from app.models.user import User
from app.services.auth import create_managed_user, register_user


BASE_URL = "/api/v1/users"


def _make_token(user: User) -> str:
    """테스트용 액세스 토큰을 생성한다."""
    return create_access_token(
        data={"sub": str(user.id), "role": user.role},
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )


@pytest_asyncio.fixture
async def manager_user(async_session: AsyncSession) -> User:
    """manager 역할 사용자를 생성한다."""
    user = await create_managed_user(
        async_session,
        email="manager@ever.com",
        password="manager1234!",
        name="매니저",
        role=UserRole.MANAGER,
        brand_id=None,
        is_active=True,
        email_verified=True,
    )
    return user


@pytest_asyncio.fixture
async def manager_token(manager_user: User) -> str:
    """manager 액세스 토큰을 제공한다."""
    return _make_token(manager_user)


@pytest_asyncio.fixture
async def test_brand(async_session: AsyncSession) -> Brand:
    """테스트용 브랜드를 생성한다."""
    brand = Brand(name="테스트브랜드")
    async_session.add(brand)
    await async_session.flush()
    return brand


class TestGetUsers:
    """GET /api/v1/users 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_관리자가_사용자_목록을_조회한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
        )

        assert response.status_code == 200
        data = response.json()
        assert "items" in data
        assert "total" in data
        assert "page" in data
        assert "per_page" in data
        assert data["page"] == 1

    @pytest.mark.asyncio
    async def test_매니저가_사용자_목록을_조회한다(
        self, async_client: AsyncClient, manager_token: str
    ):
        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {manager_token}"},
        )

        assert response.status_code == 200

    @pytest.mark.asyncio
    async def test_일반_사용자는_조회_불가하다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
        )

        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_역할_필터로_사용자를_조회한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            params={"role": "user"},
        )

        assert response.status_code == 200
        data = response.json()
        for item in data["items"]:
            assert item["role"] == "user"

    @pytest.mark.asyncio
    async def test_검색어로_사용자를_조회한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        admin_token: str,
    ):
        await register_user(
            async_session,
            email="searchtest@example.com",
            password="password1234!",
            name="검색대상유저",
        )

        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            params={"search": "검색대상"},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["total"] >= 1
        assert any("검색대상" in item["name"] for item in data["items"])

    @pytest.mark.asyncio
    async def test_페이지네이션이_동작한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
    ):
        response = await async_client.get(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            params={"page": 1, "per_page": 2},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["per_page"] == 2
        assert len(data["items"]) <= 2

    @pytest.mark.asyncio
    async def test_인증_없이_접근하면_401을_반환한다(
        self, async_client: AsyncClient
    ):
        response = await async_client.get(BASE_URL)
        assert response.status_code == 401


class TestCreateUser:
    """POST /api/v1/users 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_관리자가_일반_사용자를_생성한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "email": "newuser@example.com",
                "password": "password1234!",
                "name": "새사용자",
                "role": "user",
            },
        )

        assert response.status_code == 201
        data = response.json()
        assert data["email"] == "newuser@example.com"
        assert data["name"] == "새사용자"
        assert data["role"] == "user"
        assert data["is_active"] is True
        assert data["email_verified"] is True
        assert "id" in data

    @pytest.mark.asyncio
    async def test_vendor_역할_생성_시_brand_id_필수(
        self, async_client: AsyncClient, admin_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "email": "vendor@example.com",
                "password": "password1234!",
                "name": "벤더사용자",
                "role": "vendor",
            },
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_vendor_역할에_brand_id_포함하여_생성한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "email": "vendor2@example.com",
                "password": "password1234!",
                "name": "벤더사용자",
                "role": "vendor",
                "brand_id": str(test_brand.id),
            },
        )

        assert response.status_code == 201
        data = response.json()
        assert data["role"] == "vendor"
        assert data["brand_id"] == str(test_brand.id)

    @pytest.mark.asyncio
    async def test_vendor_역할_생성_시_존재하지_않는_brand_id는_404를_반환한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "email": "ghost-brand@example.com",
                "password": "password1234!",
                "name": "유령브랜드사용자",
                "role": "vendor",
                "brand_id": str(uuid.uuid4()),
            },
        )

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_중복_이메일_생성_시_409를_반환한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        admin_token: str,
    ):
        await register_user(
            async_session,
            email="duplicate@example.com",
            password="password1234!",
            name="기존사용자",
        )

        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "email": "duplicate@example.com",
                "password": "password1234!",
                "name": "중복사용자",
            },
        )

        assert response.status_code == 409

    @pytest.mark.asyncio
    async def test_매니저는_사용자_생성_불가하다(
        self, async_client: AsyncClient, manager_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {manager_token}"},
            json={
                "email": "bymanager@example.com",
                "password": "password1234!",
                "name": "매니저생성시도",
            },
        )

        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_일반_사용자는_사용자_생성_불가하다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
            json={
                "email": "byuser@example.com",
                "password": "password1234!",
                "name": "일반사용자시도",
            },
        )

        assert response.status_code == 403


class TestUpdateUser:
    """PUT /api/v1/users/{id} 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_관리자가_사용자_역할을_변경한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"role": "manager"},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["role"] == "manager"

    @pytest.mark.asyncio
    async def test_관리자가_사용자를_비활성화한다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_active": False},
        )

        assert response.status_code == 200
        assert response.json()["is_active"] is False

    @pytest.mark.asyncio
    async def test_존재하지_않는_사용자_수정_시_404를_반환한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        fake_id = uuid.uuid4()
        response = await async_client.put(
            f"{BASE_URL}/{fake_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": "존재하지않음"},
        )

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_매니저는_사용자_수정_불가하다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        manager_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {manager_token}"},
            json={"name": "수정시도"},
        )

        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_vendor_사용자_재할당_시_존재하지_않는_brand_id는_404를_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        vendor_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{vendor_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"brand_id": str(uuid.uuid4())},
        )

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_공백_이름_수정_시_422를_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": "   "},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_빈_body_수정도_현재_사용자_상태를_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["id"] == str(general_user.id)
        assert data["name"] == general_user.name
        assert data["email_verified"] is False

    @pytest.mark.asyncio
    async def test_null_이름_수정_시_422를_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": None},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_null_역할_수정_시_422를_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"role": None},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_null_활성_상태_수정_시_422를_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        general_user: User,
    ):
        response = await async_client.put(
            f"{BASE_URL}/{general_user.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_active": None},
        )

        assert response.status_code == 422
