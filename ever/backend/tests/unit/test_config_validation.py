"""Unit tests for Settings field validators in app.core.config."""

import pytest
from pydantic import ValidationError as PydanticValidationError

from app.core.config import Settings

# Common minimal kwargs required for Settings instantiation
_BASE = {"database_url": "sqlite+aiosqlite:///:memory:"}


# ---------------------------------------------------------------------------
# trellis_provider validation
# ---------------------------------------------------------------------------


def test_invalid_trellis_provider_rejected():
    """Settings rejects an unknown TRELLIS_PROVIDER value."""
    with pytest.raises(PydanticValidationError):
        Settings(trellis_provider="invalid", **_BASE)


@pytest.mark.parametrize("provider", ["", "bearer", "gradio"])
def test_valid_trellis_providers_accepted(provider: str):
    """Settings accepts '', 'bearer', and 'gradio' as valid TRELLIS_PROVIDER."""
    s = Settings(trellis_provider=provider, **_BASE)
    assert s.trellis_provider == provider


# ---------------------------------------------------------------------------
# rigging_target_face_count validation
# ---------------------------------------------------------------------------


def test_rigging_target_face_count_positive():
    """Settings rejects RIGGING_TARGET_FACE_COUNT=0 (must be positive)."""
    with pytest.raises(PydanticValidationError):
        Settings(rigging_target_face_count=0, **_BASE)


def test_rigging_target_face_count_override():
    """Settings stores an explicit RIGGING_TARGET_FACE_COUNT override."""
    s = Settings(rigging_target_face_count=8000, **_BASE)
    assert s.rigging_target_face_count == 8000
