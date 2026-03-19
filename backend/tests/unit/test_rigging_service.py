"""리깅 서비스 단위 테스트이다."""

from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.services import rigging as rigging_service


class _가짜_프로세스:
    def __init__(self, returncode: int | None = 0) -> None:
        self.returncode = returncode
        self.killed = False
        self.waited = False

    async def communicate(self) -> tuple[bytes, bytes]:
        return b'success', b''

    def kill(self) -> None:
        self.killed = True
        self.returncode = -9

    async def wait(self) -> None:
        self.waited = True


@pytest.mark.asyncio
async def test_use_blender_비활성화_시_fallback_반환(tmp_path: Path) -> None:
    input_path = tmp_path / 'garment.glb'
    input_path.write_bytes(b'glb')

    result = await rigging_service.rig_garment(str(input_path), use_blender=False)

    assert result['status'] == 'fallback'
    assert 'Blender 사용이 비활성화' in result['message']


@pytest.mark.asyncio
async def test_Blender_미설치와_스크립트_누락을_구분한다(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    input_path = tmp_path / 'garment.glb'
    input_path.write_bytes(b'glb')

    monkeypatch.setattr(rigging_service, 'find_blender', lambda: None)
    fallback_result = await rigging_service.rig_garment(str(input_path))

    monkeypatch.setattr(rigging_service, 'find_blender', lambda: 'blender')
    monkeypatch.setattr(rigging_service, 'BLENDER_SCRIPT', tmp_path / 'missing.py')
    error_result = await rigging_service.rig_garment(str(input_path))

    assert fallback_result['status'] == 'fallback'
    assert 'Blender를 찾지 못해' in fallback_result['message']
    assert error_result['status'] == 'error'
    assert 'Blender 스크립트를 찾을 수 없습니다' in error_result['message']


@pytest.mark.asyncio
async def test_Blender_예외와_빈_출력은_fallback을_반환한다(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    input_path = tmp_path / 'garment.glb'
    input_path.write_bytes(b'glb')
    output_path = tmp_path / 'garment_rigged.glb'
    script_path = tmp_path / 'blender.py'
    script_path.write_text('pass', encoding='utf-8')
    monkeypatch.setattr(rigging_service, 'find_blender', lambda: 'blender')
    monkeypatch.setattr(rigging_service, 'BLENDER_SCRIPT', script_path)
    original_wait_for = asyncio.wait_for

    async def run_case(fake_create, expected_text: str) -> None:
        if output_path.exists():
            output_path.unlink()
        monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake_create)
        result = await rigging_service.rig_garment(str(input_path), str(output_path))
        assert result['status'] == 'fallback'
        assert expected_text in result['message']
        assert output_path.exists() is False

    async def create_timeout(*args, **kwargs) -> _가짜_프로세스:
        process = _가짜_프로세스(returncode=None)
        async def fake_wait_for(coroutine, timeout: int):
            coroutine.close()
            raise asyncio.TimeoutError
        monkeypatch.setattr(asyncio, 'wait_for', fake_wait_for)
        return process

    async def create_oserror(*args, **kwargs):
        raise OSError('실행 실패')

    async def create_empty(*args, **kwargs) -> _가짜_프로세스:
        monkeypatch.setattr(asyncio, 'wait_for', original_wait_for)
        return _가짜_프로세스(returncode=0)

    await run_case(create_timeout, 'Blender 리깅 시간이 초과되어')
    await run_case(create_oserror, 'Blender 실행 오류')
    await run_case(create_empty, '유효한 출력 GLB가 생성되지 않아')


@pytest.mark.asyncio
async def test_Blender_성공_시_success_반환(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    input_path = tmp_path / 'garment.glb'
    input_path.write_bytes(b'glb')
    output_path = tmp_path / 'garment_rigged.glb'
    script_path = tmp_path / 'blender.py'
    script_path.write_text('pass', encoding='utf-8')

    async def fake_create_subprocess_exec(*args, **kwargs) -> _가짜_프로세스:
        output_path.write_bytes(b'rigged')
        return _가짜_프로세스(returncode=0)

    monkeypatch.setattr(rigging_service, 'find_blender', lambda: 'blender')
    monkeypatch.setattr(rigging_service, 'BLENDER_SCRIPT', script_path)
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake_create_subprocess_exec)

    result = await rigging_service.rig_garment(str(input_path), str(output_path))

    assert result['status'] == 'success'
    assert result['output_path'] == str(output_path.resolve())
    assert result['message'] == 'success'


def test_find_blender와_헬퍼_함수가_기본_동작한다(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """which 우선순위와 경로 헬퍼 동작을 검증해야 한다."""
    output_path = tmp_path / 'output.glb'
    output_path.write_bytes(b'data')

    monkeypatch.setattr(
        rigging_service,
        'get_settings',
        lambda: SimpleNamespace(blender_path=''),
    )
    monkeypatch.setattr(rigging_service.shutil, 'which', lambda name: 'blender-exe')

    assert rigging_service.find_blender() == 'blender-exe'
    assert rigging_service._build_output_path(tmp_path / 'input.glb', None).name == 'input_rigged.glb'
    assert rigging_service._decode_output(b'out', b'err') == 'out\nerr'
    assert rigging_service._has_valid_output(output_path) is True
    rigging_service._remove_partial_output(output_path)
    assert output_path.exists() is False


def test_find_blender가_설정값과_WSL_경로를_우선_해석한다(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """BLENDER_PATH와 WSL 변환 경로를 순서대로 해석해야 한다."""
    configured_blender = tmp_path / 'configured-blender'
    configured_blender.write_text('', encoding='utf-8')

    monkeypatch.setattr(
        rigging_service,
        'get_settings',
        lambda: SimpleNamespace(blender_path=str(configured_blender)),
    )
    monkeypatch.setattr(rigging_service.shutil, 'which', lambda name: None)

    assert rigging_service.find_blender() == str(configured_blender)

    windows_path = 'C:/Program Files/Blender Foundation/Blender 4.4/blender.exe'
    monkeypatch.setattr(
        rigging_service,
        'get_settings',
        lambda: SimpleNamespace(blender_path=windows_path),
    )

    original_exists = rigging_service.Path.exists

    def fake_exists(path: Path) -> bool:
        if str(path) == '/mnt/c/Program Files/Blender Foundation/Blender 4.4/blender.exe':
            return True
        return original_exists(path)

    monkeypatch.setattr(rigging_service.Path, 'exists', fake_exists)

    assert (
        rigging_service.find_blender()
        == '/mnt/c/Program Files/Blender Foundation/Blender 4.4/blender.exe'
    )


@pytest.mark.asyncio
async def test_입력_GLB_누락과_실패_로그_시_에러_또는_fallback을_반환한다(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """입력 누락과 실패 로그를 각각 error, fallback으로 처리해야 한다."""
    missing_result = await rigging_service.rig_garment(str(tmp_path / 'missing.glb'))
    assert missing_result['status'] == 'error'

    input_path = tmp_path / 'garment.glb'
    input_path.write_bytes(b'glb')
    output_path = tmp_path / 'garment_rigged.glb'
    script_path = tmp_path / 'blender.py'
    script_path.write_text('pass', encoding='utf-8')

    class _실패_프로세스:
        returncode = 1

        async def communicate(self) -> tuple[bytes, bytes]:
            return b'', b'failure-log'

    async def fake_create_subprocess_exec(*args, **kwargs) -> _실패_프로세스:
        return _실패_프로세스()

    monkeypatch.setattr(rigging_service, 'find_blender', lambda: 'blender')
    monkeypatch.setattr(rigging_service, 'BLENDER_SCRIPT', script_path)
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', fake_create_subprocess_exec)

    failure_result = await rigging_service.rig_garment(str(input_path), str(output_path))

    assert failure_result['status'] == 'fallback'
    assert 'failure-log' in failure_result['message']
