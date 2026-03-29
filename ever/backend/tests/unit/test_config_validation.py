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
