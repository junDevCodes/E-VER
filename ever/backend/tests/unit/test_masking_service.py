"""Clothing Masking 서비스 단위 테스트이다."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.services import masking as masking_service


def _make_settings(**overrides):
    defaults = dict(
        masking_api_url="",
        masking_api_key="",
        masking_gradio_url="http://localhost:7861",
        masking_submit_timeout_seconds=30,
        masking_poll_interval_seconds=5,
        masking_task_timeout_seconds=120,
        masking_download_timeout_seconds=120,
        masking_concurrency_limit=2,
    )
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


class TestGetMaskingRuntimeState:

    def test_ready_when_url_set(self):
        with patch.object(masking_service, "get_settings", return_value=_make_settings()):
            assert masking_service.get_masking_runtime_state() == "ready"

    def test_disabled_when_url_empty(self):
        with patch.object(
            masking_service, "get_settings",
            return_value=_make_settings(masking_gradio_url=""),
        ):
            assert masking_service.get_masking_runtime_state() == "disabled"

    def test_ready_when_api_url_set(self):
        with patch.object(
            masking_service, "get_settings",
            return_value=_make_settings(masking_api_url="https://api.example.com", masking_gradio_url=""),
        ):
            assert masking_service.get_masking_runtime_state() == "ready"

    def test_disabled_when_both_urls_empty(self):
        with patch.object(
            masking_service, "get_settings",
            return_value=_make_settings(masking_api_url="", masking_gradio_url=""),
        ):
            assert masking_service.get_masking_runtime_state() == "disabled"


class TestIsMaskingAvailable:

    def test_available(self):
        with patch.object(masking_service, "get_settings", return_value=_make_settings()):
            assert masking_service.is_masking_available() is True

    def test_unavailable(self):
        with patch.object(
            masking_service, "get_settings",
            return_value=_make_settings(masking_gradio_url=""),
        ):
            assert masking_service.is_masking_available() is False
