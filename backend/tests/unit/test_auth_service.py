"""인증 서비스 단위 테스트이다."""

from __future__ import annotations

from datetime import timedelta

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, verify_password, verify_token
from app.services import auth as auth_service


@pytest.mark.asyncio
async def test_비밀번호_해싱_검증(async_session: AsyncSession) -> None:
    """회원가입 시 비밀번호가 해시되어 저장되어야 한다."""
    user = await auth_service.register_user(
        async_session,
        email='hash@example.com',
        password='password1234',
        nickname='해시테스터',
    )

    assert user.password_hash != 'password1234'
    assert verify_password('password1234', user.password_hash)


def test_토큰_생성_및_검증() -> None:
    """생성한 JWT 토큰이 정상 검증되어야 한다."""
    token = create_access_token(
        data={'sub': '00000000-0000-0000-0000-000000000001', 'role': 'admin'},
        expires_delta=timedelta(minutes=10),
    )

    payload = verify_token(token)

    assert payload.sub == '00000000-0000-0000-0000-000000000001'
    assert payload.role == 'admin'


def test_만료된_토큰_거부() -> None:
    """만료된 JWT 토큰은 거부되어야 한다."""
    token = create_access_token(
        data={'sub': '00000000-0000-0000-0000-000000000002', 'role': 'user'},
        expires_delta=timedelta(seconds=-1),
    )

    with pytest.raises(ValueError, match='로그인이 만료되었습니다.'):
        verify_token(token)


@pytest.mark.asyncio
async def test_중복_이메일_가입_거부(async_session: AsyncSession) -> None:
    """이미 존재하는 이메일로는 회원가입할 수 없어야 한다."""
    await auth_service.register_user(
        async_session,
        email='duplicate@example.com',
        password='password1234',
        nickname='첫사용자',
    )

    with pytest.raises(ValueError, match='이미 사용 중인 이메일입니다.'):
        await auth_service.register_user(
            async_session,
            email='duplicate@example.com',
            password='password1234',
            nickname='두번째사용자',
        )



@pytest.mark.asyncio
async def test_로그인_성공_시_last_login_at_갱신(async_session: AsyncSession) -> None:
    """로그인 성공 시 마지막 로그인 시각이 갱신되어야 한다."""
    user = await auth_service.register_user(
        async_session,
        email='login@example.com',
        password='password1234',
        nickname='로그인테스터',
    )

    authenticated_user = await auth_service.authenticate_user(
        async_session,
        'login@example.com',
        'password1234',
    )

    assert authenticated_user is not None
    assert authenticated_user.id == user.id
    assert authenticated_user.last_login_at is not None


@pytest.mark.asyncio
async def test_인증_실패_분기는_None을_반환(async_session: AsyncSession) -> None:
    """없는 사용자, 비활성 사용자, 비밀번호 불일치는 None을 반환해야 한다."""
    user = await auth_service.register_user(
        async_session,
        email='inactive@example.com',
        password='password1234',
        nickname='비활성테스터',
    )
    user.is_active = False
    await async_session.flush()

    assert await auth_service.authenticate_user(async_session, 'missing@example.com', 'password1234') is None
    assert await auth_service.authenticate_user(async_session, 'inactive@example.com', 'password1234') is None

    user.is_active = True
    await async_session.flush()
    assert await auth_service.authenticate_user(async_session, 'inactive@example.com', 'wrong-password') is None


@pytest.mark.asyncio
async def test_기존_관리자_계정_시드_업데이트(async_session: AsyncSession) -> None:
    """기존 계정이 있으면 관리자 권한과 비밀번호를 최신 상태로 맞춰야 한다."""
    user = await auth_service.register_user(
        async_session,
        email='admin-seed@example.com',
        password='password1234',
        nickname='기존사용자',
    )

    seeded_user = await auth_service.seed_admin_user(
        async_session,
        email='admin-seed@example.com',
        password='new-password1234',
        nickname='관리자시드',
    )

    assert seeded_user.id == user.id
    assert seeded_user.role == 'admin'
    assert seeded_user.name == '관리자시드'
    assert verify_password('new-password1234', seeded_user.password_hash)



def test_인증_스키마_보완이_필요_없으면_아무_작업도_하지_않는다(monkeypatch: pytest.MonkeyPatch) -> None:
    """users 테이블이 없으면 스키마 보완 SQL을 실행하지 않아야 한다."""

    class _가짜_인스펙터:
        @staticmethod
        def get_table_names() -> list[str]:
            return []

    executed: list[str] = []

    class _가짜_연결:
        def execute(self, statement) -> None:
            executed.append(str(statement))

    monkeypatch.setattr(auth_service, 'inspect', lambda connection: _가짜_인스펙터())

    auth_service.ensure_auth_schema(_가짜_연결())

    assert executed == []



def test_비밀번호_해시_컬럼이_없으면_스키마를_보완한다(monkeypatch: pytest.MonkeyPatch) -> None:
    """password_hash 컬럼이 없으면 ALTER와 UPDATE를 실행해야 한다."""

    class _가짜_인스펙터:
        @staticmethod
        def get_table_names() -> list[str]:
            return ['users']

        @staticmethod
        def get_columns(table_name: str) -> list[dict[str, str]]:
            return [{'name': 'email'}]

    executed: list[str] = []

    class _가짜_연결:
        def execute(self, statement) -> None:
            executed.append(str(statement))

    monkeypatch.setattr(auth_service, 'inspect', lambda connection: _가짜_인스펙터())

    auth_service.ensure_auth_schema(_가짜_연결())

    assert any('ALTER TABLE users ADD COLUMN password_hash' in statement for statement in executed)
    assert any('UPDATE users SET password_hash' in statement for statement in executed)
