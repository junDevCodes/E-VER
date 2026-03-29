"""카탈로그 고정모델 파이프라인 API."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import NotFoundError, ServiceUnavailableError
from app.database import get_db
from app.models.garment import Garment
from app.schemas.garment import AssetStatus
from app.schemas.garment_catalog_pipeline import (
    CatalogArtifactResponse,
    CatalogAssetsResponse,
    CatalogPipelineStatusResponse,
)
from app.services import garment as garment_service
from app.services import garment_catalog_pipeline as catalog_svc
from app.services import garment_generated_artifact as artifact_service
from app.services import pipeline_job as job_service

router = APIRouter(prefix="/api/v1/garments", tags=["catalog-pipeline"])


def _download_url(garment_id: uuid.UUID, artifact_id: uuid.UUID) -> str:
    return f"/api/v1/garments/{garment_id}/catalog-assets/{artifact_id}"


@router.post("/{garment_id}/catalog-pipeline/run", status_code=202)
async def run_catalog_pipeline(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    skip_vton: bool = False,
    size_image_paths: str | None = None,
):
    """카탈로그 고정모델 파이프라인을 실행한다.

    skip_vton=true + size_image_paths='{"M":"/path/M.png","L":"/path/L.png"}' 로
    VTON 건너뛰고 사전 생성된 이미지로 바로 3D 생성 가능.
    """
    import json as _json
    from pathlib import Path

    settings = get_settings()
    if not settings.catalog_fixed_model_pipeline_enabled:
        raise ServiceUnavailableError("카탈로그 파이프라인이 비활성화되어 있습니다.")

    garment = await db.get(Garment, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # 헬스체크: GPU 서비스가 꺼져있으면 즉시 503
    from app.services.colab_api import check_health

    services_to_check = [
        ("Trellis", settings.trellis_api_url, settings.trellis_api_key),
        ("UniRig", settings.unirig_api_url, settings.unirig_api_key),
        ("Masking", settings.masking_api_url, settings.masking_api_key),
    ]
    if not skip_vton:
        services_to_check.insert(
            0, ("VTON", settings.vton_flux_api_url, settings.vton_flux_api_key)
        )

    for name, url, key in services_to_check:
        if not url:
            raise ServiceUnavailableError(f"{name} 서비스 URL이 설정되지 않았습니다.")
        try:
            await check_health(url, key, timeout_seconds=5)
        except Exception:
            raise ServiceUnavailableError(
                f"{name} 서비스가 응답하지 않습니다. 서비스를 확인해주세요."
            )

    parsed_paths = None
    if skip_vton and size_image_paths:
        parsed_paths = {k: Path(v) for k, v in _json.loads(size_image_paths).items()}

    job = await job_service.create_job(
        db,
        subject_type="garment",
        subject_id=garment_id,
        pipeline_kind="catalog_fixed_model_vton",
        current_stage="vton",
        input_manifest={
            "garment_id": str(garment_id),
            "skip_vton": skip_vton,
        },
    )
    await garment_service.update_garment_stage(
        db,
        garment_id,
        AssetStatus.TRELLIS_PENDING,
        asset_error_message=None,
    )
    await db.commit()

    catalog_svc.start_catalog_pipeline(
        garment_id,
        job_id=job.id,
        skip_vton=skip_vton,
        size_image_paths=parsed_paths,
    )

    return {
        "garment_id": str(garment_id),
        "status": "accepted",
        "status_url": f"/api/v1/garments/{garment_id}/catalog-pipeline/status",
        "assets_url": f"/api/v1/garments/{garment_id}/catalog-assets",
    }


@router.get(
    "/{garment_id}/catalog-pipeline/status",
    response_model=CatalogPipelineStatusResponse,
)
async def get_catalog_pipeline_status(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """카탈로그 파이프라인 상태를 조회한다."""
    garment = await db.get(Garment, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    # 최신 catalog job 조회
    jobs = await job_service.list_jobs_for_subject(db, "garment", garment_id)
    catalog_jobs = [j for j in jobs if j.pipeline_kind == "catalog_fixed_model_vton"]
    latest = catalog_jobs[0] if catalog_jobs else None

    # artifacts
    artifacts_raw = await artifact_service.list_artifacts(db, garment_id)
    artifacts = [
        CatalogArtifactResponse(
            id=a.id,
            garment_size_id=a.garment_size_id,
            artifact_type=a.artifact_type,
            model_gender=a.model_gender,
            media_type=a.media_type,
            file_name=a.file_name,
            size_bytes=a.size_bytes,
            download_url=_download_url(garment_id, a.id),
            created_at=a.created_at,
        )
        for a in artifacts_raw
    ]

    return CatalogPipelineStatusResponse(
        garment_id=garment_id,
        job_id=latest.id if latest else None,
        public_status=latest.public_status if latest else "none",
        current_stage=latest.current_stage if latest else None,
        current_stage_status=latest.current_stage_status if latest else None,
        error_detail=latest.error_detail if latest else None,
        recommended_size=latest.output_manifest.get("recommended_size")
        if latest and latest.output_manifest
        else None,
        total_sizes=latest.output_manifest.get("total_sizes")
        if latest and latest.output_manifest
        else None,
        succeeded=latest.output_manifest.get("succeeded")
        if latest and latest.output_manifest
        else None,
        artifacts=artifacts,
    )


@router.get("/{garment_id}/catalog-assets", response_model=CatalogAssetsResponse)
async def list_catalog_assets(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """카탈로그 산출물 목록을 반환한다."""
    artifacts_raw = await artifact_service.list_artifacts(db, garment_id)
    items = [
        CatalogArtifactResponse(
            id=a.id,
            garment_size_id=a.garment_size_id,
            artifact_type=a.artifact_type,
            model_gender=a.model_gender,
            media_type=a.media_type,
            file_name=a.file_name,
            size_bytes=a.size_bytes,
            download_url=_download_url(garment_id, a.id),
            created_at=a.created_at,
        )
        for a in artifacts_raw
    ]
    return CatalogAssetsResponse(
        garment_id=garment_id,
        items=items,
        total=len(items),
    )


@router.get("/{garment_id}/catalog-assets/{artifact_id}")
async def download_catalog_asset(
    garment_id: uuid.UUID,
    artifact_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """카탈로그 산출물을 다운로드한다."""
    artifact = await artifact_service.get_artifact(db, artifact_id)
    if artifact is None or artifact.garment_id != garment_id:
        raise NotFoundError("산출물을 찾을 수 없습니다.")

    file_path = artifact_service.resolve_artifact_path(artifact)
    if file_path is None:
        raise NotFoundError("파일이 존재하지 않습니다.")

    return FileResponse(
        str(file_path),
        media_type=artifact.media_type,
        filename=artifact.file_name,
    )
