"""assets/glb 디렉터리의 GLB를 일괄 최적화/리깅한다."""

from __future__ import annotations

import logging
import os
import shutil
import subprocess
import sys
from pathlib import Path

LOGGER = logging.getLogger("batch_optimize")
BLENDER_CANDIDATE_VERSIONS = ("4.4", "4.3", "4.2", "4.1", "4.0")
DEFAULT_TARGET_FACES = 3000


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


def configure_stdio() -> None:
    """Windows 캡처 환경에서도 UTF-8 로그가 유지되도록 설정한다."""
    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            reconfigure(encoding="utf-8", errors="replace")


def configure_logging() -> None:
    """표준 출력으로 한국어 로그를 남긴다."""
    configure_stdio()
    logging.basicConfig(
        level=logging.INFO,
        format="[배치최적화] %(message)s",
        handlers=[logging.StreamHandler(sys.stdout)],
        force=True,
    )


def find_blender() -> str | None:
    """시스템에서 Blender 실행 파일을 찾는다."""
    configured_path = _resolve_blender_candidate(os.getenv("BLENDER_PATH"))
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


def has_valid_output(output_path: Path) -> bool:
    """출력 파일이 존재하고 비어 있지 않은지 확인한다."""
    return output_path.exists() and output_path.stat().st_size > 0


def run_batch() -> int:
    """assets/glb 아래 모든 GLB 파일을 순회 처리한다."""
    configure_logging()
    script_dir = Path(__file__).resolve().parent
    project_root = script_dir.parents[2]
    input_dir = project_root / "assets" / "glb"
    output_dir = project_root / "assets" / "rigged"
    optimize_script = script_dir / "optimize_and_rig_proximity.py"
    category = os.getenv("GARMENT_CATEGORY", "dress").strip() or "dress"

    if not optimize_script.exists():
        LOGGER.error("최적화 스크립트를 찾을 수 없습니다: %s", optimize_script)
        return 1

    blender = find_blender()
    if blender is None:
        LOGGER.error("Blender 4.0+ 실행 파일을 찾지 못했습니다.")
        return 1

    if not input_dir.exists():
        LOGGER.error("입력 디렉터리를 찾을 수 없습니다: %s", input_dir)
        return 1

    output_dir.mkdir(parents=True, exist_ok=True)
    glb_files = sorted(input_dir.glob("*.glb"))
    if not glb_files:
        LOGGER.warning("처리할 GLB 파일이 없습니다: %s", input_dir)
        return 0

    LOGGER.info("Blender 실행 파일: %s", blender)
    LOGGER.info("입력 파일 수: %d", len(glb_files))
    LOGGER.info("배치 카테고리: %s", category)

    succeeded = 0
    failed = 0

    for input_file in glb_files:
        output_file = output_dir / input_file.name
        command = [
            blender,
            "--background",
            "--python",
            str(optimize_script),
            "--",
            "--input",
            str(input_file),
            "--output",
            str(output_file),
            "--target-faces",
            str(DEFAULT_TARGET_FACES),
            "--category",
            category,
        ]

        LOGGER.info("처리를 시작합니다: %s", input_file.name)
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )

        if result.returncode == 0 and has_valid_output(output_file):
            succeeded += 1
            LOGGER.info("처리에 성공했습니다: %s", output_file)
            if result.stdout.strip():
                LOGGER.info("실행 로그:\n%s", result.stdout.strip())
        else:
            failed += 1
            LOGGER.error("처리에 실패했습니다: %s", input_file.name)
            if result.returncode == 0:
                LOGGER.error(
                    "Blender 실행은 끝났지만 유효한 출력 파일이 생성되지 않았습니다: %s",
                    output_file,
                )
            log_text = "\n".join(
                part for part in (result.stdout.strip(), result.stderr.strip()) if part
            )
            if log_text:
                LOGGER.error("오류 로그:\n%s", log_text)

    LOGGER.info("배치 작업이 끝났습니다. 성공=%d, 실패=%d", succeeded, failed)
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(run_batch())
