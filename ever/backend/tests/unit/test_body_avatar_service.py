"""Unit tests for app.services.body_avatar module."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.models.generated_avatar import GeneratedAvatar
from app.services.body_avatar import _avatar_locks, generate_body_avatar


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


class _EnabledSettings:
    body_avatar_enabled = True
    sam3d_api_url = "http://fake-sam3d:7860"
    sam3d_timeout_seconds = 30


class _DisabledSettings:
    body_avatar_enabled = False
    sam3d_api_url = ""
    sam3d_timeout_seconds = 30


@pytest.fixture
def mock_settings_enabled(monkeypatch):
    """Settings with body_avatar_enabled=True and sam3d configured."""
    monkeypatch.setattr(
        "app.core.config.get_settings", lambda: _EnabledSettings()
    )
    monkeypatch.setattr(
        "app.services.sam3d.get_settings", lambda: _EnabledSettings()
    )


@pytest.fixture
def mock_settings_disabled(monkeypatch):
    """Settings with body_avatar_enabled=False."""
    monkeypatch.setattr(
        "app.core.config.get_settings", lambda: _DisabledSettings()
    )


@pytest.fixture(autouse=True)
def _clear_avatar_locks():
    """Clear the avatar locks between tests."""
    _avatar_locks.clear()
    yield
    _avatar_locks.clear()


# ---------------------------------------------------------------------------
# feature disabled
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_feature_disabled_raises_404(
    mock_settings_disabled,
    async_session: AsyncSession,
    general_user,
):
    """Raises NotFoundError when body_avatar_enabled=False."""
    with pytest.raises(NotFoundError):
        await generate_body_avatar(
            async_session,
            general_user.id,
            b"fake-photo",
            ".png",
        )


# ---------------------------------------------------------------------------
# generate creates avatar row
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_generate_creates_avatar_row(
    mock_settings_enabled,
    async_session: AsyncSession,
    general_user,
    tmp_path,
):
    """generate_body_avatar creates a GeneratedAvatar row on success."""
    fake_glb = tmp_path / "result.glb"
    fake_glb.write_bytes(b"fake-glb")

    mock_generate = AsyncMock(
        return_value=(fake_glb, {"vertices": 500, "joints": 22})
    )

    with patch(
        "app.services.sam3d.generate_avatar", mock_generate
    ):
        avatar = await generate_body_avatar(
            async_session,
            general_user.id,
            b"fake-photo-bytes",
            ".png",
        )

    assert avatar is not None
    assert avatar.user_id == general_user.id
    assert avatar.status == "ready"
    assert avatar.avatar_url is not None

    # Verify the row is in DB
    stmt = select(GeneratedAvatar).where(
        GeneratedAvatar.user_id == general_user.id
    )
    result = await async_session.execute(stmt)
    row = result.scalar_one_or_none()
    assert row is not None
    assert row.status == "ready"


# ---------------------------------------------------------------------------
# same-user concurrent 409
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_same_user_concurrent_409(
    mock_settings_enabled,
    async_session: AsyncSession,
    general_user,
):
    """Raises ConflictError when the same user's lock is already held."""
    from app.services.body_avatar import _get_user_lock

    # Acquire the lock before calling generate
    lock = await _get_user_lock(general_user.id)
    await lock.acquire()

    try:
        with pytest.raises(ConflictError):
            await generate_body_avatar(
                async_session,
                general_user.id,
                b"fake-photo",
                ".png",
            )
    finally:
        lock.release()
