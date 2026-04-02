"""Unit tests for Settings field validators in app.core.config."""

import pytest
from pydantic import ValidationError as PydanticValidationError

from app.core.config import Settings

# Common minimal kwargs required for Settings instantiation
_BASE = {"database_url": "sqlite+aiosqlite:///:memory:"}


# ---------------------------------------------------------------------------
# unirig_concurrency_limit / masking_concurrency_limit validation
# ---------------------------------------------------------------------------


def test_concurrency_limit_zero_rejected():
    """Settings rejects unirig_concurrency_limit=0 (must be positive)."""
    with pytest.raises(PydanticValidationError):
        Settings(unirig_concurrency_limit=0, **_BASE)


def test_concurrency_limit_positive_accepted():
    """Settings accepts a positive unirig_concurrency_limit."""
    s = Settings(unirig_concurrency_limit=3, **_BASE)
    assert s.unirig_concurrency_limit == 3


def test_masking_concurrency_limit_zero_rejected():
    """Settings rejects masking_concurrency_limit=0 (must be positive)."""
    with pytest.raises(PydanticValidationError):
        Settings(masking_concurrency_limit=0, **_BASE)


def test_allowed_frontend_origins에_loopback_alias가_자동_포함된다():
    """localhost 기반 origin이면 127.0.0.1, ::1 별칭도 함께 허용해야 한다."""
    settings = Settings(
        frontend_origin="http://localhost:3000",
        **_BASE,
    )

    assert settings.allowed_frontend_origins == (
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://[::1]:3000",
    )


def test_allowed_frontend_origins는_중복과_잘못된_origin을_제거한다():
    """추가 origin 목록에서는 유효한 값만 남기고 중복은 제거해야 한다."""
    settings = Settings(
        frontend_origin="https://app.example.com",
        frontend_extra_origins=(
            "https://app.example.com, invalid-origin, https://admin.example.com"
        ),
        **_BASE,
    )

    assert settings.allowed_frontend_origins == (
        "https://app.example.com",
        "https://admin.example.com",
    )
