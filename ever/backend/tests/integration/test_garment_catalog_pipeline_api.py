"""카탈로그 파이프라인 API 통합 테스트이다."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import app.api.garment_catalog_pipeline as catalog_api
import app.services.colab_api as colab_api
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.pipeline_job import PipelineJob

BASE_URL = "/api/v1/garments"


async def _create_uploaded_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="카탈로그 파이프라인 테스트 의류",
        category="top",
        asset_status="uploaded",
    )
    async_session.add(garment)
    await async_session.commit()
    return garment


@pytest.mark.asyncio
async def test_run_catalog_pipeline_요청이_pending_job과_processing_status를_준비한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    garment = await _create_uploaded_garment(async_session, test_brand)
    scheduled: dict[str, object] = {}

    async def fake_check_health(*args, **kwargs) -> None:
        return None

    def fake_start_catalog_pipeline(
        garment_id: uuid.UUID,
        *,
        job_id: uuid.UUID | None = None,
        skip_vton: bool = False,
        size_image_paths=None,
    ) -> object:
        scheduled["garment_id"] = garment_id
        scheduled["job_id"] = job_id
        scheduled["skip_vton"] = skip_vton
        scheduled["size_image_paths"] = size_image_paths
        return object()

    monkeypatch.setattr(colab_api, "check_health", fake_check_health)
    monkeypatch.setattr(
        catalog_api.catalog_svc, "start_catalog_pipeline", fake_start_catalog_pipeline
    )
    from app.core.config import settings
    monkeypatch.setattr(settings, "catalog_fixed_model_pipeline_enabled", True)
    monkeypatch.setattr(settings, "vton_flux_api_url", "http://fake-vton")
    monkeypatch.setattr(settings, "vton_flux_api_key", "fake")
    monkeypatch.setattr(settings, "trellis_api_url", "http://fake-trellis")
    monkeypatch.setattr(settings, "trellis_api_key", "fake")
    monkeypatch.setattr(settings, "unirig_api_url", "http://fake-unirig")
    monkeypatch.setattr(settings, "unirig_api_key", "fake")
    monkeypatch.setattr(settings, "masking_api_url", "http://fake-masking")
    monkeypatch.setattr(settings, "masking_api_key", "fake")

    response = await async_client.post(f"{BASE_URL}/{garment.id}/catalog-pipeline/run")
    body = response.json()

    refreshed = await async_session.get(Garment, garment.id)
    assert refreshed is not None

    result = await async_session.execute(
        select(PipelineJob)
        .where(
            PipelineJob.subject_type == "garment", PipelineJob.subject_id == garment.id
        )
        .order_by(PipelineJob.created_at.desc())
    )
    job = result.scalars().first()

    assert response.status_code == 202
    assert body["garment_id"] == str(garment.id)
    assert body["status"] == "accepted"
    assert refreshed.asset_status == "trellis_pending"
    assert refreshed.asset_error_message is None
    assert job is not None
    assert job.pipeline_kind == "catalog_fixed_model_vton"
    assert job.public_status == "pending"
    assert job.current_stage == "vton"
    assert job.current_stage_status == "pending"
    assert scheduled["garment_id"] == garment.id
    assert scheduled["job_id"] == job.id
    assert scheduled["skip_vton"] is False
