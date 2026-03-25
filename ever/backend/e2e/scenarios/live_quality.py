"""LIVE 시나리오: 실제 Colab 서비스 품질 검증 (--live 모드 전용)."""

from __future__ import annotations

import os
import struct

from e2e.context import RunContext, ScenarioResult, ScenarioStatus
from e2e.registry import scenario


def _check_glb_header(path: str) -> tuple[bool, str]:
    """GLB 파일 헤더 유효성 검사. (magic, version, size)"""
    if not os.path.exists(path):
        return False, f"파일 없음: {path}"
    size = os.path.getsize(path)
    if size < 12:
        return False, f"파일 너무 작음: {size} bytes"
    with open(path, "rb") as f:
        magic = f.read(4)
        version, length = struct.unpack("<II", f.read(8))
    if magic != b"glTF":
        return False, f"magic 불일치: {magic}"
    if version != 2:
        return False, f"version: {version}"
    return True, f"GLB OK (version=2, declared_size={length}, actual={size})"


@scenario(
    id="LIVE-001",
    name="garment 실제 GLB 품질 검증",
    phase="P8",
    depends_on=["G3D-001"],
    tags=["live", "quality"],
)
def test_live_garment_quality(ctx: RunContext) -> ScenarioResult:
    """live 모드에서 생성된 garment GLB 품질 최소 기준 확인."""
    result = ScenarioResult(scenario_id="LIVE-001", status=ScenarioStatus.PASSED)

    if ctx.config.mode != "live":
        result.status = ScenarioStatus.SKIPPED
        result.message = "live 모드 전용"
        return result

    try:
        model_url = ctx.garment.model_url
        if not model_url:
            result.status = ScenarioStatus.BLOCKED
            result.message = "G3D-001에서 model_url 미생성"
            return result

        # URL → 파일 경로 변환 (assets_root 기준)
        # model_url: /static/rigged/xxx.glb → {assets_root}/rigged/xxx.glb
        rel = model_url.replace("/static/", "").lstrip("/")
        file_path = os.path.join(ctx.config.assets_root, rel)
        result.add_checkpoint(f"file: {file_path}")

        # 파일 존재 + 크기
        if not os.path.exists(file_path):
            result.status = ScenarioStatus.FAILED
            result.message = f"GLB 파일 없음: {file_path}"
            return result

        size = os.path.getsize(file_path)
        result.add_checkpoint(f"size: {size:,} bytes ({size // 1024} KB)")

        min_size = 50 * 1024  # 50KB
        if size < min_size:
            result.status = ScenarioStatus.FAILED
            result.message = f"GLB 너무 작음: {size} < {min_size}"
            return result

        # GLB 헤더
        ok, msg = _check_glb_header(file_path)
        result.add_checkpoint(msg)
        if not ok:
            result.status = ScenarioStatus.FAILED
            result.message = msg
            return result

        result.message = f"garment GLB 품질 통과 ({size // 1024} KB)"

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)

    return result


@scenario(
    id="LIVE-002",
    name="avatar 실제 GLB 품질 검증",
    phase="P8",
    depends_on=["AV-001"],
    tags=["live", "quality"],
)
def test_live_avatar_quality(ctx: RunContext) -> ScenarioResult:
    """live 모드에서 생성된 avatar GLB 품질 최소 기준 확인."""
    result = ScenarioResult(scenario_id="LIVE-002", status=ScenarioStatus.PASSED)

    if ctx.config.mode != "live":
        result.status = ScenarioStatus.SKIPPED
        result.message = "live 모드 전용"
        return result

    try:
        avatar_url = ctx.avatar.avatar_url
        if not avatar_url:
            result.status = ScenarioStatus.BLOCKED
            result.message = "AV-001에서 avatar_url 미생성"
            return result

        rel = avatar_url.replace("/static/", "").replace("/assets/", "").lstrip("/")
        file_path = os.path.join(ctx.config.assets_root, rel)
        result.add_checkpoint(f"file: {file_path}")

        if not os.path.exists(file_path):
            result.status = ScenarioStatus.FAILED
            result.message = f"avatar GLB 없음: {file_path}"
            return result

        size = os.path.getsize(file_path)
        result.add_checkpoint(f"size: {size:,} bytes ({size // 1024} KB)")

        min_size = 500 * 1024  # 500KB
        if size < min_size:
            result.status = ScenarioStatus.FAILED
            result.message = f"avatar GLB 너무 작음: {size} < {min_size}"
            return result

        ok, msg = _check_glb_header(file_path)
        result.add_checkpoint(msg)
        if not ok:
            result.status = ScenarioStatus.FAILED
            result.message = msg
            return result

        result.message = f"avatar GLB 품질 통과 ({size // 1024} KB)"

    except Exception as exc:
        result.status = ScenarioStatus.FAILED
        result.message = str(exc)

    return result
