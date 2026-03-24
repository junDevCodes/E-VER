"""Unit tests for app.services.sam3d module."""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.core.exceptions import ServiceUnavailableError, UnprocessableEntityError
from app.services.sam3d import ensure_sam3d_available, generate_avatar


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def mock_settings_empty(monkeypatch):
    """Settings with no SAM3D_API_URL configured."""

    class FakeSettings:
        sam3d_api_url = ""
        sam3d_timeout_seconds = 30

    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: FakeSettings())


@pytest.fixture
def mock_settings(monkeypatch):
    """Settings with a valid SAM3D_API_URL."""

    class FakeSettings:
        sam3d_api_url = "http://fake-sam3d:7860"
        sam3d_timeout_seconds = 30

    monkeypatch.setattr("app.services.sam3d.get_settings", lambda: FakeSettings())


@pytest.fixture
def mock_gradio_deps(monkeypatch):
    """Mock gradio_client and colab_gradio dependencies at module level."""
    mock_predict = AsyncMock(
        return_value=("/tmp/avatar_result.glb", {"vertices": 1234}, "ok")
    )
    mock_materialize = MagicMock(side_effect=lambda src, dest: dest if src else None)
    mock_handle_file = MagicMock(side_effect=lambda x: x)

    monkeypatch.setattr(
        "app.services.colab_gradio.predict_in_thread", mock_predict
    )
    monkeypatch.setattr(
        "app.services.colab_gradio.materialize_gradio_file_result", mock_materialize
    )

    # Ensure gradio_client.handle_file is mockable
    gradio_mod = type(sys)("gradio_client")
    gradio_mod.handle_file = mock_handle_file
    gradio_mod.Client = MagicMock()
    monkeypatch.setitem(sys.modules, "gradio_client", gradio_mod)

    return mock_predict, mock_materialize, mock_handle_file


# ---------------------------------------------------------------------------
# ensure_sam3d_available
# ---------------------------------------------------------------------------


def test_ensure_sam3d_available_raises_when_no_url(mock_settings_empty):
    """Raises ServiceUnavailableError when sam3d_api_url is empty."""
    with pytest.raises(ServiceUnavailableError):
        ensure_sam3d_available()


def test_ensure_sam3d_available_passes_when_url_set(mock_settings):
    """Does not raise when sam3d_api_url is set."""
    ensure_sam3d_available()


# ---------------------------------------------------------------------------
# generate_avatar
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_generate_avatar_success(mock_settings, mock_gradio_deps, tmp_path):
    """Returns (glb_path, metadata) on successful SAM3D call."""
    mock_predict, mock_materialize, _ = mock_gradio_deps
    mock_predict.return_value = (
        "/tmp/avatar_result.glb",
        {"vertices": 1234, "joints": 22},
        "ok",
    )

    photo = tmp_path / "photo.png"
    photo.write_bytes(b"fake-photo")

    glb_path, metadata = await generate_avatar(photo)

    assert glb_path is not None
    assert isinstance(metadata, dict)
    assert metadata["vertices"] == 1234


@pytest.mark.asyncio
async def test_generate_avatar_no_person(mock_settings, mock_gradio_deps, tmp_path):
    """Raises UnprocessableEntityError when no person detected."""
    mock_predict, _, _ = mock_gradio_deps
    mock_predict.return_value = (None, None, "No person detected")

    photo = tmp_path / "photo.png"
    photo.write_bytes(b"fake-photo")

    with pytest.raises(UnprocessableEntityError):
        await generate_avatar(photo)


@pytest.mark.asyncio
async def test_generate_avatar_timeout(mock_settings, mock_gradio_deps, tmp_path):
    """Raises ServiceUnavailableError when predict_in_thread times out."""
    mock_predict, _, _ = mock_gradio_deps
    mock_predict.side_effect = TimeoutError("timed out")

    photo = tmp_path / "photo.png"
    photo.write_bytes(b"fake-photo")

    with pytest.raises(ServiceUnavailableError):
        await generate_avatar(photo)
