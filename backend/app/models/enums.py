"""도메인 전역에서 사용하는 열거형을 정의한다."""

from __future__ import annotations

import enum


class UserRole(str, enum.Enum):
    """사용자 역할. DB CHECK 제약 ck_users_role과 동기화해야 한다."""

    USER = "user"
    VENDOR = "vendor"
    MANAGER = "manager"
    ADMIN = "admin"

    @classmethod
    def values(cls) -> list[str]:
        """모든 역할 값을 문자열 리스트로 반환한다."""
        return [member.value for member in cls]

    def has_admin_access(self) -> bool:
        """관리자 수준 접근 권한 여부를 반환한다."""
        return self in (UserRole.MANAGER, UserRole.ADMIN)

    def has_vendor_access(self) -> bool:
        """운영자 수준 접근 권한 여부를 반환한다."""
        return self in (UserRole.VENDOR, UserRole.MANAGER, UserRole.ADMIN)
