"""TRELLIS Image-to-3D API 클라이언트 단위 테스트이다."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.schemas.pipeline import TrellisJobResult
from app.services import trellis as trellis_service


def _설정_생성(
    *,
    trellis_api_url: str = "",
    trellis_api_key: str = "",
    trellis_timeout_seconds: int = 300,
    trellis_poll_interval_seconds: int = 5,
    trellis_provider: str = "",
) -> Settings:
    """테스트용 설정 객체를 생성한다."""
    return Settings(
        trellis_api_url=trellis_api_url,
        trellis_api_key=trellis_api_key,
        trellis_timeout_seconds=trellis_timeout_seconds,
        trellis_poll_interval_seconds=trellis_poll_interval_seconds,
        trellis_provider=trellis_provider,
        database_url="sqlite+aiosqlite:///:memory:",
    )


# ---------------------------------------------------------------------------
# _make_settings 헬퍼
# ---------------------------------------------------------------------------


def _make_settings(**overrides):
    """get_trellis_runtime_state 테스트용 가짜 설정 객체를 생성한다."""
    defaults = dict(
        trellis_provider="",
        trellis_api_url="",
        trellis_api_key="",
        trellis_gradio_url="",
        trellis_gradio_timeout_seconds=300,
        trellis_timeout_seconds=300,
        trellis_poll_interval_seconds=5,
    )
    defaults.update(overrides)
    return type("FakeSettings", (), defaults)()


# ---------------------------------------------------------------------------
# get_trellis_runtime_state 테스트
# ---------------------------------------------------------------------------


class TestGetTrellisRuntimeState:
    """get_trellis_runtime_state 함수 테스트 모음이다."""

    def test_provider가_빈_문자열이면_disabled를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """provider가 설정되지 않으면 disabled이다."""
        monkeypatch.setattr(
            trellis_service, "get_settings", lambda: _make_settings(trellis_provider="")
        )
        assert trellis_service.get_trellis_runtime_state() == "disabled"

    def test_bearer_provider에_URL과_키가_없으면_misconfigured를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """bearer provider인데 URL이나 키가 빠지면 misconfigured이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(trellis_provider="bearer", trellis_api_url="", trellis_api_key=""),
        )
        assert trellis_service.get_trellis_runtime_state() == "misconfigured"

    def test_gradio_provider에_URL이_없으면_misconfigured를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """gradio provider인데 gradio_url이 비어있으면 misconfigured이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(trellis_provider="gradio", trellis_gradio_url=""),
        )
        assert trellis_service.get_trellis_runtime_state() == "misconfigured"

    def test_bearer_provider에_URL과_키가_있으면_ready를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """bearer provider에 필수 설정이 갖춰지면 ready이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(
                trellis_provider="bearer",
                trellis_api_url="http://trellis.test",
                trellis_api_key="key-123",
            ),
        )
        assert trellis_service.get_trellis_runtime_state() == "ready"

    def test_gradio_provider에_URL이_있으면_ready를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """gradio provider에 gradio_url이 있으면 ready이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(
                trellis_provider="gradio",
                trellis_gradio_url="http://gradio.test",
            ),
        )
        assert trellis_service.get_trellis_runtime_state() == "ready"

    def test_is_trellis_available은_runtime_state에_위임한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """is_trellis_available은 runtime_state == 'ready'와 동치이다."""
        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(
                trellis_provider="bearer",
                trellis_api_url="http://trellis.test",
                trellis_api_key="key-123",
            ),
        )
        assert trellis_service.is_trellis_available() is True

        monkeypatch.setattr(
            trellis_service,
            "get_settings",
            lambda: _make_settings(trellis_provider=""),
        )
        assert trellis_service.is_trellis_available() is False


# ---------------------------------------------------------------------------
# is_trellis_available 테스트 (레거시)
# ---------------------------------------------------------------------------


class TestIsTrellisAvailable:
    """is_trellis_available 함수 테스트 모음이다."""

    def test_URL과_키가_모두_설정되면_True를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """TRELLIS API URL과 키가 모두 있으면 사용 가능하다."""
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="test-key-123",
            trellis_provider="bearer",
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        assert trellis_service.is_trellis_available() is True

    def test_URL이_빈_문자열이면_False를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """TRELLIS API URL이 비어있으면 사용 불가하다."""
        fake_settings = _설정_생성(
            trellis_api_url="",
            trellis_api_key="test-key-123",
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        assert trellis_service.is_trellis_available() is False

    def test_키가_빈_문자열이면_False를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """TRELLIS API 키가 비어있으면 사용 불가하다."""
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="",
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        assert trellis_service.is_trellis_available() is False

    def test_URL과_키_모두_빈_문자열이면_False를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """TRELLIS API URL과 키 모두 비어있으면 사용 불가하다."""
        fake_settings = _설정_생성(trellis_api_url="", trellis_api_key="")
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        assert trellis_service.is_trellis_available() is False


# ---------------------------------------------------------------------------
# submit_trellis_job 테스트
# ---------------------------------------------------------------------------


class TestSubmitTrellisJob:
    """submit_trellis_job 함수 테스트 모음이다."""

    @pytest.mark.asyncio
    async def test_이미지를_전송하고_job_id를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """정상 요청 시 TRELLIS가 반환한 job_id를 돌려준다."""
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="key-abc",
            trellis_timeout_seconds=60,
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        expected_job_id = "job-1234-abcd"
        image_file = tmp_path / "test_garment.png"
        image_file.write_bytes(b"\x89PNG\r\n")

        # httpx.AsyncClient.post를 모킹한다
        mock_response = httpx.Response(
            status_code=200,
            json={"job_id": expected_job_id},
            request=httpx.Request("POST", "http://trellis.test/api/v1/generate"),
        )

        async def fake_post(self: Any, *args: Any, **kwargs: Any) -> httpx.Response:
            return mock_response

        monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

        result = await trellis_service.submit_trellis_job(image_file)

        assert result == expected_job_id

    @pytest.mark.asyncio
    async def test_이미지_파일이_없으면_FileNotFoundError를_발생한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """존재하지 않는 이미지 경로를 전달하면 예외가 발생한다."""
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="key-abc",
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        missing_file = tmp_path / "missing.png"

        with pytest.raises(FileNotFoundError):
            await trellis_service.submit_trellis_job(missing_file)

    @pytest.mark.asyncio
    async def test_빈_job_id_반환_시_RuntimeError를_발생한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """TRELLIS가 빈 job_id를 반환하면 RuntimeError가 발생한다."""
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="key-abc",
            trellis_timeout_seconds=60,
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        image_file = tmp_path / "test_garment.png"
        image_file.write_bytes(b"\x89PNG\r\n")

        mock_response = httpx.Response(
            status_code=200,
            json={"job_id": ""},
            request=httpx.Request("POST", "http://trellis.test/api/v1/generate"),
        )

        async def fake_post(self: Any, *args: Any, **kwargs: Any) -> httpx.Response:
            return mock_response

        monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

        with pytest.raises(RuntimeError, match="유효한 job_id"):
            await trellis_service.submit_trellis_job(image_file)


# ---------------------------------------------------------------------------
# poll_trellis_job 테스트
# ---------------------------------------------------------------------------


class TestPollTrellisJob:
    """poll_trellis_job 함수 테스트 모음이다."""

    @pytest.mark.asyncio
    async def test_완료_상태를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """작업이 완료되면 completed 상태와 다운로드 URL을 반환한다."""
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="key-abc",
            trellis_timeout_seconds=60,
            trellis_poll_interval_seconds=1,
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        job_id = "job-completed-001"
        download_url = "http://trellis.test/downloads/result.glb"

        mock_response = httpx.Response(
            status_code=200,
            json={"status": "completed", "download_url": download_url},
            request=httpx.Request(
                "GET", f"http://trellis.test/api/v1/jobs/{job_id}"
            ),
        )

        async def fake_get(self: Any, *args: Any, **kwargs: Any) -> httpx.Response:
            return mock_response

        monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

        result = await trellis_service.poll_trellis_job(job_id)

        assert isinstance(result, TrellisJobResult)
        assert result.status == "completed"
        assert result.job_id == job_id
        assert result.download_url == download_url
        assert result.error_message is None

    @pytest.mark.asyncio
    async def test_실패_상태를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """작업이 실패하면 failed 상태와 에러 메시지를 반환한다."""
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="key-abc",
            trellis_timeout_seconds=60,
            trellis_poll_interval_seconds=1,
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        job_id = "job-failed-001"
        error_msg = "메쉬 생성 오류"

        mock_response = httpx.Response(
            status_code=200,
            json={"status": "failed", "error": error_msg},
            request=httpx.Request(
                "GET", f"http://trellis.test/api/v1/jobs/{job_id}"
            ),
        )

        async def fake_get(self: Any, *args: Any, **kwargs: Any) -> httpx.Response:
            return mock_response

        monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

        result = await trellis_service.poll_trellis_job(job_id)

        assert result.status == "failed"
        assert result.error_message == error_msg
        assert result.download_url is None

    @pytest.mark.asyncio
    async def test_타임아웃_초과_시_timeout_상태를_반환한다(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """폴링 시간이 설정 타임아웃을 초과하면 timeout 상태를 반환한다."""
        # 타임아웃=2초, 폴링 간격=3초 → 한 번도 완료 응답을 못 받고 timeout
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="key-abc",
            trellis_timeout_seconds=2,
            trellis_poll_interval_seconds=3,
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        # asyncio.sleep을 즉시 반환하도록 하여 실제 대기를 건너뛴다
        async def fake_sleep(seconds: float) -> None:
            pass

        import asyncio

        monkeypatch.setattr(asyncio, "sleep", fake_sleep)

        job_id = "job-timeout-001"

        mock_response = httpx.Response(
            status_code=200,
            json={"status": "processing"},
            request=httpx.Request(
                "GET", f"http://trellis.test/api/v1/jobs/{job_id}"
            ),
        )

        async def fake_get(self: Any, *args: Any, **kwargs: Any) -> httpx.Response:
            return mock_response

        monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

        result = await trellis_service.poll_trellis_job(job_id)

        assert result.status == "timeout"
        assert result.job_id == job_id
        assert result.download_url is None
        assert "완료되지 않았습니다" in (result.error_message or "")


# ---------------------------------------------------------------------------
# run_trellis_pipeline 테스트
# ---------------------------------------------------------------------------


class TestRunTrellisPipeline:
    """run_trellis_pipeline 함수 테스트 모음이다."""

    @pytest.mark.asyncio
    async def test_전체_파이프라인_성공_시_True를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """제출 → 폴링 → 다운로드 전 과정이 성공하면 True를 반환한다."""
        garment_id = uuid.uuid4()
        image_path = tmp_path / "garment.png"
        image_path.write_bytes(b"\x89PNG\r\n")
        output_glb = tmp_path / "output" / "result.glb"

        expected_job_id = "job-pipeline-001"
        download_url = "http://trellis.test/downloads/result.glb"

        # submit_trellis_job 모킹
        async def fake_submit(img_path: Path) -> str:
            return expected_job_id

        # poll_trellis_job 모킹
        async def fake_poll(job_id: str) -> TrellisJobResult:
            return TrellisJobResult(
                job_id=job_id,
                status="completed",
                download_url=download_url,
            )

        # download_trellis_result 모킹
        async def fake_download(url: str, out_path: Path) -> None:
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(b"GLB_DATA")

        monkeypatch.setattr(trellis_service, "submit_trellis_job", fake_submit)
        monkeypatch.setattr(trellis_service, "poll_trellis_job", fake_poll)
        monkeypatch.setattr(
            trellis_service, "download_trellis_result", fake_download
        )

        # provider를 bearer로 설정해야 run_trellis_pipeline이 동작한다
        fake_settings = _설정_생성(
            trellis_api_url="http://trellis.test",
            trellis_api_key="test-key-123",
            trellis_provider="bearer",
        )
        monkeypatch.setattr(trellis_service, "get_settings", lambda: fake_settings)

        result = await trellis_service.run_trellis_pipeline(
            garment_id, image_path, output_glb
        )

        assert result is True

    @pytest.mark.asyncio
    async def test_폴링_실패_시_False를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """폴링 결과가 failed이면 False를 반환한다."""
        garment_id = uuid.uuid4()
        image_path = tmp_path / "garment.png"
        image_path.write_bytes(b"\x89PNG\r\n")
        output_glb = tmp_path / "output" / "result.glb"

        async def fake_submit(img_path: Path) -> str:
            return "job-fail-001"

        async def fake_poll(job_id: str) -> TrellisJobResult:
            return TrellisJobResult(
                job_id=job_id,
                status="failed",
                download_url=None,
                error_message="TRELLIS 내부 오류",
            )

        monkeypatch.setattr(trellis_service, "submit_trellis_job", fake_submit)
        monkeypatch.setattr(trellis_service, "poll_trellis_job", fake_poll)

        result = await trellis_service.run_trellis_pipeline(
            garment_id, image_path, output_glb
        )

        assert result is False

    @pytest.mark.asyncio
    async def test_제출_중_예외_발생_시_False를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """제출 단계에서 예외가 발생하면 False를 반환한다."""
        garment_id = uuid.uuid4()
        image_path = tmp_path / "garment.png"
        image_path.write_bytes(b"\x89PNG\r\n")
        output_glb = tmp_path / "output" / "result.glb"

        async def fake_submit(img_path: Path) -> str:
            raise httpx.HTTPStatusError(
                "서버 오류",
                request=httpx.Request("POST", "http://trellis.test"),
                response=httpx.Response(500),
            )

        monkeypatch.setattr(trellis_service, "submit_trellis_job", fake_submit)

        result = await trellis_service.run_trellis_pipeline(
            garment_id, image_path, output_glb
        )

        assert result is False

    @pytest.mark.asyncio
    async def test_타임아웃_결과_시_False를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """폴링 결과가 timeout이면 False를 반환한다."""
        garment_id = uuid.uuid4()
        image_path = tmp_path / "garment.png"
        image_path.write_bytes(b"\x89PNG\r\n")
        output_glb = tmp_path / "output" / "result.glb"

        async def fake_submit(img_path: Path) -> str:
            return "job-timeout-001"

        async def fake_poll(job_id: str) -> TrellisJobResult:
            return TrellisJobResult(
                job_id=job_id,
                status="timeout",
                download_url=None,
                error_message="타임아웃 초과",
            )

        monkeypatch.setattr(trellis_service, "submit_trellis_job", fake_submit)
        monkeypatch.setattr(trellis_service, "poll_trellis_job", fake_poll)

        result = await trellis_service.run_trellis_pipeline(
            garment_id, image_path, output_glb
        )

        assert result is False


# ---------------------------------------------------------------------------
# copy_sample_glb 테스트
# ---------------------------------------------------------------------------


class TestCopySampleGlb:
    """copy_sample_glb 함수 테스트 모음이다."""

    @pytest.mark.asyncio
    async def test_샘플_GLB가_존재하면_복사하고_True를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """샘플 GLB 파일이 있으면 대상 경로로 복사한다."""
        # 임시 샘플 GLB 생성
        sample_glb = tmp_path / "sample_garment.glb"
        sample_glb.write_bytes(b"SAMPLE_GLB_CONTENT")

        # 모듈 내부의 _SAMPLE_GLB 경로를 교체한다
        monkeypatch.setattr(trellis_service, "_SAMPLE_GLB", sample_glb)

        output_path = tmp_path / "output" / "copied.glb"

        result = await trellis_service.copy_sample_glb(output_path)

        assert result is True
        assert output_path.exists()
        assert output_path.read_bytes() == b"SAMPLE_GLB_CONTENT"

    @pytest.mark.asyncio
    async def test_샘플_GLB가_없으면_False를_반환한다(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """샘플 GLB 파일이 없으면 복사하지 않고 False를 반환한다."""
        missing_sample = tmp_path / "nonexistent_sample.glb"
        monkeypatch.setattr(trellis_service, "_SAMPLE_GLB", missing_sample)

        output_path = tmp_path / "output" / "copied.glb"

        result = await trellis_service.copy_sample_glb(output_path)

        assert result is False
        assert not output_path.exists()


# ---------------------------------------------------------------------------
# _run_gradio_pipeline 9-arg 계약 테스트 (3-1)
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
            return ({"url": "http://fake:7860/gradio_api/file=/tmp/result.glb"}, {"vertices": 100})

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
            trellis_provider="gradio",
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
        assert captured_args[1] == 0            # seed
        assert captured_args[2] is True         # randomize_seed
        assert captured_args[3] == 12           # steps
        assert captured_args[4] == 7.5          # ss_guidance
        assert captured_args[5] == 7.5          # slat_guidance
        assert captured_args[6] == 1.0          # tex_guidance
        assert captured_args[7] == 5000          # decimation_target
        assert captured_args[8] == 2048         # texture_size
