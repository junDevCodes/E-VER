"""내부 에셋 랩 API 엔드포인트를 제공한다.

인증 없음. 내부 개발 전용.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, Query, Request, UploadFile

from app.core.image_validation import read_and_validate_image
from app.internal_asset_lab import service
from app.internal_asset_lab.schemas import (
    InternalAssetLabRuntimeResponse,
    InternalGarmentJobCreate,
    InternalLabJobAcceptedResponse,
    InternalLabJobStatusResponse,
    FluxTposeOptions,
    RiggingOptions,
    TrellisOptions,
)

router = APIRouter(
    prefix="/api/v1/internal/asset-lab",
    tags=["internal-asset-lab"],
)


def _build_request_context(request: Request) -> dict[str, Any]:
    return {
        "client_host": request.client.host if request.client else None,
        "user_agent": request.headers.get("user-agent"),
        "submitted_at": datetime.now(timezone.utc).isoformat(),
    }


# ── runtime ──────────────────────────────────────────────────


@router.get("/runtime", response_model=InternalAssetLabRuntimeResponse)
async def get_runtime() -> InternalAssetLabRuntimeResponse:
    """내부 에셋 랩 런타임 상태를 반환한다."""
    return service.get_runtime_status()


# ── garment job ──────────────────────────────────────────────


@router.post(
    "/garments/jobs",
    response_model=InternalLabJobAcceptedResponse,
    status_code=202,
)
async def create_garment_job(
    request: Request,
    front_image: UploadFile = File(...),
    back_image: UploadFile | None = File(None),
    category: str = Form("dress"),
    run_rigging: bool = Form(False),
    flux_guidance: float = Form(2.5),
    flux_num_steps: int = Form(8),
    flux_seed: int = Form(42),
    flux_out_w: int = Form(1536),
    flux_out_h: int = Form(1024),
    trellis_seed: int = Form(0),
    trellis_randomize_seed: bool = Form(True),
    trellis_steps: int = Form(12),
    trellis_ss_guidance: float = Form(7.5),
    trellis_slat_guidance: float = Form(7.5),
    trellis_tex_guidance: float = Form(1.0),
    trellis_decimation_target: int = Form(300_000),
    trellis_texture_size: int = Form(2048),
    rigging_target_faces: int = Form(5000),
) -> InternalLabJobAcceptedResponse:
    """의류 에셋 생성 job을 요청한다."""
    try:
        front_data, front_suffix = await read_and_validate_image(front_image)
        front_content_type = front_image.content_type or ""
        front_original_name = front_image.filename

        back_data: bytes | None = None
        back_suffix: str | None = None
        back_content_type: str | None = None
        back_original_name: str | None = None
        if back_image is not None:
            back_data, back_suffix = await read_and_validate_image(back_image)
            back_content_type = back_image.content_type
            back_original_name = back_image.filename
    finally:
        await front_image.close()
        if back_image is not None:
            await back_image.close()

    payload = InternalGarmentJobCreate(
        flux=FluxTposeOptions(
            guidance=flux_guidance,
            num_steps=flux_num_steps,
            seed=flux_seed,
            out_w=flux_out_w,
            out_h=flux_out_h,
        ),
        trellis=TrellisOptions(
            seed=trellis_seed,
            randomize_seed=trellis_randomize_seed,
            steps=trellis_steps,
            ss_guidance=trellis_ss_guidance,
            slat_guidance=trellis_slat_guidance,
            tex_guidance=trellis_tex_guidance,
            decimation_target=trellis_decimation_target,
            texture_size=trellis_texture_size,
        ),
        rigging=RiggingOptions(
            enabled=run_rigging,
            category=category,
            target_faces=rigging_target_faces,
        ),
    )

    return await service.create_garment_job(
        front_data=front_data,
        front_suffix=front_suffix,
        front_content_type=front_content_type,
        front_original_name=front_original_name,
        back_data=back_data,
        back_suffix=back_suffix,
        back_content_type=back_content_type,
        back_original_name=back_original_name,
        payload=payload,
        request_context=_build_request_context(request),
    )


# ── avatar job ───────────────────────────────────────────────


@router.post(
    "/avatars/jobs",
    response_model=InternalLabJobAcceptedResponse,
    status_code=202,
)
async def create_avatar_job(
    request: Request,
    photo: UploadFile = File(...),
) -> InternalLabJobAcceptedResponse:
    """Body Avatar 생성 job을 요청한다."""
    try:
        photo_data, photo_suffix = await read_and_validate_image(photo)
        photo_content_type = photo.content_type or ""
        photo_original_name = photo.filename
    finally:
        await photo.close()

    return await service.create_avatar_job(
        photo_data=photo_data,
        photo_suffix=photo_suffix,
        photo_content_type=photo_content_type,
        photo_original_name=photo_original_name,
        request_context=_build_request_context(request),
    )


# ── job status ───────────────────────────────────────────────


@router.get("/jobs/{job_id}", response_model=InternalLabJobStatusResponse)
async def get_job_status(job_id: uuid.UUID) -> InternalLabJobStatusResponse:
    """job 상태를 조회한다."""
    return await service.get_job_status_response(job_id)


# ── artifact ─────────────────────────────────────────────────


@router.get("/jobs/{job_id}/artifacts/{artifact_key}")
async def get_artifact(
    job_id: uuid.UUID,
    artifact_key: str,
    download: bool = Query(False),
):
    """artifact 파일을 반환한다."""
    return await service.build_artifact_file_response(job_id, artifact_key, download=download)


# ── bundle ───────────────────────────────────────────────────


@router.get("/jobs/{job_id}/bundle")
async def get_bundle(job_id: uuid.UUID):
    """workspace zip bundle을 반환한다."""
    return await service.build_workspace_bundle_response(job_id)
