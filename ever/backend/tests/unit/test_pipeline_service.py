"""파이프라인 서비스 단위 테스트이다."""

from __future__ import annotations

import asyncio
import uuid
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.garment import Garment
from app.schemas.garment import PipelineStage
from app.services import pipeline as pipeline_service
from app.services import trellis as trellis_service


class _가짜_프로세스:
    def __init__(self, returncode: int | None = 0) -> None:
        self.returncode = returncode
        self.killed = False
        self.waited = False

    async def communicate(self) -> tuple[bytes, bytes]:
        return b"stdout", b"stderr"

    def kill(self) -> None:
        self.killed = True
        self.returncode = -9

    async def wait(self) -> None:
        self.waited = True


async def _의류를_생성한다(
    async_session: AsyncSession,
    status: str = PipelineStage.UPLOADED,
    category: str = "top",
) -> Garment:
    garment = Garment(
        name="파이프라인 의류",
        description="테스트용",
        brand_id=uuid.uuid4(),
        category=category,
        asset_status=status,
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


# ── 기존 테스트 ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_프로세스_출력을_결합한다(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    process = _가짜_프로세스(returncode=0)

    async def fake_create_subprocess_exec(*args: Any, **kwargs: Any) -> _가짜_프로세스:
        return process

    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_create_subprocess_exec)

    return_code, output = await pipeline_service._run_blender_pipeline(
        "blender", tmp_path / "input.glb", tmp_path / "output.glb"
    )

    assert return_code == 0
    assert output == "stdout\nstderr"


@pytest.mark.asyncio
async def test_프로세스_타임아웃_시_강제_종료한다(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    process = _가짜_프로세스(returncode=None)

    async def fake_create_subprocess_exec(*args: Any, **kwargs: Any) -> _가짜_프로세스:
        return process

    async def fake_wait_for(coroutine: Any, timeout: int) -> None:
        coroutine.close()
        raise asyncio.TimeoutError

    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_create_subprocess_exec)
    monkeypatch.setattr(asyncio, "wait_for", fake_wait_for)

    with pytest.raises(asyncio.TimeoutError):
        await pipeline_service._run_blender_pipeline(
            "blender", tmp_path / "input.glb", tmp_path / "output.glb"
        )

    assert process.killed is True
    assert process.waited is True


@pytest.mark.asyncio
async def test_입력_GLB_누락_시_실패_상태로_업데이트한다(
    async_session: AsyncSession,
) -> None:
    garment = await _의류를_생성한다(async_session)

    with pytest.raises(FileNotFoundError):
        await pipeline_service.run_asset_pipeline(
            str(garment.id), Path("missing.glb").resolve()
        )

    refreshed = await async_session.get(Garment, garment.id)

    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FAILED
    assert "입력 GLB를 찾을 수 없습니다" in (refreshed.asset_error_message or "")


@pytest.mark.asyncio
async def test_Blender_미설치_시_fallback_상태를_반환한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: None)

    result_path = await pipeline_service.run_asset_pipeline(str(garment.id), input_path)
    refreshed = await async_session.get(Garment, garment.id)

    assert result_path == input_path
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FALLBACK
    assert refreshed.model_url == f"/static/glb/{input_path.name}"


