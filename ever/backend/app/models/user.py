"""사용자 ORM 모델을 정의한다."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, func, inspect
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.orm.attributes import NO_VALUE

from app.database import Base
from app.models.enums import UserRole

logger = logging.getLogger(__name__)


class User(Base):
    """사용자 테이블이다.

    ERD v3.2 기준: role 4종(user, vendor, manager, admin),
    vendor 역할 시 brand_id 필수 교차 제약.
    인증 수단은 user_credentials / user_oauth_accounts로 분리한다.
    """

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('user', 'vendor', 'manager', 'admin')",
            name="ck_users_role",
        ),
        CheckConstraint(
            "(role <> 'vendor' AND brand_id IS NULL) "
            "OR (role = 'vendor' AND brand_id IS NOT NULL)",
            name="ck_users_vendor_brand",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    role: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=UserRole.USER.value,
    )
    brand_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("brands.id", ondelete="SET NULL"),
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # 관계
    brand: Mapped["Brand | None"] = relationship(back_populates="users")  # noqa: F821
    credential: Mapped["UserCredential | None"] = relationship(  # noqa: F821
        back_populates="user",
        cascade="all, delete-orphan",
        uselist=False,
    )
    oauth_accounts: Mapped[list["UserOAuthAccount"]] = relationship(  # noqa: F821
        back_populates="user",
        cascade="all, delete-orphan",
    )
    fitting_sessions: Mapped[list["FittingSession"]] = relationship(  # noqa: F821
        back_populates="user",
    )
    refresh_tokens: Mapped[list["RefreshToken"]] = relationship(  # noqa: F821
        back_populates="user",
        cascade="all, delete-orphan",
    )
    favorite_garments: Mapped[list["Garment"]] = relationship(  # noqa: F821
        secondary="favorites",
        back_populates="favorited_by_users",
    )
    body_profiles: Mapped[list["UserBodyProfile"]] = relationship(  # noqa: F821
        back_populates="user",
        cascade="all, delete-orphan",
    )
    generated_avatar: Mapped["GeneratedAvatar | None"] = relationship(  # noqa: F821
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )

    @property
    def nickname(self) -> str:
        """응답 스키마에서 사용할 닉네임을 반환한다."""
        return self.name

    @property
    def role_enum(self) -> UserRole:
        """역할을 UserRole enum으로 반환한다."""
        return UserRole(self.role)

    @property
    def email_verified(self) -> bool:
        """이메일 인증 완료 여부를 반환한다.

        credential 또는 oauth_accounts 관계가 eager-load 되지 않은 상태에서
        호출하면 실제로는 인증된 사용자도 False로 판정될 수 있다.
        이를 방지하기 위해 관계 미로드 시 경고 로그를 남긴다.
        """
        state = inspect(self)

        credential_loaded = state.attrs.credential.loaded_value
        oauth_loaded = state.attrs.oauth_accounts.loaded_value
        both_unloaded = credential_loaded is NO_VALUE and oauth_loaded is NO_VALUE

        if both_unloaded:
            logger.warning(
                "User(id=%s).email_verified: credential/oauth_accounts 관계가 "
                "로드되지 않아 결과가 부정확할 수 있습니다. "
                "selectinload(User.credential, User.oauth_accounts)를 확인하세요.",
                self.id,
            )
            return False

        if credential_loaded is not NO_VALUE and credential_loaded is not None:
            if credential_loaded.email_verified:
                return True

        if oauth_loaded is not NO_VALUE and oauth_loaded:
            return any(account.provider == "google" for account in oauth_loaded)

        return False

    @property
    def is_vendor(self) -> bool:
        """vendor 역할 여부를 반환한다."""
        return self.role == UserRole.VENDOR.value

    @property
    def is_admin_or_manager(self) -> bool:
        """admin 또는 manager 역할 여부를 반환한다."""
        return self.role in (UserRole.ADMIN.value, UserRole.MANAGER.value)


Index("uq_users_email_ci", func.lower(User.email), unique=True)
