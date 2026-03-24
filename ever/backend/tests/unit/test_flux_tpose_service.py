"""Unit tests for app.services.flux_tpose module."""

from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch
import sys

import pytest

from app.services.flux_tpose import convert_to_tpose, is_flux_tpose_configured


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def mock_settings_empty(monkeypatch):
    """Settings with no FLUX_TPOSE_API_URL configured."""

    class FakeSettings:
        flux_tpose_api_url = ""
        flux_tpose_timeout_seconds = 30

    monkeypatch.setattr("app.services.flux_tpose.get_settings", lambda: FakeSettings())


@pytest.fixture
def mock_settings(monkeypatch):
    """Settings with a valid FLUX_TPOSE_API_URL."""

    class FakeSettings:
        flux_tpose_api_url = "http://fake-flux:7860"
        flux_tpose_timeout_seconds = 30

    monkeypatch.setattr("app.services.flux_tpose.get_settings", lambda: FakeSettings())


@pytest.fixture
def mock_gradio_deps(monkeypatch):
    """Mock gradio_client and colab_gradio dependencies at module level."""
    mock_predict = AsyncMock(return_value=("/tmp/front_tpose.png", None, "done"))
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
# is_flux_tpose_configured
# ---------------------------------------------------------------------------


def test_is_configured_empty_url(mock_settings_empty):
    """Returns False when FLUX_TPOSE_API_URL is empty."""
    assert is_flux_tpose_configured() is False


def test_is_configured_with_url(mock_settings):
    """Returns True when FLUX_TPOSE_API_URL is set."""
    assert is_flux_tpose_configured() is True


# ---------------------------------------------------------------------------
# convert_to_tpose
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_convert_raises_when_not_configured(mock_settings_empty):
    """Raises RuntimeError when FLUX_TPOSE_API_URL is not configured."""
    with pytest.raises(RuntimeError):
        await convert_to_tpose(Path("/some/front.png"))


@pytest.mark.asyncio
async def test_convert_success_front_only(mock_settings, mock_gradio_deps, tmp_path):
    """Front-only conversion returns (front_tpose_path, None, info)."""
    mock_predict, mock_materialize, _ = mock_gradio_deps
    mock_predict.return_value = ("/tmp/front_tpose.png", None, "conversion complete")

    front_src = tmp_path / "front.png"
    front_src.write_bytes(b"fake")

    front, back, info = await convert_to_tpose(front_src)

    assert front is not None
    assert back is None
    assert "conversion complete" in info


@pytest.mark.asyncio
async def test_convert_success_front_and_back(mock_settings, mock_gradio_deps, tmp_path):
    """Front + back conversion returns both tpose paths and info."""
    mock_predict, mock_materialize, _ = mock_gradio_deps
    mock_predict.return_value = (
        "/tmp/front_tpose.png",
        "/tmp/back_tpose.png",
        "conversion complete",
    )

    front_src = tmp_path / "front.png"
    front_src.write_bytes(b"fake")
    back_src = tmp_path / "back.png"
    back_src.write_bytes(b"fake")

    front, back, info = await convert_to_tpose(front_src, back_path=back_src)

    assert front is not None
    assert back is not None
    assert "conversion complete" in info


@pytest.mark.asyncio
async def test_convert_raises_on_empty_front_output(mock_settings, mock_gradio_deps, tmp_path):
    """Raises RuntimeError when the front tpose output is None or empty."""
    mock_predict, mock_materialize, _ = mock_gradio_deps
    mock_predict.return_value = (None, None, "failed")
    mock_materialize.return_value = None

    front_src = tmp_path / "front.png"
    front_src.write_bytes(b"fake")

    with pytest.raises(RuntimeError):
        await convert_to_tpose(front_src)
