"""인증/RBAC 통합 테스트: 이메일 인증, 쿠키 refresh, Google 로그인 흐름을 검증한다."""

from __future__ import annotations

from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import create_email_verification_token
from app.models.enums import UserRole
from app.models.user import User
from app.services.auth import GoogleUserProfile, create_managed_user, get_user_by_email


def _refresh_cookie(client: AsyncClient) -> str:
    """현재 클라이언트에 저장된 refresh cookie를 반환한다."""
    refresh_token = client.cookies.get(settings.refresh_cookie_name)
    assert refresh_token is not None
    return refresh_token


@pytest.mark.asyncio
async def test_로그인_시_access_token과_refresh_cookie를_설정한다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """로그인 응답에 access token이 포함되고 refresh cookie가 설정되어야 한다."""
    response = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@ever.com", "password": "admin1234!"},
    )

    assert response.status_code == 200
    body = response.json()
    assert "access_token" in body
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "admin@ever.com"
    assert settings.refresh_cookie_name in response.headers["set-cookie"]
    assert _refresh_cookie(async_client)


@pytest.mark.asyncio
async def test_refresh_cookie로_새_access_token과_refresh_cookie를_재발급한다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """refresh cookie 호출 시 access token이 재발급되고 cookie가 회전되어야 한다."""
    await async_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@ever.com", "password": "admin1234!"},
    )
    old_refresh = _refresh_cookie(async_client)

    response = await async_client.post("/api/v1/auth/refresh")

    assert response.status_code == 200
    body = response.json()
    assert "access_token" in body
    assert _refresh_cookie(async_client) != old_refresh


@pytest.mark.asyncio
async def test_refresh_cookie가_127_0_0_1_origin에서도_재발급된다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """loopback alias(127.0.0.1)로 접속해도 refresh가 끊기지 않아야 한다."""
    await async_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@ever.com", "password": "admin1234!"},
    )

    response = await async_client.post(
        "/api/v1/auth/refresh",
        headers={"origin": "http://127.0.0.1:3000"},
    )

    assert response.status_code == 200
    assert "access_token" in response.json()


@pytest.mark.asyncio
async def test_refresh_cookie는_허용되지_않은_origin에서_403을_반환한다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """명시적으로 허용하지 않은 Origin에서는 refresh를 차단해야 한다."""
    await async_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@ever.com", "password": "admin1234!"},
    )

    response = await async_client.post(
        "/api/v1/auth/refresh",
        headers={"origin": "https://evil.example.com"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_logout_cookie가_127_0_0_1_origin에서도_정상_동작한다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """loopback alias(127.0.0.1)로 접속해도 로그아웃이 막히지 않아야 한다."""
    await async_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@ever.com", "password": "admin1234!"},
    )

    response = await async_client.post(
        "/api/v1/auth/logout",
        headers={"origin": "http://127.0.0.1:3000"},
    )

    assert response.status_code == 204


@pytest.mark.asyncio
async def test_cors_preflight가_127_0_0_1_origin을_허용한다(
    async_client: AsyncClient,
) -> None:
    """cross-origin 배포에서도 loopback alias에 대한 preflight가 성공해야 한다."""
    response = await async_client.options(
        "/api/v1/auth/refresh",
        headers={
            "origin": "http://127.0.0.1:3000",
            "access-control-request-method": "POST",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:3000"
    assert response.headers["access-control-allow-credentials"] == "true"


@pytest.mark.asyncio
async def test_회전된_이전_refresh_cookie는_재사용_불가하다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """회전된 이전 refresh cookie는 더 이상 사용할 수 없어야 한다."""
    await async_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@ever.com", "password": "admin1234!"},
    )
    old_refresh = _refresh_cookie(async_client)

    first_refresh = await async_client.post("/api/v1/auth/refresh")
    assert first_refresh.status_code == 200

    retry = await async_client.post(
        "/api/v1/auth/refresh",
        cookies={settings.refresh_cookie_name: old_refresh},
    )
    assert retry.status_code == 401


@pytest.mark.asyncio
async def test_logout_후_refresh_cookie가_무효화된다(
    async_client: AsyncClient,
    admin_user: User,
) -> None:
    """로그아웃 후 이전 refresh cookie로는 재발급할 수 없어야 한다."""
    await async_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@ever.com", "password": "admin1234!"},
    )
    refresh_token = _refresh_cookie(async_client)

    logout_response = await async_client.post("/api/v1/auth/logout")
    assert logout_response.status_code == 204

    refresh_response = await async_client.post(
        "/api/v1/auth/refresh",
        cookies={settings.refresh_cookie_name: refresh_token},
    )
    assert refresh_response.status_code == 401


@pytest.mark.asyncio
async def test_auth_me_응답에_이메일인증_상태가_포함된다(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """현재 사용자 조회 응답은 문서 필드를 모두 포함해야 한다."""
    response = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "관리자"
    assert body["role"] == "admin"
    assert body["email_verified"] is True
    assert "brand_id" in body
    assert "created_at" in body


@pytest.mark.asyncio
async def test_seed_admin_엔드포인트는_노출되지_않는다(
    async_client: AsyncClient,
) -> None:
    """관리자 시드 라우트는 외부 API에서 접근할 수 없어야 한다."""
    response = await async_client.post("/api/v1/auth/seed-admin")

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_미인증_이메일_로그인은_403을_반환한다(
    async_client: AsyncClient,
) -> None:
    """회원가입 직후에는 이메일 인증 전까지 로그인할 수 없어야 한다."""
    register_response = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": "pending@example.com",
            "password": "Password123!",
            "name": "미인증사용자",
        },
    )
    assert register_response.status_code == 201

    login_response = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "pending@example.com", "password": "Password123!"},
    )
    assert login_response.status_code == 403


