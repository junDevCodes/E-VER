"""바디 프리셋 조회 및 매칭 서비스를 제공한다."""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BODY_PRESET_ASSETS_DIR, BASE_DIR
from app.core.paths import resolve_asset_path
from app.models.body_preset import BodyPreset

logger = logging.getLogger(__name__)

# MHR 프리셋 생성 스크립트 경로
_GENERATE_SCRIPT = (
    BASE_DIR / "scripts" / "mhr" / "generate_presets.py"
)

# 프리셋 매칭에 사용할 측정값 가중치 (높을수록 중요)
_MATCH_WEIGHTS: dict[str, float] = {
    "chest_cm": 2.0,
    "waist_cm": 1.5,
    "hip_cm": 1.5,
    "shoulder_width_cm": 2.0,
    "height_cm": 1.0,
    "torso_length_cm": 0.8,
    "arm_length_cm": 0.5,
    "inseam_cm": 0.5,
    "neck_to_hip_cm": 0.5,
}


def resolve_preset_model_url(preset_id: str) -> str:
    """실제로 존재하는 바디 프리셋 에셋 URL을 반환한다.

    우선순위:
    1. body-presets 루트의 생성 GLB
    2. archive 하위의 대표 GLB
    3. 상세 리깅 fallback 아바타
    """
    candidate_urls = [
        f"/assets/body-presets/{preset_id}.glb",
        f"/assets/body-presets/archive/{preset_id}.glb",
    ]

    for url in candidate_urls:
        resolved_path = resolve_asset_path(url)
        if resolved_path is not None and resolved_path.exists():
            return url

    fallback_url = "/assets/body-presets/rigged_avatar.glb"
    fallback_path = resolve_asset_path(fallback_url)
    if fallback_path is not None and fallback_path.exists():
        logger.warning("프리셋 에셋을 찾지 못해 fallback 아바타를 사용합니다: %s", preset_id)
        return fallback_url

    return candidate_urls[0]


async def list_presets(
    db: AsyncSession,
    *,
    gender: str | None = None,
) -> list[BodyPreset]:
    """바디 프리셋 목록을 반환한다.

    gender가 지정되면 해당 성별만 필터링한다.
    """
    stmt = select(BodyPreset).order_by(BodyPreset.height_cm)
    if gender is not None:
        stmt = stmt.where(BodyPreset.base_gender == gender)
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_preset(
    db: AsyncSession,
    preset_id: uuid.UUID,
) -> BodyPreset | None:
    """프리셋 단건을 반환한다."""
    return await db.get(BodyPreset, preset_id)


