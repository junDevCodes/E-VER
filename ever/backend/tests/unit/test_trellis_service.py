"""TRELLIS Image-to-3D Gradio 클라이언트 단위 테스트이다."""

from __future__ import annotations

import uuid
from pathlib import Path

import pytest

from app.services import trellis as trellis_service


def _make_settings(**overrides):
    """get_trellis_runtime_state 테스트용 가짜 설정 객체를 생성한다."""
    defaults = dict(
        trellis_api_url="",
        trellis_api_key="",
        trellis_gradio_url="",
        trellis_submit_timeout_seconds=30,
        trellis_poll_interval_seconds=5,
        trellis_task_timeout_seconds=300,
        trellis_download_timeout_seconds=300,
        trellis_max_retries=3,
        trellis_retry_backoff_base_seconds=5,
    )
    defaults.update(overrides)
    return type("FakeSettings", (), defaults)()


# ---------------------------------------------------------------------------
# get_trellis_runtime_state 테스트
# ---------------------------------------------------------------------------


class TestGetTrellisRuntimeState:
    """get_trellis_runtime_state 함수 테스트 모음이다."""

    def test_gradio_url이_빈_문자열이면_disabled를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """gradio_url이 설정되지 않으면 disabled이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(trellis_gradio_url=""),
        )
        assert trellis_service.get_trellis_runtime_state() == "disabled"

    def test_gradio_url이_있으면_ready를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """gradio_url이 설정되면 ready이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(trellis_gradio_url="http://gradio.test"),
        )
        assert trellis_service.get_trellis_runtime_state() == "ready"

    def test_is_trellis_available은_runtime_state에_위임한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """is_trellis_available은 runtime_state == 'ready'와 동치이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(trellis_gradio_url="http://gradio.test"),
        )
        assert trellis_service.is_trellis_available() is True

        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(trellis_gradio_url=""),
        )
        assert trellis_service.is_trellis_available() is False


# ---------------------------------------------------------------------------
# is_trellis_available 테스트
# ---------------------------------------------------------------------------


class TestIsTrellisAvailable:
    """is_trellis_available 함수 테스트 모음이다."""

    def test_URL이_설정되면_True를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """TRELLIS Gradio URL이 있으면 사용 가능하다."""
        fake_settings = _make_settings(trellis_gradio_url="http://gradio.test")
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        assert trellis_service.is_trellis_available() is True

    def test_URL이_빈_문자열이면_False를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """TRELLIS Gradio URL이 비어있으면 사용 불가하다."""
        fake_settings = _make_settings(trellis_gradio_url="")
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        assert trellis_service.is_trellis_available() is False


# ---------------------------------------------------------------------------
# _run_gradio_pipeline 9-arg 계약 테스트
# ---------------------------------------------------------------------------


class TestRunGradioPipeline:
    """_run_gradio_pipeline의 Gradio 9-arg 호출 계약을 검증한다."""

    @pytest.mark.asyncio
    async def test_gradio_9개_positional_arg_순서가_정확하다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """predict_in_thread에 9개 positional arg + download_files=False가 전달되는지 검증한다."""
        import sys

        captured_args: list[object] = []
        captured_kwargs: dict[str, object] = {}

        async def fake_predict_in_thread(url, *args, api_name, timeout_seconds, **kw):
            captured_args.extend(args)
            captured_kwargs["url"] = url
            captured_kwargs["api_name"] = api_name
            captured_kwargs["timeout_seconds"] = timeout_seconds
            captured_kwargs["download_files"] = kw.get("download_files", True)
            # download_files=False 시 raw FileData dict 반환
            return (
                {"url": "http://fake:7860/gradio_api/file=/tmp/result.glb"},
                {"vertices": 100},
            )

        async def fake_download(url, dest, *, timeout_seconds=300):
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(b"glTF\x02\x00\x00\x00")
            return dest

        def fake_validate(path):
            pass  # 검증 통과

        def fake_extract_url(file_data, base_url):
            if isinstance(file_data, dict):
                return file_data.get("url")
            return None

        def fake_handle_file(path):
            return f"handle_file({path})"

        monkeypatch.setattr(
            "app.services.colab_gradio.predict_in_thread",
            fake_predict_in_thread,
        )
        monkeypatch.setattr(
            "app.services.colab_gradio.extract_gradio_file_url",
            fake_extract_url,
        )
        monkeypatch.setattr(
            "app.services.colab_gradio.download_gradio_file",
            fake_download,
        )
        monkeypatch.setattr(
            "app.services.colab_gradio.validate_glb_file",
            fake_validate,
        )

        # gradio_client.handle_file 모킹
        gradio_mod = type(sys)("gradio_client")
        gradio_mod.handle_file = fake_handle_file
        gradio_mod.Client = type(sys)("Client")
        monkeypatch.setitem(sys.modules, "gradio_client", gradio_mod)

        fake_settings = _make_settings(
            trellis_gradio_url="http://fake:7860",
            trellis_gradio_timeout_seconds=300,
            trellis_gradio_download_timeout_seconds=300,
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        image_path = tmp_path / "test.png"
        image_path.write_bytes(b"\x89PNG")
        output_glb = tmp_path / "output" / "result.glb"

        result = await trellis_service._run_gradio_pipeline(image_path, output_glb)

        assert result is True
        assert captured_kwargs["url"] == "http://fake:7860"
        assert captured_kwargs["api_name"] == "/generate"
        assert captured_kwargs["download_files"] is False

        # 정확히 9개 positional arg
        assert len(captured_args) == 9

        assert captured_args[0] == f"handle_file({image_path})"
        assert captured_args[1] == 0  # seed
        assert captured_args[2] is True  # randomize_seed
        assert captured_args[3] == 12  # steps
        assert captured_args[4] == 7.5  # ss_guidance
        assert captured_args[5] == 7.5  # slat_guidance
        assert captured_args[6] == 1.0  # tex_guidance
        assert captured_args[7] == 100_000  # decimation_target (default)
        assert captured_args[8] == 2048  # texture_size


# ---------------------------------------------------------------------------
# run_trellis_pipeline 테스트
# ---------------------------------------------------------------------------


class TestRunTrellisPipeline:
    """run_trellis_pipeline 함수 테스트 모음이다."""

    @pytest.mark.asyncio
    async def test_성공_시_True를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """선택된 런타임 파이프라인이 성공하면 True를 반환한다."""
        garment_id = uuid.uuid4()
        image_path = tmp_path / "garment.png"
        image_path.write_bytes(b"\x89PNG\r\n")
        output_glb = tmp_path / "output" / "result.glb"

        async def fake_gradio_pipeline(
            img_path, out_path, *, decimation_target=100_000, texture_size=2048
        ):
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(b"GLB_DATA")
            return True

        monkeypatch.setattr(trellis_service, "_is_http_mode", lambda: False)
        monkeypatch.setattr(
            trellis_service, "_run_gradio_pipeline", fake_gradio_pipeline
        )

        result = await trellis_service.run_trellis_pipeline(
            garment_id, image_path, output_glb
        )

        assert result is True

    @pytest.mark.asyncio
    async def test_실패_시_False를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """선택된 런타임 파이프라인이 실패하면 False를 반환한다."""
        garment_id = uuid.uuid4()
        image_path = tmp_path / "garment.png"
        image_path.write_bytes(b"\x89PNG\r\n")
        output_glb = tmp_path / "output" / "result.glb"

        async def fake_gradio_pipeline(
            img_path, out_path, *, decimation_target=100_000, texture_size=2048
        ):
            return False

        monkeypatch.setattr(trellis_service, "_is_http_mode", lambda: False)
        monkeypatch.setattr(
            trellis_service, "_run_gradio_pipeline", fake_gradio_pipeline
        )

        result = await trellis_service.run_trellis_pipeline(
            garment_id, image_path, output_glb
        )

        assert result is False

    @pytest.mark.asyncio
    async def test_예외_발생_시_False를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """선택된 런타임 파이프라인에서 예외가 나면 False를 반환한다."""
        garment_id = uuid.uuid4()
        image_path = tmp_path / "garment.png"
        image_path.write_bytes(b"\x89PNG\r\n")
        output_glb = tmp_path / "output" / "result.glb"

        async def fake_gradio_pipeline(
            img_path, out_path, *, decimation_target=100_000, texture_size=2048
        ):
            raise RuntimeError("Gradio 오류")

        monkeypatch.setattr(trellis_service, "_is_http_mode", lambda: False)
        monkeypatch.setattr(
            trellis_service, "_run_gradio_pipeline", fake_gradio_pipeline
        )

        result = await trellis_service.run_trellis_pipeline(
            garment_id, image_path, output_glb
        )

        assert result is False
