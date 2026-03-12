"""파이프라인 서비스 단위 테스트이다."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.garment import Garment
from app.models.schemas import PipelineStage
from app.services import pipeline as pipeline_service


class _가짜_프로세스:
    def __init__(self, returncode: int | None = 0) -> None:
        self.returncode = returncode
        self.killed = False
        self.waited = False

    async def communicate(self) -> tuple[bytes, bytes]:
        return b'stdout', b'stderr'

    def kill(self) -> None:
        self.killed = True
        self.returncode = -9

    async def wait(self) -> None:
        self.waited = True


async def _의류를_생성한다(async_session: AsyncSession) -> Garment:
    garment = Garment(name='파이프라인 의류', description='테스트용', stage=PipelineStage.UPLOADED)
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest.mark.asyncio
async def test_프로세스_출력을_결합한다(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    process = _가짜_프로세스(returncode=0)

    async def fake_create_subprocess_exec(*args, **kwargs) -> _가짜_프로세스:
        return process

    monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake_create_subprocess_exec)

    return_code, output = await pipeline_service._run_blender_pipeline(
        'blender', tmp_path / 'input.glb', tmp_path / 'output.glb'
    )

    assert return_code == 0
    assert output == 'stdout\nstderr'


@pytest.mark.asyncio
async def test_프로세스_타임아웃_시_강제_종료한다(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    process = _가짜_프로세스(returncode=None)

    async def fake_create_subprocess_exec(*args, **kwargs) -> _가짜_프로세스:
        return process

    async def fake_wait_for(coroutine, timeout: int):
        raise asyncio.TimeoutError

    monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake_create_subprocess_exec)
    monkeypatch.setattr(asyncio, 'wait_for', fake_wait_for)

    with pytest.raises(asyncio.TimeoutError):
        await pipeline_service._run_blender_pipeline(
            'blender', tmp_path / 'input.glb', tmp_path / 'output.glb'
        )

    assert process.killed is True
    assert process.waited is True


@pytest.mark.asyncio
async def test_입력_GLB_누락_시_실패_상태로_업데이트한다(async_session: AsyncSession) -> None:
    garment = await _의류를_생성한다(async_session)

    with pytest.raises(FileNotFoundError):
        await pipeline_service.run_asset_pipeline(str(garment.id), Path('missing.glb').resolve())

    refreshed = await async_session.get(Garment, garment.id)

    assert refreshed is not None
    assert refreshed.stage == PipelineStage.RIGGING_FAILED
    assert '입력 GLB를 찾을 수 없습니다' in (refreshed.asset_error_message or '')


@pytest.mark.asyncio
async def test_Blender_미설치_시_fallback_상태를_반환한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    garment = await _의류를_생성한다(async_session)
    input_path = tmp_path / f'{garment.id}.glb'
    input_path.write_bytes(b'glb')
    monkeypatch.setattr(pipeline_service, 'find_blender', lambda: None)

    result_path = await pipeline_service.run_asset_pipeline(str(garment.id), input_path)
    refreshed = await async_session.get(Garment, garment.id)

    assert result_path == input_path
    assert refreshed is not None
    assert refreshed.stage == PipelineStage.RIGGING_FALLBACK
    assert refreshed.rigged_glb_url == f'/static/glb/{input_path.name}'


@pytest.mark.asyncio
async def test_Blender_성공과_실패_분기를_처리한다(
    async_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    script_path = tmp_path / 'blender.py'
    script_path.write_text('pass', encoding='utf-8')
    monkeypatch.setattr(pipeline_service, 'find_blender', lambda: 'blender')
    monkeypatch.setattr(pipeline_service, 'BLENDER_SCRIPT', script_path)

    async def run_case(fake_runner, pattern: str, expected_stage: PipelineStage) -> None:
        garment = await _의류를_생성한다(async_session)
        input_path = tmp_path / f'{garment.id}.glb'
        input_path.write_bytes(b'glb')
        monkeypatch.setattr(pipeline_service, '_run_blender_pipeline', fake_runner)
        if expected_stage == PipelineStage.READY:
            result = await pipeline_service.run_asset_pipeline(str(garment.id), input_path)
            assert result.name == f'{garment.id}.glb'
        else:
            with pytest.raises(RuntimeError, match=pattern):
                await pipeline_service.run_asset_pipeline(str(garment.id), input_path)
        refreshed = await async_session.get(Garment, garment.id)
        assert refreshed is not None
        assert refreshed.stage == expected_stage

    async def fake_success(blender_path: str, source_path: Path, output_path: Path) -> tuple[int, str]:
        output_path.write_bytes(b'rigged')
        return 0, '성공'

    async def fake_timeout(blender_path: str, source_path: Path, output_path: Path) -> tuple[int, str]:
        raise asyncio.TimeoutError

    async def fake_oserror(blender_path: str, source_path: Path, output_path: Path) -> tuple[int, str]:
        raise OSError('실행 실패')

    async def fake_failure(blender_path: str, source_path: Path, output_path: Path) -> tuple[int, str]:
        return 1, '실패 로그'

    await run_case(fake_success, '', PipelineStage.READY)
    await run_case(fake_timeout, 'Blender 리깅 시간이 초과되었습니다.', PipelineStage.RIGGING_FAILED)
    await run_case(fake_oserror, 'Blender 실행 중 오류가 발생했습니다', PipelineStage.RIGGING_FAILED)
    await run_case(fake_failure, '실패 로그', PipelineStage.RIGGING_FAILED)
