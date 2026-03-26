"""Blender 리깅 서비스와 브라우저 폴백 경로를 제공한다."""

from __future__ import annotations

import asyncio
import shutil
from pathlib import Path

from app.core.config import BASE_DIR, RIGGED_DIR, get_settings

BLENDER_SCRIPT = BASE_DIR / "scripts" / "blender" / "optimize_and_rig_proximity.py"
BLENDER_CANDIDATE_VERSIONS = ("4.4", "4.3", "4.2", "4.1", "4.0")
DEFAULT_TARGET_FACES = 5000


def _expand_blender_candidate_paths(candidate: str) -> list[Path]:
    """환경별 Blender 경로 표현을 실제 파일 경로 후보로 펼친다."""
    normalized = candidate.strip()
    if not normalized:
        return []

    candidates: list[Path] = [Path(normalized).expanduser()]
    if normalized.startswith("C:/"):
        windows_suffix = normalized.removeprefix("C:/")
        candidates.append(Path("/mnt/c") / windows_suffix)
        candidates.append(Path("/c") / windows_suffix)

    unique_candidates: list[Path] = []
    seen_paths: set[str] = set()
    for path in candidates:
        key = str(path)
        if key in seen_paths:
            continue
        unique_candidates.append(path)
        seen_paths.add(key)

    return unique_candidates


def _resolve_blender_candidate(candidate: str | None) -> str | None:
    """명령 이름 또는 파일 경로 후보를 실제 실행 가능한 Blender 경로로 해석한다."""
    if candidate is None:
        return None

    normalized = candidate.strip()
    if not normalized:
        return None

    executable = shutil.which(normalized)
    if executable:
        return executable

    for path in _expand_blender_candidate_paths(normalized):
        if path.exists():
            return str(path)

    return None


def find_blender() -> str | None:
    """시스템에서 Blender 실행 파일 경로를 찾는다."""
    settings = get_settings()
    configured_path = _resolve_blender_candidate(settings.blender_path)
    if configured_path:
        return configured_path

    blender_path = _resolve_blender_candidate("blender")
    if blender_path:
        return blender_path

    for version in BLENDER_CANDIDATE_VERSIONS:
        for candidate in (
            f"/mnt/c/Program Files/Blender Foundation/Blender {version}/blender.exe",
            f"/c/Program Files/Blender Foundation/Blender {version}/blender.exe",
            f"C:/Program Files/Blender Foundation/Blender {version}/blender.exe",
        ):
            resolved_path = _resolve_blender_candidate(candidate)
            if resolved_path:
                return resolved_path

    return None


def _build_output_path(input_path: Path, output_path: str | None) -> Path:
    """출력 경로를 정규화하고 기본값을 계산한다."""
    if output_path:
        return Path(output_path).expanduser().resolve()

    return (RIGGED_DIR / f"{input_path.stem}_rigged.glb").resolve()


def _decode_output(stdout: bytes, stderr: bytes) -> str:
    """Blender 실행 로그를 사람이 읽기 쉬운 문자열로 합친다."""
    stdout_text = stdout.decode("utf-8", errors="replace").strip()
    stderr_text = stderr.decode("utf-8", errors="replace").strip()

    if stdout_text and stderr_text:
        return chr(10).join((stdout_text, stderr_text))
    if stdout_text:
        return stdout_text
    return stderr_text


def _remove_partial_output(output_path: Path) -> None:
    """실패한 리깅 결과가 남아 있으면 제거한다."""
    if output_path.exists():
        output_path.unlink()


def _has_valid_output(output_path: Path) -> bool:
    """출력 파일이 존재하고 비어 있지 않은지 확인한다."""
    return output_path.exists() and output_path.stat().st_size > 0


def _fallback_response(reason: str) -> dict[str, str]:
    """브라우저 runtime skinning 폴백이 필요한 경우 응답을 구성한다."""
    return {
        "status": "fallback",
        "output_path": "",
        "message": (
            "서버 측 리깅 대신 브라우저 fallback 경로를 사용해야 합니다. "
            f"사유: {reason}"
        ),
    }


