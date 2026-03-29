"""카탈로그 고정모델 VTON 파이프라인 오케스트레이터.

업체가 의류 사진 + 사이즈 차트를 등록하면,
서버 고정 모델(남/여)에 옷을 입혀서 사이즈별 착장 이미지 + 리깅된 GLB를 생성한다.

흐름:
  1. 고정 모델 사진 + 의류 front 이미지 + 사이즈 차트 준비
  2. VTON /analyze → 사이즈별 프롬프트 생성
  3. 사이즈별 VTON /generate 병렬 → 착장 이미지
  4. 사이즈별 Trellis → UniRig → Masking 병렬 → 리깅된 GLB
  5. garment_generated_artifacts에 산출물 upsert
"""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import database
from app.core.config import (
    CATALOG_GENERATED_DIR,
    FIXED_MODEL_DIR,
    get_settings,
)
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.schemas.garment import AssetStatus
from app.services import garment as garment_service
from app.services import garment_generated_artifact as artifact_service
from app.services import pipeline_job as job_service
from app.services import vton_flux

logger = logging.getLogger(__name__)

_background_tasks: set[asyncio.Task] = set()


# ── 고정 모델 ────────────────────────────────────────────────────


def _resolve_fixed_model(gender: str) -> dict[str, Any]:
    """고정 모델 사진 경로 + 체형 정보를 반환한다."""
    settings = get_settings()
    if gender == "female":
        return {
            "image_path": FIXED_MODEL_DIR / settings.fixed_model_female_image,
            "height_cm": settings.fixed_model_female_height_cm,
            "weight_kg": settings.fixed_model_female_weight_kg,
            "gender": "female",
        }
    return {
        "image_path": FIXED_MODEL_DIR / settings.fixed_model_male_image,
        "height_cm": settings.fixed_model_male_height_cm,
        "weight_kg": settings.fixed_model_male_weight_kg,
        "gender": "male",
    }


# ── 헬퍼 ────────────────────────────────────────────────────────


def _build_garment_json_for_analyze(
    garment: Garment,
    sizes: list[GarmentSize],
) -> str:
    """VTON /analyze용 garment_json을 구성한다."""
    # notebook contract: sizes는 {size_name: {shoulder, chest, ...}} dict
    size_dict = {}
    for s in sizes:
        meas = {}
        if s.shoulder_width_cm:
            meas["shoulder"] = float(s.shoulder_width_cm)
        if s.chest_cm:
            meas["chest"] = float(s.chest_cm)
        if s.waist_cm:
            meas["waist"] = float(s.waist_cm)
        if s.total_length_cm:
            meas["length"] = float(s.total_length_cm)
        if s.sleeve_length_cm:
            meas["sleeve"] = float(s.sleeve_length_cm)
        if s.hip_cm:
            meas["hip"] = float(s.hip_cm)
        size_dict[s.size] = meas

    # category → notebook category_id 매핑
    cat_map = {
        "top": "shirts",
        "outer": "jacket",
        "dress": "dress",
        "bottom": "pants",
        "accessory": "vest",
    }
    category_id = cat_map.get(garment.category, "shirts")

    return json.dumps(
        {
            "category_id": category_id,
            "nickname": garment.name or "",
            "sizes": size_dict,
        }
    )


