"""UserRole enum과 User 모델의 역할 관련 동작을 검증한다."""

import pytest

from app.models.enums import UserRole


class TestUserRole:
    """UserRole enum 기본 동작을 검증한다."""

    def test_4종_역할이_모두_존재해야_한다(self) -> None:
        """user, vendor, manager, admin 4개 역할이 정의되어야 한다."""
        assert set(UserRole.values()) == {"user", "vendor", "manager", "admin"}

    def test_값_접근으로_문자열을_얻을_수_있어야_한다(self) -> None:
        """UserRole.ADMIN.value == 'admin'이어야 한다."""
        assert UserRole.ADMIN.value == "admin"
        assert UserRole.USER.value == "user"
        assert UserRole.VENDOR.value == "vendor"
        assert UserRole.MANAGER.value == "manager"

    def test_문자열로_역변환이_가능해야_한다(self) -> None:
        """UserRole('vendor')가 UserRole.VENDOR와 같아야 한다."""
        assert UserRole("vendor") is UserRole.VENDOR

    def test_잘못된_역할은_ValueError를_발생시켜야_한다(self) -> None:
        """존재하지 않는 역할은 ValueError를 발생시켜야 한다."""
        with pytest.raises(ValueError):
            UserRole("superadmin")

    def test_admin은_관리자_접근_권한이_있어야_한다(self) -> None:
        """admin은 has_admin_access() == True여야 한다."""
        assert UserRole.ADMIN.has_admin_access() is True

    def test_manager는_관리자_접근_권한이_있어야_한다(self) -> None:
        """manager는 has_admin_access() == True여야 한다."""
        assert UserRole.MANAGER.has_admin_access() is True

    def test_user는_관리자_접근_권한이_없어야_한다(self) -> None:
        """user는 has_admin_access() == False여야 한다."""
        assert UserRole.USER.has_admin_access() is False

    def test_vendor는_관리자_접근_권한이_없어야_한다(self) -> None:
        """vendor는 has_admin_access() == False여야 한다."""
        assert UserRole.VENDOR.has_admin_access() is False

    def test_vendor는_운영자_접근_권한이_있어야_한다(self) -> None:
        """vendor는 has_vendor_access() == True여야 한다."""
        assert UserRole.VENDOR.has_vendor_access() is True

    def test_user는_운영자_접근_권한이_없어야_한다(self) -> None:
        """user는 has_vendor_access() == False여야 한다."""
        assert UserRole.USER.has_vendor_access() is False

    def test_admin은_운영자_접근_권한이_있어야_한다(self) -> None:
        """admin은 has_vendor_access() == True여야 한다."""
        assert UserRole.ADMIN.has_vendor_access() is True