async def get_preset_by_name(
    db: AsyncSession,
    preset_name: str,
) -> BodyPreset | None:
    """preset_id(문자열 이름)로 프리셋을 반환한다."""
    stmt = (
        select(BodyPreset)
        .where(BodyPreset.preset_id == preset_name)
        .limit(1)
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def find_best_match(
    db: AsyncSession,
    *,
    gender: str,
    height_cm: float | None = None,
    chest_cm: float | None = None,
    waist_cm: float | None = None,
    hip_cm: float | None = None,
    shoulder_width_cm: float | None = None,
) -> BodyPreset | None:
    """측정값에 가장 가까운 바디 프리셋을 반환한다.

    가중 유클리드 거리 기반으로 가장 유사한 프리셋을 찾는다.
    측정값이 전혀 없으면 기본 M 사이즈를 반환한다.
    """
    presets = await list_presets(db, gender=gender)
    if not presets:
        return None

    measurements = {
        "height_cm": height_cm,
        "chest_cm": chest_cm,
        "waist_cm": waist_cm,
        "hip_cm": hip_cm,
        "shoulder_width_cm": shoulder_width_cm,
    }

    # 유효한 측정값이 없으면 M 사이즈 기본 반환
    has_any = any(v is not None for v in measurements.values())
    if not has_any:
        for p in presets:
            if p.size_band == "M":
                return p
        return presets[len(presets) // 2]

    # 가중 유클리드 거리 계산
    best_preset = None
    best_distance = float("inf")

    for preset in presets:
        distance = 0.0
        weight_sum = 0.0

        for field, value in measurements.items():
            if value is None:
                continue

            preset_value = getattr(preset, field, None)
            if preset_value is None:
                continue

            weight = _MATCH_WEIGHTS.get(field, 1.0)
            diff = float(value) - float(preset_value)
            distance += weight * (diff ** 2)
            weight_sum += weight

        if weight_sum > 0:
            distance /= weight_sum

        if distance < best_distance:
            best_distance = distance
            best_preset = preset

    return best_preset


def check_presets_generated() -> dict[str, Any]:
    """프리셋 GLB 파일 생성 상태를 확인한다."""
    manifest_path = BODY_PRESET_ASSETS_DIR / "manifest.json"
    if not manifest_path.exists():
        return {
            "status": "not_generated",
            "message": "매니페스트가 없습니다. 프리셋 생성을 실행하세요.",
            "total": 0,
            "generated": 0,
            "missing": [],
        }

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    missing = [
        entry["preset_id"]
        for entry in manifest
        if not entry.get("glb_exists", False)
    ]

    return {
        "status": "ready" if not missing else "partial",
        "message": (
            "모든 프리셋이 준비되었습니다."
            if not missing
            else f"{len(missing)}개 프리셋이 누락되었습니다."
        ),
        "total": len(manifest),
        "generated": len(manifest) - len(missing),
        "missing": missing,
    }


async def trigger_preset_generation(
    *,
    force: bool = False,
    fallback_only: bool = False,
    use_cpu: bool = False,
) -> dict[str, Any]:
    """MHR 프리셋 생성 스크립트를 백그라운드에서 실행한다.

    Returns:
        실행 결과 딕셔너리 (status, message, output)
    """
    if not _GENERATE_SCRIPT.exists():
        return {
            "status": "error",
            "message": f"생성 스크립트를 찾을 수 없습니다: {_GENERATE_SCRIPT}",
        }

    command = [
        "python3",
        str(_GENERATE_SCRIPT),
    ]
    if force:
        command.append("--force")
    if fallback_only:
        command.append("--fallback-only")
    if use_cpu:
        command.append("--cpu")

    logger.info("바디 프리셋 생성 시작: %s", " ".join(command))

    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(
            process.communicate(),
            timeout=600,  # 10분 타임아웃
        )

        stdout_text = stdout.decode("utf-8", errors="replace").strip()
        stderr_text = stderr.decode("utf-8", errors="replace").strip()
        output = "\n".join(filter(None, [stdout_text, stderr_text]))

        if process.returncode == 0:
            logger.info("바디 프리셋 생성 완료")
            return {
                "status": "success",
                "message": "바디 프리셋 생성이 완료되었습니다.",
                "output": output,
            }

        logger.error("바디 프리셋 생성 실패 (exit=%d)", process.returncode)
        return {
            "status": "partial" if "폴백" in output else "error",
            "message": "바디 프리셋 생성 중 일부 또는 전체가 실패했습니다.",
            "output": output,
        }

    except asyncio.TimeoutError:
        logger.error("바디 프리셋 생성 타임아웃 (10분 초과)")
        return {
            "status": "error",
            "message": "바디 프리셋 생성이 10분 내에 완료되지 않았습니다.",
        }
    except Exception as exc:
        logger.exception("바디 프리셋 생성 중 오류 발생")
        return {
            "status": "error",
            "message": f"프리셋 생성 중 오류가 발생했습니다: {exc}",
        }


async def update_preset_model_urls(db: AsyncSession) -> int:
    """DB의 바디 프리셋 model_url을 실제 존재 에셋 경로로 갱신한다."""
    result = await db.execute(select(BodyPreset))
    presets = list(result.scalars().all())
    updated = 0

    for preset in presets:
        new_url = resolve_preset_model_url(preset.preset_id)
        if preset.model_url != new_url:
            preset.model_url = new_url
            updated += 1

    if updated > 0:
        await db.flush()
        logger.info("프리셋 model_url %d개 갱신", updated)

    return updated
