"""카탈로그 파이프라인 서비스 상태 동기화 테스트이다."""

from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

import app.services.colab_api as colab_api
import app.services.garment_catalog_pipeline as catalog_pipeline
import app.services.masking as masking_service
import app.services.trellis as trellis_service
import app.services.unirig as unirig_service
import app.services.vton_flux as vton_flux
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.models.pipeline_job import PipelineJob
from app.schemas.garment import AssetStatus


async def _create_garment_with_size(
    async_session: AsyncSession,
    test_brand: Brand,
) -> tuple[Garment, GarmentSize]:
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="카탈로그 완료 테스트 의류",
        category="top",
        asset_status=AssetStatus.UPLOADED,
    )
    async_session.add(garment)
    await async_session.flush()

    size = GarmentSize(
        garment_id=garment.id,
        size="M",
        fit_type="regular",
        shoulder_width_cm=Decimal("50.0"),
        chest_cm=Decimal("55.0"),
        total_length_cm=Decimal("60.0"),
    )
    async_session.add(size)
    await async_session.commit()
    return garment, size


@pytest.mark.asyncio
async def test_run_catalog_pipeline_완료시_garment_asset_status를_ready로_갱신한다(
    async_session: AsyncSession,
    test_brand: Brand,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    garment, _size = await _create_garment_with_size(async_session, test_brand)
    front_path = tmp_path / "front.png"
    fixed_model_path = tmp_path / "fixed.png"
    generated_dir = tmp_path / "catalog"
    front_path.write_bytes(b"front")
    fixed_model_path.write_bytes(b"fixed")

    async def fake_check_health(*args, **kwargs) -> None:
        return None

    async def fake_get_front_image_path(db, garment_id: uuid.UUID) -> Path:
        assert garment_id == garment.id
        return front_path

    async def fake_analyze_fit(*args, **kwargs) -> dict[str, object]:
        return {"prompts": {"M": "test prompt"}, "recommended_size": "M"}

    async def fake_generate_image(*args, **kwargs) -> None:
        out_path = Path(kwargs.get("out_path") or args[1])
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(b"vton-image")

    async def fake_trellis_pipeline(
        garment_id: uuid.UUID, image_path: Path, out_path: Path
    ) -> bool:
        assert garment_id == garment.id
        assert image_path.exists()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(b"trellis")
        return True

    async def fake_unirig_pipeline(input_path: Path, out_path: Path) -> bool:
        assert input_path.exists()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(b"unirig")
        return True

    async def fake_masking_pipeline(input_path: Path, out_path: Path) -> bool:
        assert input_path.exists()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(b"masked")
        return True

    async def fake_upsert_artifact(*args, **kwargs):
        return None

    @asynccontextmanager
    async def shared_session_factory():
        yield async_session

    async def fake_preflight(*args, **kwargs):
        return None

    monkeypatch.setattr(catalog_pipeline, "_preflight_healthcheck", fake_preflight)
    monkeypatch.setattr(catalog_pipeline, "CATALOG_GENERATED_DIR", generated_dir)
    monkeypatch.setattr(
        catalog_pipeline.database,
        "async_session_factory",
        shared_session_factory,
    )
    monkeypatch.setattr(
        catalog_pipeline, "_get_front_image_path", fake_get_front_image_path
    )
    monkeypatch.setattr(
        catalog_pipeline,
        "_resolve_fixed_model",
        lambda gender: {
            "image_path": fixed_model_path,
            "height_cm": 180,
            "weight_kg": 70,
            "gender": gender,
        },
    )
    monkeypatch.setattr(vton_flux, "analyze_fit", fake_analyze_fit)
    monkeypatch.setattr(vton_flux, "generate_image", fake_generate_image)
    monkeypatch.setattr(trellis_service, "run_trellis_pipeline", fake_trellis_pipeline)
    monkeypatch.setattr(unirig_service, "run_unirig_pipeline", fake_unirig_pipeline)
    monkeypatch.setattr(masking_service, "run_masking_pipeline", fake_masking_pipeline)
    monkeypatch.setattr(
        catalog_pipeline.artifact_service, "upsert_artifact", fake_upsert_artifact
    )

    job_id = await catalog_pipeline.run_catalog_pipeline(garment.id)

    refreshed = await async_session.get(Garment, garment.id)
    job = await async_session.get(PipelineJob, job_id)

    assert refreshed is not None
    assert job is not None
    assert refreshed.asset_status == AssetStatus.READY
    assert refreshed.asset_error_message is None
    assert job.public_status == "completed"
    assert job.current_stage_status == "completed"
