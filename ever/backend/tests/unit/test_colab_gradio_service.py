"""Unit tests for app.services.colab_gradio module."""

import asyncio
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest

from app.services.colab_gradio import (
    predict_in_thread,
    materialize_gradio_file_result,
)


# ---------------------------------------------------------------------------
# predict_in_thread
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@patch("app.services.colab_gradio._predict_sync")
async def test_predict_in_thread_success(mock_predict_sync):
    """predict_in_thread delegates to _predict_sync via asyncio.to_thread."""
    mock_predict_sync.return_value = ("result1", "result2")

    result = await predict_in_thread(
        "http://fake:7860", "arg1", "arg2", api_name="/convert", timeout_seconds=30
    )

    mock_predict_sync.assert_called_once_with(
        "http://fake:7860", "arg1", "arg2", api_name="/convert"
    )
    assert result == ("result1", "result2")


@pytest.mark.asyncio
@patch("app.services.colab_gradio._predict_sync")
async def test_predict_in_thread_timeout(mock_predict_sync):
    """predict_in_thread raises TimeoutError when the call exceeds timeout."""

    async def slow_side_effect(*args, **kwargs):
        await asyncio.sleep(10)

    # Make _predict_sync block long enough to trigger timeout
    mock_predict_sync.side_effect = lambda *a, **kw: asyncio.sleep(10)

    with patch("app.services.colab_gradio.asyncio.wait_for", side_effect=asyncio.TimeoutError):
        with pytest.raises((asyncio.TimeoutError, TimeoutError)):
            await predict_in_thread(
                "http://fake:7860",
                "arg1",
                api_name="/convert",
                timeout_seconds=0.01,
            )


# ---------------------------------------------------------------------------
# materialize_gradio_file_result
# ---------------------------------------------------------------------------


def test_materialize_copies_file(tmp_path: Path):
    """materialize_gradio_file_result copies the source file to dest."""
    src = tmp_path / "gradio_temp.png"
    src.write_bytes(b"fake-image-data")

    dest = tmp_path / "output" / "result.png"
    dest.parent.mkdir(parents=True, exist_ok=True)

    result = materialize_gradio_file_result(str(src), dest)

    assert result is not None
    assert result.exists()
    assert result.read_bytes() == b"fake-image-data"


def test_materialize_returns_none_for_empty_input():
    """materialize_gradio_file_result returns None when input is None or ''."""
    assert materialize_gradio_file_result(None, Path("/any/dest")) is None
    assert materialize_gradio_file_result("", Path("/any/dest")) is None


def test_materialize_returns_none_for_missing_file(tmp_path: Path):
    """materialize_gradio_file_result returns None when the source file doesn't exist."""
    nonexistent = str(tmp_path / "does_not_exist.png")
    dest = tmp_path / "output.png"

    result = materialize_gradio_file_result(nonexistent, dest)

    assert result is None


def test_materialize_handles_dict_payload(tmp_path: Path):
    """materialize_gradio_file_result extracts path from dict with 'name' key and copies."""
    src = tmp_path / "gradio_dict_temp.png"
    src.write_bytes(b"dict-payload-data")

    dest = tmp_path / "output" / "dict_result.png"

    result = materialize_gradio_file_result({"name": str(src)}, dest)

    assert result is not None
    assert result.exists()
    assert result.read_bytes() == b"dict-payload-data"


def test_materialize_handles_list_payload(tmp_path: Path):
    """materialize_gradio_file_result extracts first element from list and copies."""
    src = tmp_path / "gradio_list_temp.png"
    src.write_bytes(b"list-payload-data")

    dest = tmp_path / "output" / "list_result.png"

    result = materialize_gradio_file_result([{"name": str(src)}], dest)

    assert result is not None
    assert result.exists()
    assert result.read_bytes() == b"list-payload-data"