async def run_blender_rigging_once(
    input_path: Path,
    output_path: Path,
    *,
    category: str,
    target_faces: int,
    timeout_seconds: int = 600,
) -> tuple[bool, str]:
    """Blender 리깅을 1회 시도한다. 내부 에셋 랩용.

    Returns:
        (success, log_text)
    """
    blender = find_blender()
    if blender is None:
        return False, "Blender를 찾을 수 없습니다."

    if not BLENDER_SCRIPT.exists():
        return False, f"Blender 스크립트를 찾을 수 없습니다: {BLENDER_SCRIPT}"

    if not input_path.exists():
        return False, f"입력 GLB를 찾을 수 없습니다: {input_path}"

    output_path.parent.mkdir(parents=True, exist_ok=True)

    command = [
        blender,
        "--background",
        "--python",
        str(BLENDER_SCRIPT),
        "--",
        "--input",
        str(input_path),
        "--output",
        str(output_path),
        "--target-faces",
        str(target_faces),
        "--category",
        category,
    ]

    process: asyncio.subprocess.Process | None = None
    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(
            process.communicate(), timeout=timeout_seconds
        )
    except asyncio.TimeoutError:
        if process is not None and process.returncode is None:
            process.kill()
            await process.wait()
        _remove_partial_output(output_path)
        return False, "Blender 리깅 시간이 초과되었습니다."
    except OSError as error:
        _remove_partial_output(output_path)
        return False, f"Blender 실행 오류: {error}"

    log_text = _decode_output(stdout, stderr)

    if process.returncode == 0 and _has_valid_output(output_path):
        return True, log_text

    _remove_partial_output(output_path)
    return False, log_text or "Blender 리깅이 실패했습니다."


async def rig_garment(
    input_path: str,
    output_path: str | None = None,
    use_blender: bool = True,
    category: str = "dress",
) -> dict[str, str]:
    """Blender headless 최적화/리깅을 시도하고 필요 시 브라우저 폴백 상태를 반환한다."""
    source_path = Path(input_path).expanduser().resolve()
    if not source_path.exists():
        return {
            "status": "error",
            "output_path": "",
            "message": f"입력 GLB를 찾을 수 없습니다: {source_path}",
        }

    if not use_blender:
        return _fallback_response(
            "Blender 사용이 비활성화되어 frontend fallback을 사용합니다."
        )

    blender = find_blender()
    if blender is None:
        return _fallback_response("Blender를 찾지 못해 frontend fallback을 사용합니다.")

    if not BLENDER_SCRIPT.exists():
        return {
            "status": "error",
            "output_path": "",
            "message": f"Blender 스크립트를 찾을 수 없습니다: {BLENDER_SCRIPT}",
        }

    resolved_output_path = _build_output_path(source_path, output_path)
    resolved_output_path.parent.mkdir(parents=True, exist_ok=True)

    command = [
        blender,
        "--background",
        "--python",
        str(BLENDER_SCRIPT),
        "--",
        "--input",
        str(source_path),
        "--output",
        str(resolved_output_path),
        "--target-faces",
        str(get_settings().rigging_target_face_count),
        "--category",
        category,
    ]

    process: asyncio.subprocess.Process | None = None
    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=600)
    except asyncio.TimeoutError:
        if process is not None and process.returncode is None:
            process.kill()
            await process.wait()
        _remove_partial_output(resolved_output_path)
        return _fallback_response(
            "Blender 리깅 시간이 초과되어 frontend fallback을 사용합니다."
        )
    except OSError as error:
        _remove_partial_output(resolved_output_path)
        return _fallback_response(
            f"Blender 실행 오류로 frontend fallback을 사용합니다: {error}"
        )

    message = _decode_output(stdout, stderr)
    if process.returncode == 0 and _has_valid_output(resolved_output_path):
        return {
            "status": "success",
            "output_path": str(resolved_output_path),
            "message": message or "Blender 최적화 및 리깅이 완료되었습니다.",
        }

    if process.returncode == 0:
        _remove_partial_output(resolved_output_path)
        return _fallback_response(
            "Blender 실행은 끝났지만 유효한 출력 GLB가 생성되지 않아 frontend fallback을 사용합니다."
        )

    _remove_partial_output(resolved_output_path)
    return _fallback_response(
        message or "Blender 최적화/리깅 실행에 실패해 frontend fallback을 사용합니다."
    )
