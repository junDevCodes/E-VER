"""인증 서비스 단위 테스트이다."""

from __future__ import annotations

from datetime import timedelta

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import (
    create_access_token,
    create_email_verification_token,
    verify_password,
    verify_token,
)
from app.models.enums import UserRole
from app.services import auth as auth_service


@pytest.mark.asyncio
async def test_회원가입_시_비밀번호가_해시되고_인증메일이_발송된다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """회원가입은 user_credentials를 만들고 미인증 상태로 저장해야 한다."""
    sent_messages: list[dict[str, str]] = []

    async def fake_send_email(**kwargs: str) -> None:
        sent_messages.append(kwargs)

    monkeypatch.setattr(auth_service.email_service, "send_email", fake_send_email)

    user = await auth_service.register_user(
        async_session,
        email="hash@example.com",
        password="Password123!",
        name="해시테스터",
    )

    assert user.credential is not None
    assert user.credential.password_hash != "Password123!"
    assert verify_password("Password123!", user.credential.password_hash)
    assert user.email_verified is False
    assert sent_messages
    assert sent_messages[0]["to_email"] == "hash@example.com"


def test_토큰_생성_및_검증() -> None:
    """생성한 JWT 토큰이 정상 검증되어야 한다."""
    token = create_access_token(
        data={"sub": "00000000-0000-0000-0000-000000000001", "role": "admin"},
        expires_delta=timedelta(minutes=10),
    )

    payload = verify_token(token)

    assert payload.sub == "00000000-0000-0000-0000-000000000001"
    assert payload.role == UserRole.ADMIN


def test_만료된_토큰_거부() -> None:
    """만료된 JWT 토큰은 거부되어야 한다."""
    token = create_access_token(
        data={"sub": "00000000-0000-0000-0000-000000000002", "role": "user"},
        expires_delta=timedelta(seconds=-1),
    )

    with pytest.raises(ValueError, match="로그인이 만료되었습니다."):
        verify_token(token)


@pytest.mark.asyncio
async def test_인증완료_이메일_중복가입은_거부된다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """이메일 인증이 완료된 계정과 동일한 이메일로는 가입할 수 없어야 한다."""
    async def fake_send_email(**_: str) -> None:
        return None

    monkeypatch.setattr(auth_service.email_service, "send_email", fake_send_email)

    # 인증 완료된 사용자 생성
    await auth_service.create_managed_user(
        async_session,
        email="verified@example.com",
        password="Password123!",
        name="인증완료사용자",
        role=UserRole.USER,
        brand_id=None,
        is_active=True,
        email_verified=True,
    )

    with pytest.raises(ConflictError, match="이미 사용 중인 이메일입니다."):
        await auth_service.register_user(
            async_session,
            email="verified@example.com",
            password="Password123!",
            name="재가입시도",
        )


@pytest.mark.asyncio
async def test_미인증_이메일_재가입시_정보가_갱신되고_인증메일이_재전송된다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """미인증 사용자가 동일 이메일로 재가입하면 비밀번호·이름이 갱신되어야 한다."""
    sent_messages: list[dict[str, str]] = []

    async def fake_send_email(**kwargs: str) -> None:
        sent_messages.append(kwargs)

    monkeypatch.setattr(auth_service.email_service, "send_email", fake_send_email)

    first = await auth_service.register_user(
        async_session,
        email="pending@re-register.com",
        password="OldPassword123!",
        name="첫번째이름",
    )
    assert first.email_verified is False
    assert len(sent_messages) == 1

    second = await auth_service.register_user(
        async_session,
        email="pending@re-register.com",
        password="NewPassword456!",
        name="새이름",
    )

    assert second.id == first.id  # 동일 사용자 레코드 재사용
    assert second.name == "새이름"
    assert second.credential is not None
    assert verify_password("NewPassword456!", second.credential.password_hash)
    assert not verify_password("OldPassword123!", second.credential.password_hash)
    assert second.email_verified is False
    assert len(sent_messages) == 2  # 인증 메일 재전송 확인


@pytest.mark.asyncio
async def test_이메일_미인증_사용자는_로그인할_수_없다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """회원가입 직후에는 이메일 인증 전까지 로그인이 거부되어야 한다."""
    async def fake_send_email(**_: str) -> None:
        return None

    monkeypatch.setattr(auth_service.email_service, "send_email", fake_send_email)

    await auth_service.register_user(
        async_session,
        email="pending@example.com",
        password="Password123!",
        name="미인증사용자",
    )

    with pytest.raises(ForbiddenError, match="이메일 인증이 완료되지 않았습니다."):
        await auth_service.authenticate_user(
            async_session,
            email="pending@example.com",
            password="Password123!",
        )


@pytest.mark.asyncio
async def test_이메일_인증_완료_후_로그인하면_last_login_at이_갱신된다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """이메일 인증 이후 로그인은 성공하고 마지막 로그인 시각을 갱신해야 한다."""
    async def fake_send_email(**_: str) -> None:
        return None

    monkeypatch.setattr(auth_service.email_service, "send_email", fake_send_email)

    user = await auth_service.register_user(
        async_session,
        email="login@example.com",
        password="Password123!",
        name="로그인테스터",
    )
    token = create_email_verification_token(
        user_id=str(user.id),
        email=user.email,
        expires_delta=timedelta(minutes=30),
    )
    await auth_service.verify_user_email(async_session, token=token)

    authenticated_user = await auth_service.authenticate_user(
        async_session,
        email="login@example.com",
        password="Password123!",
    )

    assert authenticated_user.id == user.id
    assert authenticated_user.last_login_at is not None
    assert authenticated_user.email_verified is True


@pytest.mark.asyncio
async def test_인증_실패_시_Unauthorized를_반환한다(
    async_session: AsyncSession,
) -> None:
    """없는 사용자, 비활성 사용자, 비밀번호 불일치는 Unauthorized여야 한다."""
    user = await auth_service.create_managed_user(
        async_session,
        email="inactive@example.com",
        password="Password123!",
        name="비활성테스터",
        role=UserRole.USER,
        brand_id=None,
        is_active=False,
        email_verified=True,
    )

    with pytest.raises(UnauthorizedError):
        await auth_service.authenticate_user(
            async_session,
            email="missing@example.com",
            password="Password123!",
        )

    with pytest.raises(UnauthorizedError):
        await auth_service.authenticate_user(
            async_session,
            email="inactive@example.com",
            password="Password123!",
        )

    user.is_active = True
    await async_session.flush()

    with pytest.raises(UnauthorizedError):
        await auth_service.authenticate_user(
            async_session,
            email="inactive@example.com",
            password="WrongPassword123!",
        )


@pytest.mark.asyncio
async def test_기존_관리자_계정_시드_업데이트(
    async_session: AsyncSession,
) -> None:
    """기존 계정이 있으면 관리자 권한과 비밀번호를 최신 상태로 맞춰야 한다."""
    user = await auth_service.create_managed_user(
        async_session,
        email="admin-seed@example.com",
        password="Password123!",
        name="기존사용자",
        role=UserRole.USER,
        brand_id=None,
        is_active=True,
        email_verified=False,
    )

    seeded_user = await auth_service.seed_admin_user(
        async_session,
        email="admin-seed@example.com",
        password="NewPassword123!",
        name="관리자시드",
    )

    assert seeded_user.id == user.id
    assert seeded_user.role == "admin"
    assert seeded_user.name == "관리자시드"
    assert seeded_user.email_verified is True
    assert seeded_user.credential is not None
    assert verify_password("NewPassword123!", seeded_user.credential.password_hash)
