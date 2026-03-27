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


# ── 입력 누락 테스트 ──────────────────────────────────────────────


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


# ── TRELLIS 통합 파이프라인 테스트 ──────────────────────────────


@pytest.mark.asyncio
async def test_TRELLIS_사용_가능_시_전체_파이프라인이_실행된다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS가 설정되어 있고 이미지가 주어지면 TRELLIS -> 리깅 순서로 실행된다."""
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
        **kwargs,
    ) -> bool:
        nonlocal trellis_called
        trellis_called = True
        output_glb_path.write_bytes(b"trellis_glb")
        return True

    monkeypatch.setattr(
        trellis_service, "run_trellis_pipeline", fake_run_trellis_pipeline
    )

    # UniRig + Masking을 모킹하여 성공 경로로 진행
    from app.services import unirig as unirig_service
    from app.services import masking as masking_service

    monkeypatch.setattr(unirig_service, "is_unirig_available", lambda: True)
    monkeypatch.setattr(masking_service, "is_masking_available", lambda: True)

    async def fake_unirig(input_path, output_path):
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(b"rigged_glb")
        return True

    async def fake_masking(input_path, output_path):
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(b"masked_glb")
        return True

    monkeypatch.setattr(unirig_service, "run_unirig_pipeline", fake_unirig)
    monkeypatch.setattr(masking_service, "run_masking_pipeline", fake_masking)

    await pipeline_service.run_full_pipeline(
        str(garment.id),
        input_path,
        category="top",
        image_path=image_path,
    )

    # TRELLIS가 호출되었는지 확인한다
    assert trellis_called is True

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.READY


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
        **kwargs,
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


# ── image-based pipeline TRELLIS not ready 테스트 ──────────────


@pytest.mark.asyncio
async def test_image_based_pipeline_trellis_not_ready_fails(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """TRELLIS가 준비되지 않은 상태에서 image-based 파이프라인을 시작하면 RuntimeError가 발생한다."""
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f"{garment.id}.glb"
    front_path = tmp_path / "front.png"
    front_path.write_bytes(b"\x89PNG_FRONT")

    pipeline_service._garment_locks.clear()

    # TRELLIS 비활성화
    monkeypatch.setattr(trellis_service, "is_trellis_available", lambda: False)

    with pytest.raises(RuntimeError, match="TRELLIS 런타임이 준비되지 않아"):
        await pipeline_service.run_full_pipeline(
            str(garment.id),
            input_path,
            category="top",
            front_path=front_path,
        )

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_FAILED
