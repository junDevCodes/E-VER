"""사용자 인증 관련 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    InternalError,
    UnauthorizedError,
    ValidationError,
)
from app.core.security import (
    create_email_verification_token,
    create_oauth_state_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_email_verification_token,
    verify_oauth_state_token,
    verify_password,
)
from app.models.enums import UserRole
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.models.user_credential import UserCredential
from app.models.user_oauth_account import UserOAuthAccount
from app.services import email as email_service

DEFAULT_ADMIN_EMAIL = "admin@ever.com"
DEFAULT_ADMIN_PASSWORD = "admin1234!"
DEFAULT_ADMIN_NAME = "관리자"
GOOGLE_STATE_EXPIRE_MINUTES = 10

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class GoogleUserProfile:
    """Google userinfo 응답 요약이다."""

    provider_user_id: str
    email: str
    email_verified: bool
    display_name: str | None
    avatar_url: str | None


def _now() -> datetime:
    """현재 UTC 시각을 반환한다."""
    return datetime.now(timezone.utc)


def _normalize_email(email: str) -> str:
    """이메일을 비교 가능한 형식으로 정규화한다."""
    return email.strip().lower()


def _default_name_from_email(email: str) -> str:
    """이메일에서 기본 표시 이름을 생성한다."""
    local_part = email.split("@", maxsplit=1)[0]
    return local_part or "사용자"


def _append_query_param(url: str, key: str, value: str) -> str:
    """URL 끝에 단일 쿼리 파라미터를 덧붙인다."""
    separator = "&" if "?" in url else "?"
    return f"{url}{separator}{urlencode({key: value})}"


async def _hydrate_user_auth_relations(db: AsyncSession, user: User) -> User:
    """응답 직렬화에 필요한 인증 관계를 로드한다."""
    loaded_user = await get_user_by_id(db, user.id, with_auth=True)
    return loaded_user or user


async def get_user_by_email(
    db: AsyncSession,
    email: str,
    *,
    with_auth: bool = False,
) -> User | None:
    """이메일로 사용자를 조회한다."""
    stmt = select(User).where(User.email == _normalize_email(email)).limit(1)
    if with_auth:
        stmt = stmt.options(
            selectinload(User.credential),
            selectinload(User.oauth_accounts),
        )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_user_by_id(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    with_auth: bool = False,
) -> User | None:
    """ID로 사용자를 조회한다."""
    stmt = select(User).where(User.id == user_id).limit(1)
    if with_auth:
        stmt = stmt.options(
            selectinload(User.credential),
            selectinload(User.oauth_accounts),
        )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_user_credential(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> UserCredential | None:
    """사용자의 이메일 자격 증명을 조회한다."""
    result = await db.execute(
        select(UserCredential)
        .where(UserCredential.user_id == user_id)
        .limit(1)
    )
    return result.scalar_one_or_none()


async def _create_or_update_user_credential(
    db: AsyncSession,
    *,
    user: User,
    password: str,
    email_verified: bool,
) -> UserCredential:
    """사용자의 이메일 자격 증명을 생성하거나 갱신한다.

    비밀번호 해싱(bcrypt)은 의도적으로 느리므로, 비밀번호가
    실제로 변경될 때만 재해싱한다.
    """
    credential = await get_user_credential(db, user_id=user.id)
    verified_at = _now() if email_verified else None

    if credential is None:
        credential = UserCredential(
            user_id=user.id,
            password_hash=hash_password(password),
            email_verified=email_verified,
            email_verified_at=verified_at,
        )
        db.add(credential)
        await db.flush()
        return credential

    # 비밀번호가 실제로 변경된 경우에만 bcrypt 재해싱 수행
    if not verify_password(password, credential.password_hash):
        credential.password_hash = hash_password(password)
    credential.email_verified = email_verified
    credential.email_verified_at = verified_at
    credential.updated_at = _now()
    await db.flush()
    return credential


async def _send_verification_email(user: User) -> None:
    """이메일 인증 메일을 발송한다."""
    token = create_email_verification_token(
        user_id=str(user.id),
        email=user.email,
        expires_delta=timedelta(minutes=settings.email_verification_expire_minutes),
    )
    verification_link = _append_query_param(settings.email_verification_url, "token", token)
    expire_min = settings.email_verification_expire_minutes
    subject = "[E-VER] 이메일 인증 — 가상 피팅의 시작"
    text_body = (
        f"{user.name}님, E-VER에 오신 것을 환영합니다.\n\n"
        "아래 링크를 클릭하면 이메일 인증이 완료됩니다.\n\n"
        f"{verification_link}\n\n"
        f"이 링크는 {expire_min}분 동안 유효합니다.\n"
        "본인이 요청하지 않았다면 이 메일을 무시해 주세요.\n\n"
        "— E-VER 팀"
    )
    html_body = (
        '<!DOCTYPE html>'
        '<html><head><meta charset="utf-8"></head>'
        '<body style="margin:0;padding:0;background:#F0EBD8;font-family:\'Pretendard\',sans-serif;">'
        '<table width="100%" cellpadding="0" cellspacing="0" style="background:#F0EBD8;padding:40px 20px;">'
        '<tr><td align="center">'
        '<table width="480" cellpadding="0" cellspacing="0" style="background:#FCFBF8;border-radius:16px;'
        'border:1px solid rgba(202,213,147,0.4);box-shadow:0 4px 24px rgba(13,19,33,0.08);">'
        # 헤더
        '<tr><td style="padding:32px 32px 0;text-align:center;">'
        '<span style="font-size:11px;font-weight:700;letter-spacing:3px;color:#87A330;">E-VER</span>'
        '</td></tr>'
        # 본문
        '<tr><td style="padding:24px 32px;">'
        f'<h1 style="margin:0 0 8px;font-size:22px;font-weight:900;color:#0D1321;">'
        f'{user.name}님, 환영합니다</h1>'
        '<p style="margin:0 0 24px;font-size:14px;line-height:1.7;color:#0D1321;opacity:0.65;">'
        '아래 버튼을 클릭하면 이메일 인증이 완료되고,<br>'
        'E-VER 팀 포털에서 가상 피팅 SDK를 시작할 수 있습니다.</p>'
        # CTA 버튼
        '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0 24px;">'
        f'<a href="{verification_link}" style="display:inline-block;padding:14px 32px;'
        'background:#A1C349;color:#0D1321;font-size:15px;font-weight:700;text-decoration:none;'
        'border-radius:12px;">이메일 인증 완료하기</a>'
        '</td></tr></table>'
        # 안내
        '<p style="margin:0 0 4px;font-size:12px;line-height:1.6;color:#0D1321;opacity:0.4;">'
        f'이 링크는 {expire_min}분 동안 유효합니다.</p>'
        '<p style="margin:0;font-size:12px;line-height:1.6;color:#0D1321;opacity:0.4;">'
        '본인이 요청하지 않았다면 이 메일을 무시해 주세요.</p>'
        '</td></tr>'
        # 푸터
        '<tr><td style="padding:20px 32px;border-top:1px solid rgba(202,213,147,0.3);text-align:center;">'
        '<span style="font-size:11px;color:#0D1321;opacity:0.3;">'
        'E-VER — 가상 피팅 SDK 플랫폼</span>'
        '</td></tr>'
        '</table>'
        '</td></tr></table>'
        '</body></html>'
    )
    await email_service.send_email(
        to_email=user.email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )


async def register_user(
    db: AsyncSession,
    *,
    email: str,
    password: str,
    name: str,
) -> User:
    """일반 사용자 이메일 회원가입을 처리한다.

    이미 동일 이메일로 등록된 계정이 있을 때:
    - 이메일 인증 완료 계정 또는 OAuth 전용 계정 → ConflictError
    - 이메일 미인증 계정 → 비밀번호·이름을 갱신하고 인증 메일을 재전송한다.
      미인증 상태에서는 이메일 소유권이 증명되지 않았으므로
      재가입을 허용해도 보안상 안전하다.
    """
    normalized_email = _normalize_email(email)
    existing_user = await get_user_by_email(db, normalized_email, with_auth=True)

    if existing_user is not None:
        if existing_user.credential is None or existing_user.credential.email_verified:
            raise ConflictError("이미 사용 중인 이메일입니다.")

        # 미인증 이메일 계정 — 비밀번호·이름 갱신 후 인증 메일 재전송
        # TODO: 재가입 시 rate limiting 검토 (abuse 방지, Pre-Account Takeover 대응)
        existing_user.name = name.strip()
        existing_user.updated_at = _now()
        await _create_or_update_user_credential(
            db,
            user=existing_user,
            password=password,
            email_verified=False,
        )
        user = await _hydrate_user_auth_relations(db, existing_user)
        await _send_verification_email(user)
        return user

    user = User(
        email=normalized_email,
        name=name.strip(),
        role=UserRole.USER.value,
        is_active=True,
    )
    db.add(user)
    await db.flush()

    await _create_or_update_user_credential(
        db,
        user=user,
        password=password,
        email_verified=False,
    )
    user = await _hydrate_user_auth_relations(db, user)
    await _send_verification_email(user)
    return user


async def authenticate_user(
    db: AsyncSession,
    *,
    email: str,
    password: str,
) -> User:
    """이메일과 비밀번호를 검증하고 로그인 가능한 사용자를 반환한다."""
    user = await get_user_by_email(db, email, with_auth=True)
    if user is None or user.credential is None or not user.is_active:
        raise UnauthorizedError("이메일 또는 비밀번호가 올바르지 않습니다.")

    if not verify_password(password, user.credential.password_hash):
        raise UnauthorizedError("이메일 또는 비밀번호가 올바르지 않습니다.")

    if not user.credential.email_verified:
        raise ForbiddenError("이메일 인증이 완료되지 않았습니다.")

    user.last_login_at = _now()
    await db.flush()
    return await _hydrate_user_auth_relations(db, user)


async def resend_verification_email(
    db: AsyncSession,
    *,
    email: str,
) -> None:
    """미인증 이메일 사용자에게 인증 메일을 재전송한다."""
    user = await get_user_by_email(db, email, with_auth=True)
    if user is None or user.credential is None or user.credential.email_verified:
        return
    await _send_verification_email(user)


async def verify_user_email(
    db: AsyncSession,
    *,
    token: str,
) -> User:
    """이메일 인증 토큰을 검증하고 사용자를 활성화한다."""
    try:
        payload = verify_email_verification_token(token)
    except ValueError as error:
        raise ValidationError("유효하지 않거나 만료된 이메일 인증 링크입니다.") from error

    try:
        user_id = uuid.UUID(payload.sub)
    except ValueError as error:
        raise ValidationError("유효하지 않은 이메일 인증 링크입니다.") from error

    user = await get_user_by_id(db, user_id, with_auth=True)
    if user is None or user.credential is None:
        raise ValidationError("유효하지 않은 이메일 인증 링크입니다.")
    if user.email != _normalize_email(payload.email):
        raise ValidationError("유효하지 않은 이메일 인증 링크입니다.")

    user.credential.email_verified = True
    user.credential.email_verified_at = _now()
    user.credential.updated_at = _now()
    await db.flush()
    return await _hydrate_user_auth_relations(db, user)


async def create_refresh_token(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> tuple[str, RefreshToken]:
    """새 리프레시 토큰을 생성하고 DB에 저장한다."""
    raw_token = generate_refresh_token()
    token_hash = hash_refresh_token(raw_token)
    expires_at = _now() + timedelta(days=settings.refresh_token_expire_days)

    refresh_token = RefreshToken(
        user_id=user_id,
        token_hash=token_hash,
        expires_at=expires_at,
    )
    db.add(refresh_token)
    await db.flush()
    return raw_token, refresh_token


async def verify_refresh_token(
    db: AsyncSession,
    *,
    raw_token: str,
) -> RefreshToken:
    """평문 리프레시 토큰을 검증하고 유효한 DB 레코드를 반환한다."""
    token_hash = hash_refresh_token(raw_token)
    stmt = (
        select(RefreshToken)
        .where(
            RefreshToken.token_hash == token_hash,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > _now(),
        )
        .limit(1)
    )
    result = await db.execute(stmt)
    token = result.scalar_one_or_none()
    if token is None:
        raise UnauthorizedError("유효하지 않거나 만료된 리프레시 토큰입니다.")
    return token


async def rotate_refresh_token(
    db: AsyncSession,
    *,
    old_token: RefreshToken,
) -> tuple[str, RefreshToken]:
    """기존 리프레시 토큰을 폐기하고 새 토큰을 발급한다."""
    new_raw, new_record = await create_refresh_token(db, user_id=old_token.user_id)
    old_token.revoked_at = _now()
    old_token.replaced_by = new_record.id
    await db.flush()
    return new_raw, new_record


async def revoke_refresh_token(
    db: AsyncSession,
    *,
    raw_token: str,
) -> None:
    """지정한 리프레시 토큰을 폐기한다."""
    token_hash = hash_refresh_token(raw_token)
    stmt = (
        update(RefreshToken)
        .where(
            RefreshToken.token_hash == token_hash,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=_now())
    )
    await db.execute(stmt)
    await db.flush()


async def revoke_all_refresh_tokens(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> int:
    """사용자의 모든 활성 리프레시 토큰을 일괄 폐기한다."""
    stmt = (
        update(RefreshToken)
        .where(
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=_now())
    )
    result = await db.execute(stmt)
    await db.flush()
    return result.rowcount


async def seed_admin_user(
    db: AsyncSession,
    *,
    email: str = DEFAULT_ADMIN_EMAIL,
    password: str = DEFAULT_ADMIN_PASSWORD,
    name: str = DEFAULT_ADMIN_NAME,
) -> User:
    """개발용 관리자 계정을 생성하거나 최신 상태로 맞춘다.

    기존 계정이 있으면 역할/이름/활성 상태를 갱신하되,
    기본 비밀번호(DEFAULT_ADMIN_PASSWORD)로 기존 비밀번호를 리셋하지 않는다.
    명시적으로 다른 비밀번호를 전달하면 갱신한다.
    """
    normalized_email = _normalize_email(email)
    existing_user = await get_user_by_email(db, normalized_email, with_auth=True)

    if existing_user is None:
        user = User(
            email=normalized_email,
            name=name,
            role=UserRole.ADMIN.value,
            is_active=True,
        )
        db.add(user)
        await db.flush()
        await _create_or_update_user_credential(
            db, user=user, password=password, email_verified=True,
        )
    else:
        user = existing_user
        user.name = name
        user.role = UserRole.ADMIN.value
        user.is_active = True

        existing_cred = await get_user_credential(db, user_id=user.id)
        if existing_cred is None:
            # credential이 없으면 생성
            await _create_or_update_user_credential(
                db, user=user, password=password, email_verified=True,
            )
        elif password != DEFAULT_ADMIN_PASSWORD:
            # 명시적 비밀번호가 기본값이 아니면 갱신
            await _create_or_update_user_credential(
                db, user=user, password=password, email_verified=True,
            )
        else:
            # 기본 비밀번호로 기존 계정 리셋 방지
            existing_cred.email_verified = True
            existing_cred.email_verified_at = _now()
    await db.flush()
    return await _hydrate_user_auth_relations(db, user)


async def create_managed_user(
    db: AsyncSession,
    *,
    email: str,
    password: str,
    name: str,
    role: UserRole,
    brand_id: uuid.UUID | None,
    is_active: bool,
    email_verified: bool = True,
) -> User:
    """관리자 생성 사용자와 시드 사용자 생성을 공통 처리한다."""
    normalized_email = _normalize_email(email)
    existing_user = await get_user_by_email(db, normalized_email, with_auth=True)
    if existing_user is not None:
        raise ConflictError("이미 사용 중인 이메일입니다.")

    user = User(
        email=normalized_email,
        name=name.strip(),
        role=role.value,
        brand_id=brand_id,
        is_active=is_active,
    )
    db.add(user)
    await db.flush()
    await _create_or_update_user_credential(
        db,
        user=user,
        password=password,
        email_verified=email_verified,
    )
    await db.flush()
    return await _hydrate_user_auth_relations(db, user)


def create_google_authorization(
    *,
    redirect_uri: str,
) -> tuple[str, str, int]:
    """Google OAuth 인가 URL과 state 토큰을 생성한다."""
    if not settings.google_oauth_enabled:
        raise InternalError("Google OAuth 설정이 누락되었습니다.")

    state = create_oauth_state_token(
        redirect_uri=redirect_uri,
        expires_delta=timedelta(minutes=GOOGLE_STATE_EXPIRE_MINUTES),
    )
    query = urlencode(
        {
            "client_id": settings.google_oauth_client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": settings.google_oauth_scope,
            "access_type": "offline",
            "include_granted_scopes": "true",
            "state": state,
        }
    )
    authorization_url = f"{settings.google_oauth_authorize_url}?{query}"
    return authorization_url, state, GOOGLE_STATE_EXPIRE_MINUTES * 60


async def _exchange_google_authorization_code(
    *,
    code: str,
    redirect_uri: str,
) -> dict[str, object]:
    """Google token endpoint에 코드를 교환한다."""
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(
            settings.google_oauth_token_url,
            data={
                "code": code,
                "client_id": settings.google_oauth_client_id,
                "client_secret": settings.google_oauth_client_secret,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
        )

    if response.status_code >= 400:
        logger.warning("Google token exchange failed: status=%s body=%s", response.status_code, response.text)
        raise UnauthorizedError("Google 로그인 코드 교환에 실패했습니다.")

    return response.json()


async def _fetch_google_user_profile(
    *,
    access_token: str,
) -> GoogleUserProfile:
    """Google userinfo endpoint에서 사용자 정보를 조회한다."""
    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.get(
            settings.google_oauth_userinfo_url,
            headers={"Authorization": f"Bearer {access_token}"},
        )

    if response.status_code >= 400:
        logger.warning("Google userinfo fetch failed: status=%s body=%s", response.status_code, response.text)
        raise UnauthorizedError("Google 사용자 정보를 확인할 수 없습니다.")

    payload = response.json()
    return GoogleUserProfile(
        provider_user_id=str(payload.get("sub", "")),
        email=_normalize_email(str(payload.get("email", ""))),
        email_verified=bool(payload.get("email_verified")),
        display_name=payload.get("name"),
        avatar_url=payload.get("picture"),
    )


async def authenticate_google_user(
    db: AsyncSession,
    *,
    code: str,
    state: str,
    redirect_uri: str,
) -> User:
    """Google OAuth 코드 교환 후 사용자를 생성 또는 로그인한다."""
    if not settings.google_oauth_enabled:
        raise InternalError("Google OAuth 설정이 누락되었습니다.")

    try:
        state_payload = verify_oauth_state_token(state)
    except ValueError as error:
        raise ValidationError("유효하지 않거나 만료된 OAuth state입니다.") from error

    if state_payload.redirect_uri != redirect_uri:
        raise ValidationError("redirect_uri가 OAuth state와 일치하지 않습니다.")

    token_payload = await _exchange_google_authorization_code(
        code=code,
        redirect_uri=redirect_uri,
    )
    access_token = str(token_payload.get("access_token", ""))
    if not access_token:
        raise UnauthorizedError("Google 로그인 토큰을 발급받지 못했습니다.")

    google_user = await _fetch_google_user_profile(access_token=access_token)
    if not google_user.provider_user_id or not google_user.email:
        raise UnauthorizedError("Google 계정 정보가 올바르지 않습니다.")
    if not google_user.email_verified:
        raise ForbiddenError("Google 계정의 이메일 인증이 필요합니다.")

    stmt = (
        select(UserOAuthAccount)
        .where(
            UserOAuthAccount.provider == "google",
            UserOAuthAccount.provider_user_id == google_user.provider_user_id,
        )
        .options(
            selectinload(UserOAuthAccount.user).selectinload(User.credential),
            selectinload(UserOAuthAccount.user).selectinload(User.oauth_accounts),
        )
        .limit(1)
    )
    result = await db.execute(stmt)
    oauth_account = result.scalar_one_or_none()

    if oauth_account is not None:
        # 기존 Google 연동 계정 — 프로필만 갱신 후 로그인
        user = oauth_account.user
        if user is None or not user.is_active:
            raise ForbiddenError("비활성화된 계정입니다.")
        oauth_account.provider_email = google_user.email
        oauth_account.provider_display_name = google_user.display_name
        oauth_account.provider_avatar_url = google_user.avatar_url
        oauth_account.updated_at = _now()
    else:
        # 동일 이메일의 기존 계정이 있으면 자동 연동하지 않는다.
        # 계정 소유자 확인 없이 연동하면 제3자가 Google 계정만으로
        # 기존 사용자의 계정에 접근할 수 있는 탈취 벡터가 된다.
        existing_user = await get_user_by_email(db, google_user.email)
        if existing_user is not None:
            raise ConflictError(
                "이미 등록된 이메일입니다. "
                "기존 계정으로 로그인한 뒤 Google 계정을 연결해 주세요."
            )

        user = User(
            email=google_user.email,
            name=google_user.display_name or _default_name_from_email(google_user.email),
            role=UserRole.USER.value,
            is_active=True,
        )
        db.add(user)
        await db.flush()

        oauth_account = UserOAuthAccount(
            user_id=user.id,
            provider="google",
            provider_user_id=google_user.provider_user_id,
            provider_email=google_user.email,
            provider_display_name=google_user.display_name,
            provider_avatar_url=google_user.avatar_url,
        )
        db.add(oauth_account)

    user.last_login_at = _now()
    await db.flush()
    return await _hydrate_user_auth_relations(db, user)