@pytest.mark.asyncio
async def test_이메일_인증_후_로그인이_가능하다(
    async_client: AsyncClient,
    async_session: AsyncSession,
) -> None:
    """이메일 인증 엔드포인트 호출 후 로그인이 허용되어야 한다."""
    await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": "verified@example.com",
            "password": "Password123!",
            "name": "인증대상",
        },
    )
    user = await get_user_by_email(
        async_session, "verified@example.com", with_auth=True
    )
    assert user is not None

    token = create_email_verification_token(
        user_id=str(user.id),
        email=user.email,
        expires_delta=timedelta(minutes=settings.email_verification_expire_minutes),
    )
    verify_response = await async_client.get(
        "/api/v1/auth/verify-email",
        params={"token": token},
    )
    if settings.email_verification_success_redirect_url:
        assert verify_response.status_code == 303
        assert (
            verify_response.headers["location"]
            == settings.email_verification_success_redirect_url
        )
    else:
        assert verify_response.status_code == 200
        assert verify_response.json()["verified"] is True

    login_response = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "verified@example.com", "password": "Password123!"},
    )
    assert login_response.status_code == 200


@pytest.mark.asyncio
async def test_google_authorize가_인가_URL과_state를_반환한다(
    async_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """프론트엔드가 바로 사용할 Google 인가 URL을 생성해야 한다."""
    monkeypatch.setattr(settings, "google_oauth_client_id", "google-client-id")
    monkeypatch.setattr(settings, "google_oauth_client_secret", "google-client-secret")

    response = await async_client.get(
        "/api/v1/auth/google/authorize",
        params={"redirect_uri": "http://localhost:3000/auth/google/callback"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["authorization_url"].startswith(settings.google_oauth_authorize_url)
    assert body["state"]
    assert body["expires_in"] > 0


@pytest.mark.asyncio
async def test_google_callback이_기존_이메일_계정에_자동연동하지_않는다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """동일 이메일의 기존 계정이 있으면 자동 연동 대신 409를 반환해야 한다."""
    monkeypatch.setattr(settings, "google_oauth_client_id", "google-client-id")
    monkeypatch.setattr(settings, "google_oauth_client_secret", "google-client-secret")

    await create_managed_user(
        async_session,
        email="google-link@example.com",
        password="Password123!",
        name="기존계정",
        role=UserRole.USER,
        brand_id=None,
        is_active=True,
        email_verified=False,
    )

    async def fake_exchange(*, code: str, redirect_uri: str) -> dict[str, object]:
        return {"access_token": "google-access-token"}

    async def fake_profile(*, access_token: str) -> GoogleUserProfile:
        return GoogleUserProfile(
            provider_user_id="google-sub-123",
            email="google-link@example.com",
            email_verified=True,
            display_name="구글사용자",
            avatar_url="https://example.com/avatar.png",
        )

    monkeypatch.setattr(
        "app.services.auth._exchange_google_authorization_code", fake_exchange
    )
    monkeypatch.setattr("app.services.auth._fetch_google_user_profile", fake_profile)

    authorize_response = await async_client.get(
        "/api/v1/auth/google/authorize",
        params={"redirect_uri": "http://localhost:3000/auth/google/callback"},
    )
    state = authorize_response.json()["state"]

    callback_response = await async_client.post(
        "/api/v1/auth/google/callback",
        json={
            "code": "google-auth-code",
            "state": state,
            "redirect_uri": "http://localhost:3000/auth/google/callback",
        },
    )

    assert callback_response.status_code == 409
    assert "이미 등록된 이메일" in callback_response.json()["detail"]


@pytest.mark.asyncio
async def test_google_only_계정도_이메일인증_상태를_true로_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """새 Google 계정 생성 시 응답과 /me 모두 email_verified=true 여야 한다."""
    monkeypatch.setattr(settings, "google_oauth_client_id", "google-client-id")
    monkeypatch.setattr(settings, "google_oauth_client_secret", "google-client-secret")

    async def fake_exchange(*, code: str, redirect_uri: str) -> dict[str, object]:
        assert code == "google-new-user-code"
        assert redirect_uri == "http://localhost:3000/auth/google/callback"
        return {"access_token": "google-new-access-token"}

    async def fake_profile(*, access_token: str) -> GoogleUserProfile:
        assert access_token == "google-new-access-token"
        return GoogleUserProfile(
            provider_user_id="google-sub-new-123",
            email="google-only@example.com",
            email_verified=True,
            display_name="구글전용사용자",
            avatar_url="https://example.com/google-only.png",
        )

    monkeypatch.setattr(
        "app.services.auth._exchange_google_authorization_code", fake_exchange
    )
    monkeypatch.setattr("app.services.auth._fetch_google_user_profile", fake_profile)

    authorize_response = await async_client.get(
        "/api/v1/auth/google/authorize",
        params={"redirect_uri": "http://localhost:3000/auth/google/callback"},
    )
    state = authorize_response.json()["state"]

    callback_response = await async_client.post(
        "/api/v1/auth/google/callback",
        json={
            "code": "google-new-user-code",
            "state": state,
            "redirect_uri": "http://localhost:3000/auth/google/callback",
        },
    )

    assert callback_response.status_code == 200
    callback_body = callback_response.json()
    assert callback_body["user"]["email"] == "google-only@example.com"
    assert callback_body["user"]["email_verified"] is True

    me_response = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {callback_body['access_token']}"},
    )
    assert me_response.status_code == 200
    assert me_response.json()["email_verified"] is True

    user = await get_user_by_email(
        async_session, "google-only@example.com", with_auth=True
    )
    assert user is not None
    assert user.email_verified is True
    assert user.credential is None
    assert len(user.oauth_accounts) == 1
    assert user.oauth_accounts[0].provider == "google"


@pytest.mark.asyncio
async def test_잘못된_refresh_cookie는_401을_반환한다(
    async_client: AsyncClient,
) -> None:
    """존재하지 않는 refresh cookie는 거부되어야 한다."""
    response = await async_client.post(
        "/api/v1/auth/refresh",
        cookies={settings.refresh_cookie_name: "invalid-fake-token"},
    )
    assert response.status_code == 401
