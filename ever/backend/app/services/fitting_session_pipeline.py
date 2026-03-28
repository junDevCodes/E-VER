"""개인화 VTON 파이프라인 오케스트레이터.

fitting_session 전용 분리 파이프라인으로,
기존 garment 카탈로그 파이프라인(pipeline.py)과 완전 독립이다.

흐름:
  1. 사용자 사진 저장 (input_photo artifact)
  2. VTON analyze → BodyMeasurement 생성 → FitEvaluation 생성
  3. 사이즈별 VTON generate → vton_image artifact
  4. primary VTON 이미지 → Trellis → UniRig → Masking → primary_glb artifact
  5. pipeline_job(subject_type='fitting_session') 상태 갱신
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app import database
from app.core.config import PRIVATE_FITTING_SESSION_DIR, get_settings
from app.models.body_measurement import BodyMeasurement
from app.models.fitting_session import FittingSession
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.services import fitting_session_artifact as artifact_service
from app.services import fit_evaluation as fit_eval_service
from app.services import pipeline_job as job_service
from app.services import vton_flux

logger = logging.getLogger(__name__)

_background_tasks: set[asyncio.Task] = set()


# ── 헬퍼 ────────────────────────────────────────────────────────


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _strip_exif(image_bytes: bytes) -> bytes:
    """JPEG EXIF를 제거한다. PIL 없이 간단 처리."""
    try:
        from PIL import Image
        import io
        img = Image.open(io.BytesIO(image_bytes))
        clean = io.BytesIO()
        img.save(clean, format=img.format or "JPEG")
        return clean.getvalue()
    except Exception:
        return image_bytes


async def _get_session_with_garment(
    db: AsyncSession, session_id: uuid.UUID,
) -> FittingSession:
    """세션을 garment와 함께 로드한다."""
    stmt = (
        select(FittingSession)
        .options(selectinload(FittingSession.garment))
        .where(FittingSession.id == session_id)
    )
    result = await db.execute(stmt)
    session = result.scalar_one_or_none()
    if session is None:
        raise ValueError(f"세션을 찾을 수 없습니다: {session_id}")
    return session


async def _get_garment_sizes(
    db: AsyncSession, garment_id: uuid.UUID,
    target_ids: list[uuid.UUID] | None = None,
) -> list[GarmentSize]:
    """의류의 사이즈 목록을 조회한다."""
    stmt = select(GarmentSize).where(GarmentSize.garment_id == garment_id)
    if target_ids:
        stmt = stmt.where(GarmentSize.id.in_(target_ids))
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def _get_front_image_path(
    db: AsyncSession, garment_id: uuid.UUID,
) -> Path | None:
    """garment front 이미지 경로를 반환한다 (read-only)."""
    from app.services.garment import get_front_image_path
    return await get_front_image_path(db, garment_id)


def _build_garment_json(garment: Garment, sizes: list[GarmentSize]) -> str:
    """VTON analyze용 garment JSON을 구성한다."""
    size_data = []
    for s in sizes:
        size_data.append({
            "size_id": str(s.id),
            "size": s.size,
            "fit_type": s.fit_type,
            "shoulder_width_cm": float(s.shoulder_width_cm) if s.shoulder_width_cm else None,
            "chest_cm": float(s.chest_cm) if s.chest_cm else None,
            "waist_cm": float(s.waist_cm) if s.waist_cm else None,
            "hip_cm": float(s.hip_cm) if s.hip_cm else None,
            "total_length_cm": float(s.total_length_cm) if s.total_length_cm else None,
        })
    return json.dumps({
        "garment_id": str(garment.id),
        "name": garment.name,
        "category": garment.category,
        "sizes": size_data,
    })


def _parse_measurements(analyze_result: dict) -> dict[str, Decimal | None]:
    """analyze 응답에서 측정값을 추출한다 (느슨한 파싱)."""
    # 여러 가능한 키를 시도
    meas = (
        analyze_result.get("measurements")
        or analyze_result.get("body_measurements")
        or {}
    )
    def _dec(key: str) -> Decimal | None:
        val = meas.get(key)
        if val is not None:
            try:
                return Decimal(str(val))
            except Exception:
                pass
        return None

    return {
        "shoulder_width_cm": _dec("shoulder_width_cm") or _dec("shoulder"),
        "chest_circumference_cm": _dec("chest_circumference_cm") or _dec("chest"),
        "waist_circumference_cm": _dec("waist_circumference_cm") or _dec("waist"),
        "hip_circumference_cm": _dec("hip_circumference_cm") or _dec("hip"),
        "height_cm": _dec("height_cm") or _dec("height"),
    }


# ── pipeline_job 헬퍼 (별도 세션) ────────────────────────────────


async def _advance_job(job_id: uuid.UUID, stage: str, status: str) -> None:
    try:
        async with database.async_session_factory() as db:
            await job_service.advance_stage(db, job_id, stage=stage, stage_status=status)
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


# ── 메인 오케스트레이터 ──────────────────────────────────────────


async def run_personal_pipeline(
    session_id: uuid.UUID,
    person_image_bytes: bytes,
    *,
    height_cm: float,
    weight_kg: float,
    gender: str,
    target_garment_size_ids: list[uuid.UUID] | None = None,
    primary_garment_size_id: uuid.UUID | None = None,
) -> uuid.UUID:
    """개인화 VTON 파이프라인을 실행한다.

    Returns:
        생성된 pipeline_job ID.
    """
    from app.services.masking import run_masking_pipeline
    from app.services.trellis import run_trellis_pipeline
    from app.services.unirig import run_unirig_pipeline

    job_id: uuid.UUID | None = None

    try:
        # ── 0. 준비 ──
        async with database.async_session_factory() as db:
            session = await _get_session_with_garment(db, session_id)
            if session.garment_id is None:
                raise ValueError("세션에 garment가 연결되어 있지 않습니다.")

            garment = session.garment
            sizes = await _get_garment_sizes(
                db, garment.id, target_garment_size_ids,
            )
            if not sizes:
                raise ValueError("대상 garment_size가 없습니다.")

            front_path = await _get_front_image_path(db, garment.id)

            # pipeline_job 생성
            job = await job_service.create_job(
                db,
                subject_type="fitting_session",
                subject_id=session_id,
                pipeline_kind="personal_vton",
                current_stage="vton",
                input_manifest={
                    "height_cm": height_cm,
                    "weight_kg": weight_kg,
                    "gender": gender,
                    "garment_id": str(garment.id),
                    "target_sizes": [str(s.id) for s in sizes],
                },
            )
            job_id = job.id
            await db.commit()

        await _advance_job(job_id, "vton", "running")

        # ── 1. 입력 사진 저장 ──
        clean_bytes = _strip_exif(person_image_bytes)
        session_dir = PRIVATE_FITTING_SESSION_DIR / str(session_id)
        session_dir.mkdir(parents=True, exist_ok=True)
        input_photo_path = session_dir / "input_person.jpg"
        input_photo_path.write_bytes(clean_bytes)

        async with database.async_session_factory() as db:
            await artifact_service.store_file(
                db,
                session_id=session_id,
                artifact_key="input_person_photo",
                artifact_type="input_photo",
                stage="input",
                source_path=input_photo_path,
                media_type="image/jpeg",
                file_name="input_person.jpg",
            )
            await db.commit()

        # ── 2. VTON analyze ──
        logger.info("VTON analyze 시작: session=%s", session_id)
        garment_json = _build_garment_json(garment, sizes)

        analyze_result = await vton_flux.analyze_fit(
            input_photo_path,
            height_cm=height_cm,
            weight_kg=weight_kg,
            gender=gender,
            garment_json=garment_json,
        )

        recommended_size_str = analyze_result.get("recommended_size")
        prompts = analyze_result.get("prompts") or {}
        default_prompt = (
            analyze_result.get("prompt")
            or prompts.get("default")
            or f"a person wearing a {garment.category}"
        )

        # ── 3. BodyMeasurement 생성 ──
        parsed_meas = _parse_measurements(analyze_result)
        async with database.async_session_factory() as db:
            measurement = BodyMeasurement(
                session_id=session_id,
                measurement_method="silhouette_bmi",
                accuracy_grade="estimate",
                height_cm=Decimal(str(height_cm)),
                **{k: v for k, v in parsed_meas.items() if k != "height_cm"},
            )
            db.add(measurement)
            await db.flush()

            # ── 4. FitEvaluation 생성 ──
            reload_sizes = await _get_garment_sizes(
                db, garment.id, target_garment_size_ids,
            )
            evaluations = await fit_eval_service.create_fit_evaluations_for_sizes(
                db, measurement, reload_sizes,
            )

            recommended_size_id = fit_eval_service.pick_recommended_size(
                evaluations,
                analyze_recommended=recommended_size_str,
                garment_sizes=reload_sizes,
                primary_size_id=primary_garment_size_id,
            )
            await db.commit()

        # ── 5. 사이즈별 VTON generate (병렬) ──
        logger.info("VTON generate 시작: session=%s, %d sizes (병렬)", session_id, len(sizes))

        async def _vton_one(size: GarmentSize) -> Path:
            """단일 사이즈 VTON 생성."""
            size_prompt = prompts.get(size.size, default_prompt)
            vton_output = session_dir / f"vton_{size.id}.jpg"
            await vton_flux.generate_image(
                input_photo_path,
                vton_output,
                prompt=size_prompt,
                garment_image_path=front_path,
                width=1024,
                height=1536,
            )
            is_primary = (size.id == recommended_size_id)
            async with database.async_session_factory() as db:
                await artifact_service.store_file(
                    db,
                    session_id=session_id,
                    artifact_key=f"vton_{size.id}",
                    artifact_type="vton_image",
                    stage="vton",
                    source_path=vton_output,
                    media_type="image/jpeg",
                    file_name=f"vton_{size.size}.jpg",
                    garment_size_id=size.id,
                    is_primary=is_primary,
                )
                await db.commit()
            return vton_output

        vton_results = await asyncio.gather(
            *[_vton_one(s) for s in sizes],
            return_exceptions=True,
        )
        # 실패한 사이즈 필터링
        vton_paths: dict[uuid.UUID, Path] = {}
        for size, result in zip(sizes, vton_results):
            if isinstance(result, Exception):
                logger.error("VTON 실패 (size=%s): %s", size.size, result)
            else:
                vton_paths[size.id] = result

        if not vton_paths:
            msg = "모든 사이즈의 VTON 생성이 실패했습니다."
            await _fail_job(job_id, msg)
            raise RuntimeError(msg)

        await _advance_job(job_id, "vton", "completed")

        # ── 6. 사이즈별 3D 파이프라인 (Trellis→UniRig→Masking) 병렬 ──
        await _advance_job(job_id, "trellis", "running")
        logger.info("3D 파이프라인 시작: session=%s, %d sizes (병렬)", session_id, len(vton_paths))

        async def _3d_pipeline_one(size: GarmentSize, vton_path: Path) -> Path:
            """단일 사이즈 Trellis→UniRig→Masking 체인."""
            sid = str(size.id)[:8]

            # Trellis
            trellis_out = session_dir / f"trellis_{size.id}.glb"
            logger.info("Trellis 시작: size=%s (%s)", size.size, sid)
            trellis_ok = await run_trellis_pipeline(
                session_id, vton_path, trellis_out,
            )
            if not trellis_ok or not trellis_out.exists():
                raise RuntimeError(f"Trellis 실패: size={size.size}")

            # UniRig
            unirig_out = session_dir / f"unirig_{size.id}.glb"
            logger.info("UniRig 시작: size=%s (%s)", size.size, sid)
            unirig_ok = await run_unirig_pipeline(trellis_out, unirig_out)
            if not unirig_ok or not unirig_out.exists():
                raise RuntimeError(f"UniRig 실패: size={size.size}")

            # Masking
            masked_out = session_dir / f"masked_{size.id}.glb"
            logger.info("Masking 시작: size=%s (%s)", size.size, sid)
            mask_ok = await run_masking_pipeline(unirig_out, masked_out)
            if not mask_ok or not masked_out.exists():
                raise RuntimeError(f"Masking 실패: size={size.size}")

            # Artifact 저장
            is_primary = (size.id == recommended_size_id)
            async with database.async_session_factory() as db:
                await artifact_service.store_file(
                    db,
                    session_id=session_id,
                    artifact_key=f"glb_{size.id}",
                    artifact_type="glb",
                    stage="final",
                    source_path=masked_out,
                    media_type="model/gltf-binary",
                    file_name=f"personalized_{size.size}.glb",
                    garment_size_id=size.id,
                    is_primary=is_primary,
                )
                await db.commit()

            logger.info("3D 완료: size=%s (%s)", size.size, sid)
            return masked_out

        # 모든 사이즈 병렬 실행 (서비스 세마포어가 동시성 제어)
        pipeline_tasks = [
            _3d_pipeline_one(size, vton_paths[size.id])
            for size in sizes
            if size.id in vton_paths
        ]
        pipeline_results = await asyncio.gather(
            *pipeline_tasks, return_exceptions=True,
        )

        succeeded = sum(1 for r in pipeline_results if not isinstance(r, Exception))
        failed_list = [(sizes[i].size, str(r)) for i, r in enumerate(pipeline_results) if isinstance(r, Exception)]
        for size_name, err in failed_list:
            logger.error("3D 파이프라인 실패 (size=%s): %s", size_name, err)

        if succeeded == 0:
            msg = "모든 사이즈의 3D 파이프라인이 실패했습니다."
            await _fail_job(job_id, msg)
            raise RuntimeError(msg)

        await _advance_job(job_id, "masking", "completed")

        await _complete_job(job_id, {
            "recommended_size_id": str(recommended_size_id) if recommended_size_id else None,
            "measurement_id": str(measurement.id),
            "total_sizes": len(sizes),
            "succeeded": succeeded,
            "failed": len(failed_list),
        })

        logger.info("개인화 파이프라인 완료: session=%s, job=%s", session_id, job_id)
        return job_id

    except Exception as exc:
        logger.exception("개인화 파이프라인 실패: session=%s", session_id)
        if job_id:
            await _fail_job(job_id, str(exc)[:500])
        raise


# ── 백그라운드 실행 ──────────────────────────────────────────────


def start_personal_pipeline(
    session_id: uuid.UUID,
    person_image_bytes: bytes,
    *,
    height_cm: float,
    weight_kg: float,
    gender: str,
    target_garment_size_ids: list[uuid.UUID] | None = None,
    primary_garment_size_id: uuid.UUID | None = None,
) -> asyncio.Task:
    """개인화 파이프라인을 백그라운드 태스크로 시작한다."""

    async def _runner():
        try:
            await run_personal_pipeline(
                session_id,
                person_image_bytes,
                height_cm=height_cm,
                weight_kg=weight_kg,
                gender=gender,
                target_garment_size_ids=target_garment_size_ids,
                primary_garment_size_id=primary_garment_size_id,
            )
        except Exception:
            logger.exception("백그라운드 개인화 파이프라인 종료: %s", session_id)

    task = asyncio.create_task(_runner())
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task


def generate_viewer_token() -> tuple[str, str]:
    """viewer token과 hash를 생성한다. (token, hash) 반환."""
    token = secrets.token_urlsafe(32)
    return token, _hash_token(token)


def verify_viewer_token(token: str, stored_hash: str) -> bool:
    """viewer token을 검증한다."""
    return _hash_token(token) == stored_hash