async def _get_front_image_path(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> Path | None:
    """garment front 이미지 경로를 반환한다 (read-only)."""
    from app.services.garment import get_front_image_path

    return await get_front_image_path(db, garment_id)


async def _get_garment_sizes(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> list[GarmentSize]:
    stmt = select(GarmentSize).where(GarmentSize.garment_id == garment_id)
    result = await db.execute(stmt)
    return list(result.scalars().all())


# ── pipeline_job 헬퍼 ────────────────────────────────────────────


async def _advance_job(job_id: uuid.UUID, stage: str, status: str) -> None:
    try:
        async with database.async_session_factory() as db:
            await job_service.advance_stage(
                db, job_id, stage=stage, stage_status=status
            )
            await db.commit()
    except Exception:
        logger.debug("job advance 실패: %s", job_id, exc_info=True)


async def _fail_job(job_id: uuid.UUID, error: str) -> None:
    try:
        async with database.async_session_factory() as db:
            await job_service.fail_job(db, job_id, error_detail=error)
            await db.commit()
    except Exception:
        logger.debug("job fail 실패: %s", job_id, exc_info=True)


async def _complete_job(job_id: uuid.UUID, output: dict | None = None) -> None:
    try:
        async with database.async_session_factory() as db:
            await job_service.complete_job(db, job_id, output_manifest=output)
            await db.commit()
    except Exception:
        logger.debug("job complete 실패: %s", job_id, exc_info=True)


# ── 헬스체크 ─────────────────────────────────────────────────────


async def _preflight_healthcheck(settings: Any, *, skip_vton: bool = False) -> None:
    """GPU 서비스 헬스체크. 실패하면 RuntimeError."""
    from app.services.colab_api import check_health

    failed_services = []
    for name, url, key in [
        ("VTON", settings.vton_flux_api_url, settings.vton_flux_api_key),
        ("Trellis", settings.trellis_api_url, settings.trellis_api_key),
        ("UniRig", settings.unirig_api_url, settings.unirig_api_key),
        ("Masking", settings.masking_api_url, settings.masking_api_key),
    ]:
        if skip_vton and name == "VTON":
            continue
        if not url:
            failed_services.append(f"{name} (URL 미설정)")
            continue
        try:
            await check_health(url, key, timeout_seconds=5)
        except Exception as e:
            failed_services.append(f"{name} ({e})")

    if failed_services:
        msg = "GPU 서비스 헬스체크 실패: " + ", ".join(failed_services)
        logger.error(msg)
        raise RuntimeError(msg)

    logger.info("헬스체크 통과: 모든 GPU 서비스 정상")


# ── 메인 오케스트레이터 ──────────────────────────────────────────


async def run_catalog_pipeline(
    garment_id: uuid.UUID,
    *,
    job_id: uuid.UUID | None = None,
    skip_vton: bool = False,
    size_image_paths: dict[str, Path] | None = None,
) -> uuid.UUID:
    """카탈로그 고정모델 파이프라인을 실행한다.

    Args:
        skip_vton: True면 VTON 단계를 건너뛰고 size_image_paths의 이미지로 바로 3D 생성.
        size_image_paths: skip_vton=True일 때, 사이즈명 → 이미지 경로 매핑.

    Returns:
        생성된 pipeline_job ID.
    """
    from app.services.masking import run_masking_pipeline
    from app.services.trellis import run_trellis_pipeline
    from app.services.unirig import run_unirig_pipeline

    settings = get_settings()

    try:
        # ── 0. 헬스체크 ──
        await _preflight_healthcheck(settings, skip_vton=skip_vton)

        logger.info("헬스체크 통과: 모든 GPU 서비스 정상")

        # ── 1. 준비 ──
        async with database.async_session_factory() as db:
            garment = await db.get(Garment, garment_id)
            if garment is None:
                raise ValueError(f"garment을 찾을 수 없습니다: {garment_id}")

            await garment_service.update_garment_stage(
                db,
                garment_id,
                AssetStatus.TRELLIS_PENDING,
                asset_error_message=None,
            )

            sizes = await _get_garment_sizes(db, garment_id)
            if not sizes:
                # 사이즈 없으면 기본 M/L/XL 자동 생성
                logger.info("사이즈 없음, 기본 M/L/XL 생성: garment=%s", garment_id)
                default_sizes = [
                    GarmentSize(
                        garment_id=garment_id,
                        size="M",
                        fit_type="regular",
                        shoulder_width_cm=49,
                        chest_cm=56,
                        total_length_cm=60,
                    ),
                    GarmentSize(
                        garment_id=garment_id,
                        size="L",
                        fit_type="regular",
                        shoulder_width_cm=51,
                        chest_cm=58,
                        total_length_cm=62,
                    ),
                    GarmentSize(
                        garment_id=garment_id,
                        size="XL",
                        fit_type="regular",
                        shoulder_width_cm=53,
                        chest_cm=60,
                        total_length_cm=64,
                    ),
                ]
                for s in default_sizes:
                    db.add(s)
                await db.flush()
                sizes = default_sizes

            front_path = await _get_front_image_path(db, garment_id)
            if front_path is None or not front_path.exists():
                raise ValueError("front 이미지가 없습니다.")

            gender = garment.fit_model_gender or "male"
            fixed_model = _resolve_fixed_model(gender)

            if not fixed_model["image_path"].exists():
                raise ValueError(
                    f"고정 모델 사진이 없습니다: {fixed_model['image_path']}"
                )

            if job_id is None:
                job = await job_service.create_job(
                    db,
                    subject_type="garment",
                    subject_id=garment_id,
                    pipeline_kind="catalog_fixed_model_vton",
                    current_stage="vton",
                    input_manifest={
                        "garment_id": str(garment_id),
                        "gender": gender,
                        "sizes": [s.size for s in sizes],
                    },
                )
                job_id = job.id
            await db.commit()

        work_dir = CATALOG_GENERATED_DIR / str(garment_id)
        work_dir.mkdir(parents=True, exist_ok=True)
        sem = asyncio.Semaphore(settings.catalog_size_concurrency)
        vton_paths: dict[uuid.UUID, tuple[GarmentSize, Path]] = {}
        recommended_size = None

        # 기존 VTON 산출물 확인 — 있으면 건너뜀
        existing_vton = {}
        for size in sizes:
            vton_file = work_dir / f"vton_{size.id}.jpg"
            if not vton_file.exists():
                vton_file = work_dir / str(size.id) / f"vton_{size.size}.jpg"
            if vton_file.exists() and vton_file.stat().st_size > 0:
                existing_vton[size.id] = (size, vton_file)

        if skip_vton and size_image_paths:
            # ── VTON 건너뛰기: 사전 제공된 이미지 사용 ──
            logger.info(
                "VTON 건너뛰기: %d sizes 이미지 직접 사용", len(size_image_paths)
            )
            await _advance_job(job_id, "vton", "completed")

            for size in sizes:
                img_path_str = size_image_paths.get(size.size)
                if img_path_str:
                    img_path = Path(img_path_str)
                    if img_path.exists():
                        vton_paths[size.id] = (size, img_path)
                        async with database.async_session_factory() as db:
                            await artifact_service.upsert_artifact(
                                db,
                                garment_id=garment_id,
                                garment_size_id=size.id,
                                artifact_type="vton_image",
                                model_gender=gender,
                                source_path=img_path,
                                media_type="image/png",
                                file_name=f"vton_{size.size}.png",
                                pipeline_job_id=job_id,
                            )
                            await db.commit()
        elif len(existing_vton) == len(sizes):
            # ── 모든 VTON 이미 존재 → 건너뜀 ──
            logger.info("VTON 전부 존재, 건너뜀: %d sizes", len(existing_vton))
            vton_paths = existing_vton
            await _advance_job(job_id, "vton", "completed")
        else:
            # ── VTON 전체 흐름 ──
            await _advance_job(job_id, "vton", "running")

            logger.info(
                "카탈로그 VTON analyze: garment=%s, %d sizes", garment_id, len(sizes)
            )
            garment_json = _build_garment_json_for_analyze(garment, sizes)

            analyze_result = await vton_flux.analyze_fit(
                fixed_model["image_path"],
                height_cm=fixed_model["height_cm"],
                weight_kg=fixed_model["weight_kg"],
                gender=fixed_model["gender"],
                garment_json=garment_json,
            )

            prompts = analyze_result.get("prompts") or {}
            default_prompt = (
                analyze_result.get("prompt") or f"a person wearing a {garment.category}"
            )
            recommended_size = analyze_result.get("recommended_size")

            logger.info("카탈로그 VTON generate: %d sizes 병렬", len(sizes))

            async def _vton_one(size: GarmentSize) -> tuple[GarmentSize, Path]:
                async with sem:
                    prompt = prompts.get(size.size, default_prompt)
                    out_path = work_dir / f"vton_{size.id}.jpg"
                    await vton_flux.generate_image(
                        fixed_model["image_path"],
                        out_path,
                        prompt=prompt,
                        garment_image_path=front_path,
                        width=settings.catalog_vton_width,
                        height=settings.catalog_vton_height,
                    )
                    async with database.async_session_factory() as db:
                        await artifact_service.upsert_artifact(
                            db,
                            garment_id=garment_id,
                            garment_size_id=size.id,
                            artifact_type="vton_image",
                            model_gender=gender,
                            source_path=out_path,
                            media_type="image/jpeg",
                            file_name=f"vton_{size.size}.jpg",
                            pipeline_job_id=job_id,
                        )
                        await db.commit()
                    return size, out_path

            vton_results = await asyncio.gather(
                *[_vton_one(s) for s in sizes],
                return_exceptions=True,
            )

            for result in vton_results:
                if isinstance(result, Exception):
                    logger.error("VTON 실패: %s", result)
                else:
                    size, path = result
                    vton_paths[size.id] = (size, path)

            await _advance_job(job_id, "vton", "completed")

        if not vton_paths:
            msg = "사이즈별 이미지가 없습니다."
            await _fail_job(job_id, msg)
            raise RuntimeError(msg)

        # ── 3. 사이즈별 3D 파이프라인 (병렬) ──
        await _advance_job(job_id, "trellis", "running")
        logger.info("카탈로그 3D 파이프라인: %d sizes 병렬", len(vton_paths))

        async def _3d_one(size: GarmentSize, vton_path: Path) -> None:
            async with sem:
                sid = str(size.id)
                size_dir = work_dir / sid
                size_dir.mkdir(parents=True, exist_ok=True)

                trellis_out = size_dir / "trellis.glb"
                unirig_out = size_dir / "unirig.glb"
                masked_out = size_dir / "final.glb"

                # 이미 완료된 단계 건너뛰기
                if masked_out.exists() and masked_out.stat().st_size > 0:
                    logger.info("이미 완료: size=%s (final.glb 존재)", size.size)
                else:
                    # Trellis (결과 있으면 건너뜀)
                    if not (trellis_out.exists() and trellis_out.stat().st_size > 0):
                        logger.info("Trellis: size=%s", size.size)
                        ok = await run_trellis_pipeline(
                            garment_id, vton_path, trellis_out
                        )
                        if not ok or not trellis_out.exists():
                            raise RuntimeError(f"Trellis 실패: size={size.size}")
                    else:
                        logger.info("Trellis 건너뜀: size=%s (이미 존재)", size.size)

                    # UniRig (결과 있으면 건너뜀)
                    if not (unirig_out.exists() and unirig_out.stat().st_size > 0):
                        logger.info("UniRig: size=%s", size.size)
                        ok = await run_unirig_pipeline(trellis_out, unirig_out)
                        if not ok or not unirig_out.exists():
                            raise RuntimeError(f"UniRig 실패: size={size.size}")
                    else:
                        logger.info("UniRig 건너뜀: size=%s (이미 존재)", size.size)

                    # Masking
                    logger.info("Masking: size=%s", size.size)
                    ok = await run_masking_pipeline(unirig_out, masked_out)
                    if not ok or not masked_out.exists():
                        raise RuntimeError(f"Masking 실패: size={size.size}")

                # GLB artifact 저장
                async with database.async_session_factory() as db:
                    await artifact_service.upsert_artifact(
                        db,
                        garment_id=garment_id,
                        garment_size_id=size.id,
                        artifact_type="glb",
                        model_gender=gender,
                        source_path=masked_out,
                        media_type="model/gltf-binary",
                        file_name=f"final_{size.size}.glb",
                        pipeline_job_id=job_id,
                    )
                    await db.commit()

                logger.info("3D 완료: size=%s", size.size)

        pipeline_results = await asyncio.gather(
            *[_3d_one(s, p) for s, p in vton_paths.values()],
            return_exceptions=True,
        )

        succeeded = sum(1 for r in pipeline_results if not isinstance(r, Exception))
        for r in pipeline_results:
            if isinstance(r, Exception):
                logger.error("3D 파이프라인 실패: %s", r)

        if succeeded == 0:
            msg = "모든 사이즈 3D 파이프라인 실패"
            await _fail_job(job_id, msg)
            raise RuntimeError(msg)

        await _advance_job(job_id, "masking", "completed")

        await _complete_job(
            job_id,
            {
                "recommended_size": recommended_size,
                "total_sizes": len(sizes),
                "succeeded": succeeded,
                "failed": len(pipeline_results) - succeeded,
            },
        )
        async with database.async_session_factory() as db:
            await garment_service.update_garment_stage(
                db,
                garment_id,
                AssetStatus.READY,
                asset_error_message=None,
            )
            await db.commit()

        logger.info(
            "카탈로그 파이프라인 완료: garment=%s, %d/%d 성공",
            garment_id,
            succeeded,
            len(sizes),
        )
        return job_id

    except Exception as exc:
        logger.exception("카탈로그 파이프라인 실패: garment=%s", garment_id)
        if job_id:
            await _fail_job(job_id, str(exc)[:500])
        async with database.async_session_factory() as db:
            await garment_service.update_garment_stage(
                db,
                garment_id,
                AssetStatus.RIGGING_FAILED,
                asset_error_message=str(exc)[:500],
            )
            await db.commit()
        raise


# ── 백그라운드 실행 ──────────────────────────────────────────────


def start_catalog_pipeline(
    garment_id: uuid.UUID,
    *,
    job_id: uuid.UUID | None = None,
    skip_vton: bool = False,
    size_image_paths: dict[str, Path] | None = None,
) -> asyncio.Task:
    """카탈로그 파이프라인을 백그라운드 태스크로 시작한다."""

    async def _runner():
        try:
            await run_catalog_pipeline(
                garment_id,
                job_id=job_id,
                skip_vton=skip_vton,
                size_image_paths=size_image_paths,
            )
        except Exception:
            logger.exception("백그라운드 카탈로그 파이프라인 종료: %s", garment_id)

    task = asyncio.create_task(_runner())
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task
