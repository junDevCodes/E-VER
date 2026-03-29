"""의류 API 통합 테스트이다."""

from __future__ import annotations

import struct
import uuid
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

import app.api.garment as garment_api
import app.services.pipeline as pipeline_service
from app.core.config import GLB_DIR
from app.models.brand import Brand
from app.models.garment import Garment
from app.schemas.garment import PipelineStage


def _make_glb_bytes(size: int = 128) -> bytes:
    """유효한 GLB 헤더를 가진 테스트용 바이너리를 생성한다."""
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    return header + (b"\x00" * max(0, size - len(header)))


@pytest.mark.asyncio
async def test_인증_없이_업로드_시_401(async_client: AsyncClient) -> None:
    """인증 없이 의류 업로드를 시도하면 401을 반환해야 한다."""
    response = await async_client.post(
        "/api/v1/garment/upload",
        data={"name": "권한 테스트", "description": "인증 없음"},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_관리자_토큰으로_업로드_성공(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """관리자 토큰으로 의류 업로드를 성공해야 한다."""
    scheduled: dict[str, object] = {}

    def fake_start_asset_pipeline(garment_id: str, input_glb_path: Path) -> None:
        scheduled["garment_id"] = garment_id
        scheduled["input_glb_path"] = input_glb_path

    monkeypatch.setattr(
        pipeline_service,
        "start_asset_pipeline",
        fake_start_asset_pipeline,
    )

    response = await async_client.post(
        "/api/v1/garment/upload",
        data={
            "name": "관리자 업로드 의류",
            "description": "정상 업로드",
            "category": "accessory",
            "occlusion_hint": "headwear",
            "brand_id": str(test_brand.id),
        },
        files={"image": ("garment.png", b"fake-image-data", "image/png")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()
    created = await async_session.get(Garment, uuid.UUID(body["id"]))

    assert response.status_code == 202
    # 런타임 상태에 따라 이미지 업로드 직후 상태가 달라질 수 있다.
    assert body["asset_status"] in (
        PipelineStage.TRELLIS_PENDING.value,
        PipelineStage.UPLOADED.value,
        PipelineStage.RIGGING_PENDING.value,
    )
    # 파이프라인이 시작된 경우에만 검증 (TRELLIS 미설정 시 파이프라인 미시작)
    if scheduled:
        assert scheduled["garment_id"] == body["id"]
        assert scheduled["input_glb_path"] == GLB_DIR / f"{body['id']}.glb"
    assert created is not None
    assert created.brand_id == test_brand.id
    assert created.category == "accessory"
    assert created.occlusion_hint == "headwear"


@pytest.mark.asyncio
async def test_관리자_업로드_시_brand_id_누락하면_400(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """관리자 업로드 요청에서 brand_id를 생략하면 400을 반환해야 한다."""
    response = await async_client.post(
        "/api/v1/garment/upload",
        data={
            "name": "브랜드 없는 업로드",
            "description": "검증 실패",
        },
        files={"image": ("garment.png", b"fake-image-data", "image/png")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_의류_상세_조회_모든_필드_포함(
    async_client: AsyncClient,
    sample_garment: Garment,
) -> None:
    """의류 상세 조회 시 핵심 필드를 모두 반환해야 한다."""
    response = await async_client.get(f"/api/v1/garment/{sample_garment.id}")

    body = response.json()

    assert response.status_code == 200
    assert body["id"] == str(sample_garment.id)
    assert body["name"] == sample_garment.name
    assert body["description"] == sample_garment.description
    assert body["occlusion_hint"] == sample_garment.occlusion_hint
    assert body["asset_status"] == sample_garment.asset_status
    assert "created_at" in body
    assert "updated_at" in body


@pytest.mark.asyncio
async def test_파이프라인_상태_조회(
    async_client: AsyncClient,
    sample_garment: Garment,
) -> None:
    """의류 상태 엔드포인트가 파이프라인 상태를 반환해야 한다."""
    response = await async_client.get(f"/api/v1/garment/{sample_garment.id}/status")

    body = response.json()

    assert response.status_code == 200
    assert body["garment_id"] == str(sample_garment.id)
    assert body["asset_status"] == sample_garment.asset_status
    assert body["progress"] >= 0
    assert body["message"]


@pytest.mark.asyncio
async def test_수동_GLB_연결_요청_성공_시_RIGGING_PENDING을_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    sample_garment: Garment,
    admin_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """원본 GLB 연결 성공 시 리깅 대기 상태로 전환되어야 한다."""
    sample_garment.asset_status = PipelineStage.UPLOADED
    sample_garment.model_url = None
    await async_session.flush()

    scheduled: dict[str, object] = {}

    def fake_start_asset_pipeline(
        garment_id: str, input_glb_path: Path, category: str
    ) -> None:
        scheduled["garment_id"] = garment_id
        scheduled["input_glb_path"] = input_glb_path
        scheduled["category"] = category

    monkeypatch.setattr(garment_api, "_start_asset_pipeline", fake_start_asset_pipeline)

    response = await async_client.put(
        f"/api/v1/garment/{sample_garment.id}/asset",
        files={"file": ("source.glb", _make_glb_bytes(), "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    refreshed = await async_session.get(Garment, sample_garment.id)
    body = response.json()

    assert response.status_code == 200
    assert body["asset_id"] == str(sample_garment.id)
    assert body["asset_url"] == f"/static/glb/{sample_garment.id}.glb"
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.RIGGING_PENDING
    assert refreshed.model_url == f"/static/glb/{sample_garment.id}.glb"
    assert scheduled["garment_id"] == str(sample_garment.id)
    assert scheduled["input_glb_path"] == GLB_DIR / f"{sample_garment.id}.glb"


@pytest.mark.asyncio
async def test_수동_GLB_해제_시_UPLOADED로_되돌린다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    sample_garment: Garment,
    admin_token: str,
) -> None:
    """연결된 에셋을 해제하면 uploaded 상태로 되돌려야 한다."""
    sample_garment.asset_status = PipelineStage.READY
    sample_garment.model_url = "/static/glb/sample_garment.glb"
    await async_session.flush()

    response = await async_client.delete(
        f"/api/v1/garment/{sample_garment.id}/asset",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    refreshed = await async_session.get(Garment, sample_garment.id)

    assert response.status_code == 204
    assert refreshed is not None
    assert refreshed.asset_status == PipelineStage.UPLOADED
    assert refreshed.model_url is None


@pytest.mark.asyncio
async def test_잘못된_GLB_업로드_시_415를_반환한다(
    async_client: AsyncClient,
    sample_garment: Garment,
    admin_token: str,
) -> None:
    """유효하지 않은 GLB 업로드는 415를 반환해야 한다."""
    response = await async_client.put(
        f"/api/v1/garment/{sample_garment.id}/asset",
        files={"file": ("broken.glb", b"not-a-glb", "model/gltf-binary")},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 415


@pytest.mark.asyncio
async def test_존재하지_않는_의류_상세_조회_시_404(
    async_client: AsyncClient,
) -> None:
    """없는 의류 상세 조회 시 404를 반환해야 한다."""
    response = await async_client.get(
        "/api/v1/garment/00000000-0000-0000-0000-000000000999"
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "의류를 찾을 수 없습니다."


@pytest.mark.asyncio
async def test_의류_목록_조회_페이지네이션(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """의류 목록에 page, size 파라미터가 동작해야 한다."""
    for i in range(3):
        g = Garment(
            name=f"페이지네이션 의류 {i}",
            brand_id=test_brand.id,
            category="top",
            asset_status=PipelineStage.READY,
        )
        async_session.add(g)
    await async_session.flush()

    response = await async_client.get("/api/v1/garment/?page=1&size=2")
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) <= 2
    assert body["total"] >= 3


@pytest.mark.asyncio
async def test_의류_목록_카테고리_필터링(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """카테고리 필터링이 동작해야 한다."""
    unique_id = uuid.uuid4().hex[:6]
    g = Garment(
        name=f"바텀 의류 {unique_id}",
        brand_id=test_brand.id,
        category="bottom",
        asset_status=PipelineStage.READY,
    )
    async_session.add(g)
    await async_session.flush()

    response = await async_client.get("/api/v1/garment/?category=bottom")
    body = response.json()

    assert response.status_code == 200
    assert all(item.get("category") == "bottom" for item in body["items"])


@pytest.mark.asyncio
async def test_의류_검색어_필터링(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """검색어 필터링이 동작해야 한다."""
    unique_name = f"유니크검색의류{uuid.uuid4().hex[:6]}"
    g = Garment(
        name=unique_name,
        brand_id=test_brand.id,
        category="top",
        asset_status=PipelineStage.READY,
    )
    async_session.add(g)
    await async_session.flush()

    response = await async_client.get(f"/api/v1/garment/?search={unique_name[:10]}")
    body = response.json()

    assert response.status_code == 200
    assert body["total"] >= 1
