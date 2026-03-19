"""vendor 브랜드 범위 검증 로직을 검증한다."""

import uuid
from unittest.mock import MagicMock

import pytest

from app.core.deps import verify_brand_access
from app.core.exceptions import ForbiddenError
from app.models.enums import UserRole


def _make_user(role: str, brand_id: uuid.UUID | None = None) -> MagicMock:
    """테스트용 User mock을 생성한다."""
    user = MagicMock()
    user.role = role
    user.brand_id = brand_id
    user.role_enum = UserRole(role)
    user.is_admin_or_manager = role in (UserRole.ADMIN.value, UserRole.MANAGER.value)
    return user


class TestVerifyBrandAccess:
    """verify_brand_access 함수의 권한 분기를 검증한다."""

    def test_admin은_모든_브랜드에_접근_가능해야_한다(self) -> None:
        """admin 역할은 어떤 brand_id든 통과해야 한다."""
        user = _make_user(UserRole.ADMIN.value)
        target_brand = uuid.uuid4()
        # 예외 없이 통과
        verify_brand_access(user, target_brand)

    def test_manager는_모든_브랜드에_접근_가능해야_한다(self) -> None:
        """manager 역할은 어떤 brand_id든 통과해야 한다."""
        user = _make_user(UserRole.MANAGER.value)
        target_brand = uuid.uuid4()
        verify_brand_access(user, target_brand)

    def test_vendor는_자기_브랜드에_접근_가능해야_한다(self) -> None:
        """vendor 역할은 자기 brand_id와 일치하면 통과해야 한다."""
        brand_id = uuid.uuid4()
        user = _make_user(UserRole.VENDOR.value, brand_id=brand_id)
        verify_brand_access(user, brand_id)

    def test_vendor는_다른_브랜드에_접근_불가해야_한다(self) -> None:
        """vendor 역할은 다른 brand_id일 때 ForbiddenError를 발생시켜야 한다."""
        user = _make_user(UserRole.VENDOR.value, brand_id=uuid.uuid4())
        other_brand = uuid.uuid4()
        with pytest.raises(ForbiddenError, match="브랜드"):
            verify_brand_access(user, other_brand)

    def test_일반_사용자는_브랜드_접근_불가해야_한다(self) -> None:
        """user 역할은 어떤 brand_id든 ForbiddenError를 발생시켜야 한다."""
        user = _make_user(UserRole.USER.value)
        target_brand = uuid.uuid4()
        with pytest.raises(ForbiddenError, match="운영자"):
            verify_brand_access(user, target_brand)

    def test_vendor의_brand_id가_None이면_접근_불가해야_한다(self) -> None:
        """vendor인데 brand_id가 None이면 ForbiddenError를 발생시켜야 한다."""
        user = _make_user(UserRole.VENDOR.value, brand_id=None)
        target_brand = uuid.uuid4()
        with pytest.raises(ForbiddenError, match="브랜드"):
            verify_brand_access(user, target_brand)
