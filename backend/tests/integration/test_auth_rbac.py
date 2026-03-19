"""인증/RBAC 통합 테스트: 로그인, refresh, logout, 역할 검증을 검증한다."""

from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.enums import UserRole
from app.models.user import User


@pytest_asyncio.fixture
async def vendor_brand(async_session: AsyncSession) -> Brand:
    """테스트용 브랜드를 생성한다."""
    brand = Brand(name="테스트 브랜드", contact_email="brand@test.com")
    async_session.add(brand)
    await async_session.flush()
    return brand


@pytest_asyncio.fixture
async def vendor_user(
    async_session: AsyncSession,
    vendor_brand: Brand,
) -> User:
    """vendor 역할의 사용자를 생성한다."""
    user = User(
        email="vendor@test.com",
        name="테스트 벤더",
        password_hash="",
        role=UserRole.VENDOR.value,
        brand_id=vendor_brand.id,
        is_active=True,
    )
    from app.core.security import hash_password
    user.password_hash = hash_password("vendor1234")
    async_session.add(user)
    await async_session.flush()
    return user


@pytest.mark.asyncio
async def test_로그인_시_access_token과_refresh_token을_모두_반환한다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """로그인 응답에 access_token과 refresh_token이 포함되어야 한다."""
    response = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "admin@autofit.com", "password": "admin1234"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "access_token" in body
    assert "refresh_token" in body
    assert body["token_type"] == "bearer"


@pytest.mark.asyncio
async def test_refresh_token으로_새_토큰_쌍을_발급받는다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """유효한 refresh token으로 새 access/refresh token 쌍을 받아야 한다."""
    # 로그인
    login_response = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "admin@autofit.com", "password": "admin1234"},
    )
    old_refresh = login_response.json()["refresh_token"]

    # 리프레시
    refresh_response = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert refresh_response.status_code == 200
    body = refresh_response.json()
    assert "access_token" in body
    assert "refresh_token" in body
    # 새 refresh token은 이전과 달라야 한다 (회전)
    assert body["refresh_token"] != old_refresh


@pytest.mark.asyncio
async def test_사용된_refresh_token은_재사용_불가해야_한다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """회전된 이전 refresh token은 401을 반환해야 한다."""
    login_response = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "admin@autofit.com", "password": "admin1234"},
    )
    old_refresh = login_response.json()["refresh_token"]

    # 첫 리프레시 (성공)
    await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )

    # 이전 토큰으로 재시도 (실패)
    retry_response = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert retry_response.status_code == 401


@pytest.mark.asyncio
async def test_logout_후_refresh_token이_무효화되어야_한다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """로그아웃 후 기존 refresh token으로 갱신 시 401을 반환해야 한다."""
    login_response = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "admin@autofit.com", "password": "admin1234"},
    )
    body = login_response.json()
    access_token = body["access_token"]
    refresh_token = body["refresh_token"]

    # 로그아웃
    logout_response = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert logout_response.status_code == 204

    # 폐기된 refresh token으로 갱신 시도
    refresh_response = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert refresh_response.status_code == 401


@pytest.mark.asyncio
async def test_users_me_응답에_name과_role과_brand_id가_포함되어야_한다(
    async_client: AsyncClient,
    admin_user: User,
    admin_token: str,
) -> None:
    """/users/me 응답이 API 명세 필드를 모두 포함해야 한다."""
    response = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "관리자"
    assert body["role"] == "admin"
    assert "brand_id" in body
    assert "created_at" in body


@pytest.mark.asyncio
async def test_잘못된_refresh_token은_401을_반환해야_한다(
    async_client: AsyncClient,
) -> None:
    """존재하지 않는 refresh token은 거부되어야 한다."""
    response = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": "invalid-fake-token"},
    )
    assert response.status_code == 401
