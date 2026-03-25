"""일반 사용자 업체 전환 API 통합 테스트를 제공한다."""

from __future__ import annotations

from datetime import timedelta

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import create_access_token
from app.models.enums import UserRole
from app.models.user import User
from app.services.auth import create_managed_user


BASE_URL = "/api/v1/users/me/vendor-onboarding"


def _make_token(user: User) -> str:
    """테스트용 액세스 토큰을 생성한다."""
    return create_access_token(
        data={"sub": str(user.id), "role": user.role},
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )


@pytest_asyncio.fixture
async def plain_user(async_session: AsyncSession) -> User:
    """업체 권한 전환 대상 일반 사용자를 생성한다."""
    return await create_managed_user(
        async_session,
        email="plain-user@ever.com",
        password="password1234!",
        name="일반회원",
        role=UserRole.USER,
        brand_id=None,
        is_active=True,
        email_verified=True,
    )


@pytest_asyncio.fixture
async def plain_user_token(plain_user: User) -> str:
    """일반 사용자 액세스 토큰을 제공한다."""
    return _make_token(plain_user)


class TestVendorOnboarding:
    """POST /api/v1/users/me/vendor-onboarding 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_일반_사용자가_업체명을_입력하면_vendor로_전환된다(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        plain_user: User,
        plain_user_token: str,
    ) -> None:
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {plain_user_token}"},
            json={"brand_name": "에버 시그니처"},
        )

        assert response.status_code == 201
        data = response.json()
        assert data["brand"]["name"] == "에버 시그니처"
        assert data["user"]["role"] == "vendor"
        assert data["user"]["brand_id"] == data["brand"]["id"]
        assert data["brand"]["contact_email"] == plain_user.email

        await async_session.refresh(plain_user)
        assert plain_user.role == "vendor"
        assert plain_user.brand_id is not None

    @pytest.mark.asyncio
    async def test_활성_브랜드명과_중복되면_409를_반환한다(
        self,
        async_client: AsyncClient,
        test_brand,
        plain_user_token: str,
    ) -> None:
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {plain_user_token}"},
            json={"brand_name": f"  {test_brand.name.upper()}  "},
        )

        assert response.status_code == 409
        assert response.json()["detail"] == "이미 사용 중인 업체명입니다."

    @pytest.mark.asyncio
    async def test_vendor_계정은_업체_전환을_다시_수행할_수_없다(
        self,
        async_client: AsyncClient,
        vendor_token: str,
    ) -> None:
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {vendor_token}"},
            json={"brand_name": "재등록 시도"},
        )

        assert response.status_code == 409
        assert response.json()["detail"] == "일반 사용자 계정만 업체 등록을 진행할 수 있습니다."

    @pytest.mark.asyncio
    async def test_인증_없이_업체_전환_요청하면_401을_반환한다(
        self,
        async_client: AsyncClient,
    ) -> None:
        response = await async_client.post(
            BASE_URL,
            json={"brand_name": "무권한 브랜드"},
        )

        assert response.status_code == 401
