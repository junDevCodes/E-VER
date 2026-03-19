"""사용자 ORM 모델을 정의한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.enums import UserRole


class User(Base):
    """사용자 테이블이다.

    ERD v3.2 기준: role 4종(user, vendor, manager, admin),
    vendor 역할 시 brand_id 필수 교차 제약.
    password_hash는 Launch MVP에서 users 테이블에 유지한다.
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
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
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

    @property
    def nickname(self) -> str:
        """응답 스키마에서 사용할 닉네임을 반환한다."""
        return self.name

    @property
    def role_enum(self) -> UserRole:
        """역할을 UserRole enum으로 반환한다."""
        return UserRole(self.role)

    @property
    def is_vendor(self) -> bool:
        """vendor 역할 여부를 반환한다."""
        return self.role == UserRole.VENDOR.value

    @property
    def is_admin_or_manager(self) -> bool:
        """admin 또는 manager 역할 여부를 반환한다."""
        return self.role in (UserRole.ADMIN.value, UserRole.MANAGER.value)