@pytest.mark.asyncio
async def test_Blender_성공과_실패_분기를_처리한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    script_path = tmp_path / "blender.py"
    script_path.write_text("pass", encoding="utf-8")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: "blender")
    monkeypatch.setattr(pipeline_service, "BLENDER_SCRIPT", script_path)

    async def run_case(
        fake_runner: Any, pattern: str, expected_stage: PipelineStage
    ) -> None:
        garment = await _의류를_생성한다(async_session)
        input_path = tmp_path / f"{garment.id}.glb"
        input_path.write_bytes(b"glb")
        monkeypatch.setattr(pipeline_service, "_run_blender_pipeline", fake_runner)
        if expected_stage == PipelineStage.READY:
            result = await pipeline_service.run_asset_pipeline(
                str(garment.id), input_path
            )
            assert result.name == f"{garment.id}.glb"
        else:
            with pytest.raises(RuntimeError, match=pattern):
                await pipeline_service.run_asset_pipeline(str(garment.id), input_path)
        refreshed = await async_session.get(Garment, garment.id)
        assert refreshed is not None
        assert refreshed.asset_status == expected_stage

    async def fake_success(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        output_path.write_bytes(b"rigged")
        return 0, "성공"

    async def fake_timeout(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        raise asyncio.TimeoutError

    async def fake_oserror(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        raise OSError("실행 실패")

    async def fake_failure(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        return 1, "실패 로그"

    await run_case(fake_success, "", PipelineStage.READY)
    await run_case(
        fake_timeout,
        "Blender 리깅 시간이 초과되었습니다.",
        PipelineStage.RIGGING_FAILED,
    )
    await run_case(
        fake_oserror,
        "Blender 실행 중 오류가 발생했습니다",
        PipelineStage.RIGGING_FAILED,
    )
    await run_case(fake_failure, "실패 로그", PipelineStage.RIGGING_FAILED)


# ── 카테고리 / target_faces 파라미터 전달 테스트 ──────────────────


@pytest.mark.asyncio
async def test_카테고리_파라미터가_Blender_커맨드에_전달된다(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """_run_blender_pipeline이 category와 target_faces를 커맨드에 포함하는지 검증한다."""
    captured_args: list[str] = []
    process = _가짜_프로세스(returncode=0)

    async def fake_create_subprocess_exec(*args: Any, **kwargs: Any) -> _가짜_프로세스:
        captured_args.extend(str(a) for a in args)
        return process

    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_create_subprocess_exec)

    await pipeline_service._run_blender_pipeline(
        "blender",
        tmp_path / "input.glb",
        tmp_path / "output.glb",
        category="bottom",
        target_faces=8000,
    )

    assert "--category" in captured_args
    category_idx = captured_args.index("--category")
    assert captured_args[category_idx + 1] == "bottom"

    assert "--target-faces" in captured_args
    faces_idx = captured_args.index("--target-faces")
    assert captured_args[faces_idx + 1] == "8000"


@pytest.mark.asyncio
async def test_run_asset_pipeline에_category가_전달된다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """run_asset_pipeline 호출 시 category 파라미터가 _run_blender_pipeline까지 전달되는지 검증한다."""
    garment = await _의류를_생성한다(async_session, category="dress")
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")

    script_path = tmp_path / "blender.py"
    script_path.write_text("pass", encoding="utf-8")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: "blender")
    monkeypatch.setattr(pipeline_service, "BLENDER_SCRIPT", script_path)

    # _run_blender_pipeline 호출 시 전달된 keyword 인자를 기록한다
    captured_kwargs: list[dict[str, Any]] = []

    async def fake_blender(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        captured_kwargs.append({"category": category, "target_faces": target_faces})
        output_path.write_bytes(b"rigged")
        return 0, "성공"

    monkeypatch.setattr(pipeline_service, "_run_blender_pipeline", fake_blender)

    await pipeline_service.run_asset_pipeline(
        str(garment.id), input_path, category="dress"
    )

    assert len(captured_kwargs) == 1
    assert captured_kwargs[0]["category"] == "dress"


# ── 재시도 로직 테스트 ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_재시도_시_target_faces가_감소한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """실패 후 재시도할 때 target_faces가 face_reduction 비율로 감소하는지 검증한다."""
    script_path = tmp_path / "blender.py"
    script_path.write_text("pass", encoding="utf-8")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: "blender")
    monkeypatch.setattr(pipeline_service, "BLENDER_SCRIPT", script_path)

    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")

    # 호출된 target_faces 기록
    recorded_faces: list[int] = []
    call_count = 0

    async def fake_runner(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        nonlocal call_count
        recorded_faces.append(target_faces)
        call_count += 1
        if call_count < 3:
            # 처음 2번은 실패한다
            return 1, "실패"
        # 3번째에 성공한다
        output_path.write_bytes(b"rigged")
        return 0, "성공"

    monkeypatch.setattr(pipeline_service, "_run_blender_pipeline", fake_runner)

    result = await pipeline_service.run_asset_pipeline(
        str(garment.id), input_path, category="top"
    )

    assert result.exists()
    assert call_count == 3
    # target_faces가 매 재시도마다 줄어야 한다 (5000 → 3500 → 2450)
    initial_faces = pipeline_service.TARGET_FACE_COUNT
    assert recorded_faces[0] == initial_faces
    assert recorded_faces[1] < recorded_faces[0]
    assert recorded_faces[2] < recorded_faces[1]

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.READY


@pytest.mark.asyncio
async def test_타임아웃_재시도_시_target_faces가_감소한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TimeoutError 발생 시에도 target_faces를 줄여 재시도하는지 검증한다."""
    script_path = tmp_path / "blender.py"
    script_path.write_text("pass", encoding="utf-8")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: "blender")
    monkeypatch.setattr(pipeline_service, "BLENDER_SCRIPT", script_path)

    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")

    recorded_faces: list[int] = []
    call_count = 0

    async def fake_타임아웃_후_성공(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        nonlocal call_count
        call_count += 1
        recorded_faces.append(target_faces)
        if call_count == 1:
            raise asyncio.TimeoutError
        # 2회차에 성공한다
        output_path.write_bytes(b"rigged")
        return 0, "성공"

    monkeypatch.setattr(
        pipeline_service, "_run_blender_pipeline", fake_타임아웃_후_성공
    )

    result = await pipeline_service.run_asset_pipeline(
        str(garment.id), input_path, category="top"
    )

    assert call_count == 2
    initial_faces = pipeline_service.TARGET_FACE_COUNT
    assert recorded_faces[0] == initial_faces
    assert recorded_faces[1] == int(initial_faces * 0.7)

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.READY


@pytest.mark.asyncio
async def test_OSError_재시도_시_target_faces가_감소한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """OSError 발생 시에도 target_faces를 줄여 재시도하는지 검증한다."""
    script_path = tmp_path / "blender.py"
    script_path.write_text("pass", encoding="utf-8")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: "blender")
    monkeypatch.setattr(pipeline_service, "BLENDER_SCRIPT", script_path)

    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")

    recorded_faces: list[int] = []
    call_count = 0

    async def fake_OSError_후_성공(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        nonlocal call_count
        call_count += 1
        recorded_faces.append(target_faces)
        if call_count == 1:
            raise OSError("Blender 실행 불가")
        output_path.write_bytes(b"rigged")
        return 0, "성공"

    monkeypatch.setattr(pipeline_service, "_run_blender_pipeline", fake_OSError_후_성공)

    result = await pipeline_service.run_asset_pipeline(
        str(garment.id), input_path, category="top"
    )

    assert call_count == 2
    initial_faces = pipeline_service.TARGET_FACE_COUNT
    assert recorded_faces[0] == initial_faces
    assert recorded_faces[1] == int(initial_faces * 0.7)

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.READY


@pytest.mark.asyncio
async def test_모든_재시도_소진_시_최종_실패한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """max_retries 횟수를 모두 소진하면 RIGGING_FAILED로 전환된다."""
    script_path = tmp_path / "blender.py"
    script_path.write_text("pass", encoding="utf-8")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: "blender")
    monkeypatch.setattr(pipeline_service, "BLENDER_SCRIPT", script_path)

    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")

    call_count = 0

    async def always_fail(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        nonlocal call_count
        call_count += 1
        return 1, "항상 실패"

    monkeypatch.setattr(pipeline_service, "_run_blender_pipeline", always_fail)

    with pytest.raises(RuntimeError, match="항상 실패"):
        await pipeline_service.run_asset_pipeline(str(garment.id), input_path)

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FAILED
    # 설정의 rigging_max_retries(기본 3)만큼 시도했는지 확인한다
    assert call_count == 3


@pytest.mark.asyncio
async def test_혼합_오류_유형_재시도_시_target_faces가_계속_감소한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TimeoutError, OSError, returncode!=0이 섞여도 매번 target_faces가 감소한다."""
    script_path = tmp_path / "blender.py"
    script_path.write_text("pass", encoding="utf-8")
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: "blender")
    monkeypatch.setattr(pipeline_service, "BLENDER_SCRIPT", script_path)

    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")

    recorded_faces: list[int] = []
    call_count = 0

    async def fake_혼합_오류(
        blender_path: str,
        source_path: Path,
        output_path: Path,
        category: str = "dress",
        target_faces: int = 5000,
    ) -> tuple[int, str]:
        nonlocal call_count
        call_count += 1
        recorded_faces.append(target_faces)
        if call_count == 1:
            raise asyncio.TimeoutError
        if call_count == 2:
            raise OSError("실행 오류")
        # 3회차에 성공한다
        output_path.write_bytes(b"rigged")
        return 0, "성공"

    monkeypatch.setattr(pipeline_service, "_run_blender_pipeline", fake_혼합_오류)

    result = await pipeline_service.run_asset_pipeline(
        str(garment.id), input_path, category="top"
    )

    assert call_count == 3
    # 매 시도마다 target_faces가 감소했는지 검증한다
    assert recorded_faces[0] > recorded_faces[1] > recorded_faces[2]

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.READY


# ── 동시성 제어 테스트 ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_동일_garment에_대한_동시실행이_직렬화된다() -> None:
    """동일 garment_id에 대한 get_garment_lock이 같은 Lock을 반환하는지 검증한다."""
    garment_id = uuid.uuid4()
    pipeline_service._garment_locks.clear()

    lock1 = await pipeline_service.get_garment_lock(garment_id)
    lock2 = await pipeline_service.get_garment_lock(garment_id)
    assert lock1 is lock2

    # 다른 garment_id는 별개 Lock이다
    other_id = uuid.uuid4()
    lock3 = await pipeline_service.get_garment_lock(other_id)
    assert lock1 is not lock3


@pytest.mark.asyncio
async def test_의류_락이_중복_실행_순서를_보장한다() -> None:
    """동일 garment에 대해 락이 잡혀 있으면 두 번째 호출이 대기한다."""
    garment_id = uuid.uuid4()
    pipeline_service._garment_locks.clear()

    lock = await pipeline_service.get_garment_lock(garment_id)

    # 첫 번째 코루틴이 락을 획득하고, 두 번째는 대기하는 순서를 확인한다
    execution_order: list[str] = []

    async def first_task() -> None:
        async with lock:
            execution_order.append("first_start")
            await asyncio.sleep(0.05)
            execution_order.append("first_end")

    async def second_task() -> None:
        # first_task가 락을 획득할 시간을 준다
        await asyncio.sleep(0.01)
        async with lock:
            execution_order.append("second_start")
            execution_order.append("second_end")

    await asyncio.gather(first_task(), second_task())

    # 첫 번째 태스크가 완료된 뒤에야 두 번째 태스크가 시작된다
    assert execution_order == [
        "first_start",
        "first_end",
        "second_start",
        "second_end",
    ]


@pytest.mark.asyncio
async def test_run_full_pipeline이_락을_획득한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """run_full_pipeline 실행 중 해당 garment의 락이 잡혀 있는지 확인한다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"glb")

    pipeline_service._garment_locks.clear()

    # TRELLIS 미설정 — 입력 GLB가 이미 존재하므로 copy_sample_glb를 건너뛴다
    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: False)
    # Blender 미설치 → fallback 경로
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: None)

    # run_asset_pipeline 실행 중 락 상태를 확인한다
    lock_was_held = False
    original_run_asset = pipeline_service.run_asset_pipeline

    async def instrumented_run_asset(
        garment_id: str,
        glb_path: Path,
        category: str = "dress",
    ) -> Path:
        nonlocal lock_was_held
        garment_uuid = uuid.UUID(garment_id)
        lock = await pipeline_service.get_garment_lock(garment_uuid)
        lock_was_held = lock.locked()
        return await original_run_asset(garment_id, glb_path, category=category)

    monkeypatch.setattr(pipeline_service, "run_asset_pipeline", instrumented_run_asset)

    await pipeline_service.run_full_pipeline(
        str(garment.id), input_path, category="top"
    )

    assert lock_was_held is True


# ── TRELLIS 통합 파이프라인 테스트 ──────────────────────────────


@pytest.mark.asyncio
async def test_TRELLIS_사용_가능_시_전체_파이프라인이_실행된다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS가 설정되어 있고 이미지가 주어지면 TRELLIS → 리깅 순서로 실행된다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    image_path = tmp_path / "garment.png"
    image_path.write_bytes(b"fake_image_data")

    pipeline_service._garment_locks.clear()

    # TRELLIS가 사용 가능하도록 설정한다
    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: True)

    # TRELLIS 파이프라인 성공을 모킹한다
    trellis_called = False

    async def fake_run_trellis_pipeline(
        garment_id: uuid.UUID,
        img_path: Path,
        output_glb_path: Path,
    ) -> bool:
        nonlocal trellis_called
        trellis_called = True
        output_glb_path.write_bytes(b"trellis_glb")
        return True

    monkeypatch.setattr(
        trellis_service, "run_trellis_pipeline", fake_run_trellis_pipeline
    )

    # 리깅은 Blender 미설치 fallback으로 처리한다
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: None)

    result_path = await pipeline_service.run_full_pipeline(
        str(garment.id),
        input_path,
        category="top",
        image_path=image_path,
    )

    # TRELLIS가 호출되었는지 확인한다
    assert trellis_called is True

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    # Blender가 없으므로 fallback 상태이다
    assert refreshed.asset_status == PipelineStage.RIGGING_FALLBACK


@pytest.mark.asyncio
async def test_TRELLIS_실패_시_파이프라인이_중단된다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS 3D 변환이 실패하면 RIGGING_FAILED 상태가 되고 RuntimeError가 발생한다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    image_path = tmp_path / "garment.png"
    image_path.write_bytes(b"fake_image_data")

    pipeline_service._garment_locks.clear()

    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: True)

    # 재시도 백오프를 0초로 설정하여 테스트 속도 향상
    from app.core.config import get_settings

    original_settings = get_settings()
    monkeypatch.setattr(original_settings, "trellis_retry_backoff_base_seconds", 0)

    async def fake_run_trellis_실패(
        garment_id: uuid.UUID,
        img_path: Path,
        output_glb_path: Path,
    ) -> bool:
        return False

    monkeypatch.setattr(trellis_service, "run_trellis_pipeline", fake_run_trellis_실패)

    with pytest.raises(RuntimeError, match="TRELLIS 3D 변환이.*실패했습니다"):
        await pipeline_service.run_full_pipeline(
            str(garment.id),
            input_path,
            category="top",
            image_path=image_path,
        )

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FAILED


@pytest.mark.asyncio
async def test_TRELLIS_미설정_시_샘플_GLB를_복사하고_리깅한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS가 미설정이면 샘플 GLB를 복사한 뒤 리깅 파이프라인만 실행한다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"

    pipeline_service._garment_locks.clear()

    # TRELLIS 미설정 모킹
    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: False)

    # 샘플 GLB 복사 모킹
    copy_called = False

    async def fake_copy(output_path: Path) -> bool:
        nonlocal copy_called
        copy_called = True
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(b"sample_glb")
        return True

    monkeypatch.setattr(trellis_service, "copy_sample_glb", fake_copy)

    # 리깅 파이프라인 모킹 (Blender 미설치 fallback)
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: None)

    result = await pipeline_service.run_full_pipeline(
        str(garment.id), input_path, category="top"
    )

    assert copy_called is True
    assert result == input_path

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FALLBACK


@pytest.mark.asyncio
async def test_TRELLIS_미설정_시_샘플_복사_실패하면_에러가_발생한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS 미설정 상태에서 샘플 GLB 복사마저 실패하면 RuntimeError가 발생한다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"

    pipeline_service._garment_locks.clear()

    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: False)

    async def fake_copy_실패(output_path: Path) -> bool:
        return False

    monkeypatch.setattr(trellis_service, "copy_sample_glb", fake_copy_실패)

    with pytest.raises(RuntimeError, match="샘플 GLB 복사에 실패했습니다"):
        await pipeline_service.run_full_pipeline(
            str(garment.id),
            input_path,
            category="top",
        )

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FAILED


@pytest.mark.asyncio
async def test_TRELLIS_미설정이고_입력_GLB가_이미_존재하면_샘플_복사를_건너뛴다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS 미설정이지만 입력 GLB가 이미 존재하면 copy_sample_glb를 호출하지 않는다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    input_path.write_bytes(b"existing_glb")

    pipeline_service._garment_locks.clear()

    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: False)

    copy_called = False

    async def fake_copy_sample_glb(output_path: Path) -> bool:
        nonlocal copy_called
        copy_called = True
        return True

    monkeypatch.setattr(trellis_service, "copy_sample_glb", fake_copy_sample_glb)
    monkeypatch.setattr(pipeline_service, "find_blender", lambda: None)

    await pipeline_service.run_full_pipeline(
        str(garment.id),
        input_path,
        category="top",
    )

    # 입력 파일이 이미 존재하므로 copy_sample_glb가 호출되지 않는다
    assert copy_called is False


# ── 백그라운드 스캐너 테스트 ──────────────────────────────────────


@pytest.mark.asyncio
async def test_스캐너가_대기_상태_의류를_발견하여_파이프라인을_시작한다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """_scan_and_rig_pending_garments가 TRELLIS_COMPLETE 상태 의류를 발견하고 파이프라인을 시작한다."""
    garment = Garment(
        name="스캐너 테스트 의류",
        description="테스트용",
        brand_id=uuid.uuid4(),
        category="top",
        asset_status=PipelineStage.TRELLIS_COMPLETE,
    )
    async_session.add(garment)
    await async_session.flush()
    input_path = pipeline_service.build_input_glb_path(str(garment.id))
    input_path.write_bytes(b"glb")

    pipeline_service._garment_locks.clear()

    # start_asset_pipeline 호출을 가로채어 기록한다
    started_garment_ids: list[str] = []

    def fake_start_asset_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
    ) -> asyncio.Task[Path]:
        started_garment_ids.append(garment_id)

        async def _noop() -> Path:
            return input_glb_path

        return asyncio.create_task(_noop())

    monkeypatch.setattr(
        pipeline_service, "start_asset_pipeline", fake_start_asset_pipeline
    )

    await pipeline_service._scan_and_rig_pending_garments()

    assert str(garment.id) in started_garment_ids


@pytest.mark.asyncio
async def test_스캐너가_RIGGING_PENDING_상태_의류도_발견한다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """_scan_and_rig_pending_garments가 RIGGING_PENDING 상태 의류도 처리 대상으로 인식한다."""
    garment = Garment(
        name="리깅 대기 의류",
        description="테스트용",
        brand_id=uuid.uuid4(),
        category="bottom",
        asset_status=PipelineStage.RIGGING_PENDING,
    )
    async_session.add(garment)
    await async_session.flush()
    input_path = pipeline_service.build_input_glb_path(str(garment.id))
    input_path.write_bytes(b"glb")

    pipeline_service._garment_locks.clear()

    started_garment_ids: list[str] = []

    def fake_start_asset_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
    ) -> asyncio.Task[Path]:
        started_garment_ids.append(garment_id)

        async def _noop() -> Path:
            return input_glb_path

        return asyncio.create_task(_noop())

    monkeypatch.setattr(
        pipeline_service, "start_asset_pipeline", fake_start_asset_pipeline
    )

    await pipeline_service._scan_and_rig_pending_garments()

    assert str(garment.id) in started_garment_ids


@pytest.mark.asyncio
async def test_스캐너가_UPLOADED_상태_원본_GLB도_처리한다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """_scan_and_rig_pending_garments가 uploaded 상태의 원본 GLB도 자동 복구해야 한다."""
    garment = Garment(
        name="원본 GLB 의류",
        description="테스트용",
        brand_id=uuid.uuid4(),
        category="top",
        asset_status=PipelineStage.UPLOADED,
        model_url="/static/glb/dummy.glb",
    )
    async_session.add(garment)
    await async_session.flush()
    input_path = pipeline_service.build_input_glb_path(str(garment.id))
    monkeypatch.setattr(
        pipeline_service,
        "_resolve_pipeline_input_path",
        lambda garment_id, model_url: asyncio.sleep(0, result=input_path),
    )

    started_garment_ids: list[str] = []

    def fake_start_asset_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
    ) -> asyncio.Task[Path]:
        started_garment_ids.append(garment_id)

        async def _noop() -> Path:
            return input_glb_path

        return asyncio.create_task(_noop())

    monkeypatch.setattr(
        pipeline_service, "start_asset_pipeline", fake_start_asset_pipeline
    )

    await pipeline_service._scan_and_rig_pending_garments()

    assert str(garment.id) in started_garment_ids


@pytest.mark.asyncio
async def test_스캐너가_이미_실행_중인_의류를_건너뛴다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """파이프라인이 이미 실행 중인(락이 잡힌) 의류는 스캔 시 건너뛴다."""
    garment = Garment(
        name="실행 중 의류",
        description="테스트용",
        brand_id=uuid.uuid4(),
        category="top",
        asset_status=PipelineStage.TRELLIS_COMPLETE,
    )
    async_session.add(garment)
    await async_session.flush()
    input_path = pipeline_service.build_input_glb_path(str(garment.id))
    input_path.write_bytes(b"glb")

    pipeline_service._garment_locks.clear()

    # 해당 garment의 락을 미리 획득한다
    lock = await pipeline_service.get_garment_lock(garment.id)
    await lock.acquire()

    started_garment_ids: list[str] = []

    def fake_start_asset_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
    ) -> asyncio.Task[Path]:
        started_garment_ids.append(garment_id)

        async def _noop() -> Path:
            return input_glb_path

        return asyncio.create_task(_noop())

    monkeypatch.setattr(
        pipeline_service, "start_asset_pipeline", fake_start_asset_pipeline
    )

    try:
        await pipeline_service._scan_and_rig_pending_garments()
    finally:
        lock.release()

    # 락이 잡혀 있었으므로 파이프라인이 시작되지 않았어야 한다
    assert str(garment.id) not in started_garment_ids


@pytest.mark.asyncio
async def test_스캐너가_READY_상태_의류를_무시한다(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """READY 상태인 의류는 스캐너가 처리 대상에서 제외한다."""
    garment = Garment(
        name="완료된 의류",
        description="테스트용",
        brand_id=uuid.uuid4(),
        category="top",
        asset_status=PipelineStage.READY,
    )
    async_session.add(garment)
    await async_session.flush()

    pipeline_service._garment_locks.clear()

    started_garment_ids: list[str] = []

    def fake_start_asset_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
    ) -> asyncio.Task[Path]:
        started_garment_ids.append(garment_id)

        async def _noop() -> Path:
            return input_glb_path

        return asyncio.create_task(_noop())

    monkeypatch.setattr(
        pipeline_service, "start_asset_pipeline", fake_start_asset_pipeline
    )

    await pipeline_service._scan_and_rig_pending_garments()

    # READY 상태인 의류에 대해 파이프라인이 시작되지 않았어야 한다
    assert str(garment.id) not in started_garment_ids


@pytest.mark.asyncio
async def test_스캐너가_READY_상태_레거시_원본_GLB를_복구한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """READY로 잘못 표기된 `/static/garments` 원본 GLB도 다시 파이프라인에 태워야 한다."""
    pipeline_service._garment_locks.clear()

    garment = Garment(
        name="레거시 원본 의류",
        description="테스트용",
        brand_id=uuid.uuid4(),
        category="top",
        asset_status=PipelineStage.READY,
        model_url=f"/static/garments/{uuid.uuid4()}/legacy.glb",
    )
    async_session.add(garment)
    await async_session.flush()

    legacy_path = tmp_path / "legacy.glb"
    legacy_path.write_bytes(b"glb")
    monkeypatch.setattr(
        pipeline_service,
        "resolve_mesh_path",
        lambda model_url: legacy_path,
    )

    started_paths: list[Path] = []

    def fake_start_asset_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
    ) -> asyncio.Task[Path]:
        started_paths.append(input_glb_path)

        async def _noop() -> Path:
            return input_glb_path

        return asyncio.create_task(_noop())

    monkeypatch.setattr(
        pipeline_service, "start_asset_pipeline", fake_start_asset_pipeline
    )

    # 다른 의류(UPLOADED 등)에 대한 maybe_trigger_pipeline 호출을 무시한다
    async def fake_maybe_trigger(gid: uuid.UUID) -> bool:
        return False

    monkeypatch.setattr(pipeline_service, "maybe_trigger_pipeline", fake_maybe_trigger)

    await pipeline_service._scan_and_rig_pending_garments()

    assert started_paths == [pipeline_service.build_input_glb_path(str(garment.id))]


@pytest.mark.asyncio
async def test_백그라운드_스캐너_시작과_중지() -> None:
    """start_background_scanner와 stop_background_scanner가 태스크를 관리한다."""
    # 기존 스캐너가 있으면 정리한다
    pipeline_service.stop_background_scanner()

    task = pipeline_service.start_background_scanner()
    assert task is not None
    assert not task.done()

    # 중복 시작 시 동일 태스크를 반환한다
    task2 = pipeline_service.start_background_scanner()
    assert task2 is task

    # 중지한다
    pipeline_service.stop_background_scanner()
    try:
        await task
    except asyncio.CancelledError:
        pass

    assert task.done()


# ── image-based pipeline TRELLIS not ready 테스트 (3-11) ──────────


@pytest.mark.asyncio
async def test_image_based_pipeline_trellis_not_ready_fails(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS가 준비되지 않은 상태에서 image-based 파이프라인을 시작하면 RuntimeError가 발생한다.

    sample fallback이 아닌 명확한 실패여야 한다.
    """
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    front_path = tmp_path / "front.png"
    front_path.write_bytes(b"\x89PNG_FRONT")

    pipeline_service._garment_locks.clear()

    # TRELLIS 비활성화
    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: False)

    # sample fallback 호출이 되지 않아야 한다
    copy_called = False

    async def fake_copy(output_path: Path) -> bool:
        nonlocal copy_called
        copy_called = True
        return True

    monkeypatch.setattr(trellis_service, "copy_sample_glb", fake_copy)

    with pytest.raises(RuntimeError, match="TRELLIS 런타임이 준비되지 않아"):
        await pipeline_service.run_full_pipeline(
            str(garment.id),
            input_path,
            category="top",
            front_path=front_path,
        )

    # sample fallback이 호출되지 않았어야 한다
    assert copy_called is False

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FAILED


# ── flux configured 실패 시 no-fallback 테스트 (3-15) ──────────────


@pytest.mark.asyncio
async def test_flux_configured_failure_no_fallback(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """flux가 설정되어 있는데 convert_to_tpose가 실패하면 원본 폴백 없이 즉시 RIGGING_FAILED가 된다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    front_path = tmp_path / "front.png"
    front_path.write_bytes(b"\x89PNG_FRONT")

    pipeline_service._garment_locks.clear()

    # TRELLIS 사용 가능
    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: True)

    # flux_tpose를 configured로 설정
    monkeypatch.setattr(
        "app.services.flux_tpose.is_flux_tpose_configured",
        lambda: True,
    )

    # convert_to_tpose가 RuntimeError 발생
    async def fake_convert_to_tpose(front, back=None):
        raise RuntimeError("flux2-tpose 연결 실패")

    monkeypatch.setattr(
        "app.services.flux_tpose.convert_to_tpose",
        fake_convert_to_tpose,
    )

    with pytest.raises(RuntimeError, match="flux2-tpose 변환 실패"):
        await pipeline_service.run_full_pipeline(
            str(garment.id),
            input_path,
            category="top",
            front_path=front_path,
        )

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FAILED
