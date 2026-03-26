"""Unit tests for app.services.colab_gradio module."""

import asyncio
from pathlib import Path
from unittest.mock import patch

import pytest

from app.services.colab_gradio import (
    extract_gradio_file_url,
    materialize_gradio_file_result,
    predict_in_thread,
    validate_glb_file,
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
        "http://fake:7860", "arg1", "arg2",
        api_name="/convert", download_files=True, httpx_kwargs=None,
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


# ---------------------------------------------------------------------------
# extract_gradio_file_url
# ---------------------------------------------------------------------------


def test_extract_url_from_dict_with_url():
    """FileData dict에 url 필드가 있으면 그대로 반환한다."""
    data = {"url": "https://example.com/file.glb", "path": "/tmp/file.glb"}
    assert extract_gradio_file_url(data, "http://base:7860") == "https://example.com/file.glb"


def test_extract_url_from_dict_with_path():
    """FileData dict에 url이 없으면 path로 gradio_api URL을 구성한다."""
    data = {"path": "/tmp/gradio/abc/result.glb"}
    result = extract_gradio_file_url(data, "http://base:7860")
    assert result == "http://base:7860/gradio_api/file=/tmp/gradio/abc/result.glb"


def test_extract_url_from_str_url():
    """문자열이 http로 시작하면 그대로 반환한다."""
    assert extract_gradio_file_url("https://example.com/f.glb", "http://base:7860") == "https://example.com/f.glb"


def test_extract_url_from_str_path():
    """문자열이 경로이면 gradio_api URL을 구성한다."""
    result = extract_gradio_file_url("/tmp/result.glb", "http://base:7860")
    assert result == "http://base:7860/gradio_api/file=/tmp/result.glb"


def test_extract_url_from_tuple():
    """tuple의 첫 번째 요소에서 URL을 추출한다."""
    data = ({"url": "https://example.com/f.glb"}, {"meta": "data"})
    assert extract_gradio_file_url(data, "http://base:7860") == "https://example.com/f.glb"


def test_extract_url_returns_none_for_none():
    """None 입력에는 None을 반환한다."""
    assert extract_gradio_file_url(None, "http://base:7860") is None


def test_extract_url_returns_none_for_empty_dict():
    """빈 dict에는 None을 반환한다."""
    assert extract_gradio_file_url({}, "http://base:7860") is None


# ---------------------------------------------------------------------------
# validate_glb_file
# ---------------------------------------------------------------------------


def test_validate_glb_file_success(tmp_path: Path):
    """유효한 GLB 파일은 검증을 통과한다."""
    glb = tmp_path / "valid.glb"
    glb.write_bytes(b"glTF\x02\x00\x00\x00" + b"\x00" * 100)
    validate_glb_file(glb)  # no exception


def test_validate_glb_file_missing(tmp_path: Path):
    """존재하지 않는 파일은 RuntimeError."""
    with pytest.raises(RuntimeError, match="존재하지 않습니다"):
        validate_glb_file(tmp_path / "missing.glb")


def test_validate_glb_file_empty(tmp_path: Path):
    """빈 파일은 RuntimeError."""
    glb = tmp_path / "empty.glb"
    glb.write_bytes(b"")
    with pytest.raises(RuntimeError, match="비어있습니다"):
        validate_glb_file(glb)


def test_validate_glb_file_wrong_magic(tmp_path: Path):
    """매직 바이트가 다르면 RuntimeError."""
    glb = tmp_path / "bad.glb"
    glb.write_bytes(b"NOT_GLB_HEADER")
    with pytest.raises(RuntimeError, match="매직 바이트"):
        validate_glb_file(glb)
