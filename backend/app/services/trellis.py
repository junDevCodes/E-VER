"""TRELLIS Image-to-3D API 클라이언트를 제공한다."""

from __future__ import annotations

import asyncio
import logging
import shutil
import uuid
from pathlib import Path

import httpx

from app.core.config import GLB_DIR, get_settings
from app.schemas.pipeline import TrellisJobResult

logger = logging.getLogger(__name__)

# 샘플 GLB 폴백 경로
_SAMPLE_GLB = GLB_DIR / "sample_garment.glb"


def is_trellis_available() -> bool:
    """TRELLIS API가 설정되어 있는지 확인한다."""
    settings = get_settings()
    return bool(settings.trellis_api_url and settings.trellis_api_key)


async def _check_trellis_health() -> bool:
    """TRELLIS 서버 응답을 확인한다."""
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(
                f"{settings.trellis_api_url}/health",
                headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
            )
            return response.status_code == 200
    except httpx.HTTPError:
        logger.warning("TRELLIS 서버 헬스체크 실패")
        return False


async def submit_trellis_job(image_path: Path) -> str:
    """TRELLIS에 이미지를 제출하고 job_id를 반환한다."""
    settings = get_settings()
    if not image_path.exists():
        raise FileNotFoundError(f"이미지 파일을 찾을 수 없습니다: {image_path}")

    async with httpx.AsyncClient(timeout=settings.trellis_timeout_seconds) as client:
        with open(image_path, "rb") as f:
            response = await client.post(
                f"{settings.trellis_api_url}/api/v1/generate",
                headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
                files={"image": (image_path.name, f, "image/png")},
            )
        response.raise_for_status()
        data = response.json()
        job_id = data.get("job_id", "")
        if not job_id:
            raise RuntimeError("TRELLIS가 유효한 job_id를 반환하지 않았습니다.")
        logger.info("TRELLIS 작업 제출 완료: job_id=%s", job_id)
        return job_id


async def poll_trellis_job(job_id: str) -> TrellisJobResult:
    """TRELLIS 작업 상태를 폴링하여 완료될 때까지 대기한다."""
    settings = get_settings()
    poll_interval = settings.trellis_poll_interval_seconds
    timeout = settings.trellis_timeout_seconds
    elapsed = 0

    async with httpx.AsyncClient(timeout=30) as client:
        while elapsed < timeout:
            response = await client.get(
                f"{settings.trellis_api_url}/api/v1/jobs/{job_id}",
                headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
            )
            response.raise_for_status()
            data = response.json()
            status = data.get("status", "")

            if status == "completed":
                return TrellisJobResult(
                    job_id=job_id,
                    status="completed",
                    download_url=data.get("download_url", ""),
                    error_message=None,
                )
            if status == "failed":
                return TrellisJobResult(
                    job_id=job_id,
                    status="failed",
                    download_url=None,
                    error_message=data.get("error", "TRELLIS 작업이 실패했습니다."),
                )

            await asyncio.sleep(poll_interval)
            elapsed += poll_interval

    return TrellisJobResult(
        job_id=job_id,
        status="timeout",
        download_url=None,
        error_message=f"TRELLIS 작업이 {timeout}초 내에 완료되지 않았습니다.",
    )


async def download_trellis_result(download_url: str, output_path: Path) -> None:
    """TRELLIS 결과 GLB를 다운로드한다."""
    settings = get_settings()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    async with httpx.AsyncClient(timeout=settings.trellis_timeout_seconds) as client:
        response = await client.get(
            download_url,
            headers={"Authorization": f"Bearer {settings.trellis_api_key}"},
        )
        response.raise_for_status()
        output_path.write_bytes(response.content)
        logger.info("TRELLIS 결과 다운로드 완료: %s", output_path)


async def run_trellis_pipeline(
    garment_id: uuid.UUID,
    image_path: Path,
    output_glb_path: Path,
) -> bool:
    """TRELLIS 전체 흐름: 제출 -> 폴링 -> 다운로드. 성공 시 True를 반환한다."""
    try:
        job_id = await submit_trellis_job(image_path)
        result = await poll_trellis_job(job_id)

        if result.status != "completed" or not result.download_url:
            logger.error(
                "TRELLIS 파이프라인 실패: garment_id=%s, 사유=%s",
                garment_id,
                result.error_message,
            )
            return False

        await download_trellis_result(result.download_url, output_glb_path)
        return True
    except Exception:
        logger.exception("TRELLIS 파이프라인 오류: garment_id=%s", garment_id)
        return False


async def copy_sample_glb(output_path: Path) -> bool:
    """TRELLIS 미설정 시 샘플 GLB를 복사한다. 성공 시 True를 반환한다."""
    if not _SAMPLE_GLB.exists():
        logger.error("샘플 GLB를 찾을 수 없습니다: %s", _SAMPLE_GLB)
        return False

    output_path.parent.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(shutil.copy2, _SAMPLE_GLB, output_path)
    logger.info("샘플 GLB를 복사했습니다: %s -> %s", _SAMPLE_GLB, output_path)
    return True
