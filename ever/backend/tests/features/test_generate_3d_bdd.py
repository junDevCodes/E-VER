"""내부 generate-3d 요청 흐름 BDD 테스트이다."""

from __future__ import annotations

import asyncio
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pytest_bdd import given, scenario, then, when
from sqlalchemy.ext.asyncio import AsyncSession

import app.api.garment as garment_api
import app.services.generate_3d as generate_3d_service
import app.services.pipeline as pipeline_service
from app.core.config import UPLOAD_DIR
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_image import GarmentImage
from app.schemas.garment import PipelineStage

_FEATURE_FILE = str(Path(__file__).resolve().parent / "generate_3d.feature")
_GENERATE_3D_ENDPOINT = "/api/v1/garment/{garment_id}/generate-3d"
_PIPELINE_ENDPOINT = "/api/v1/pipeline/{garment_id}"


@scenario(_FEATURE_FILE, "feature flag가 비활성화되면 generate-3d 요청이 차단된다")
def test_feature_flag가_비활성화되면_generate_3d_요청이_차단된다() -> None:
    """feature flag 비활성 시 404 차단을 검증한다."""


@scenario(_FEATURE_FILE, "정면/후면 이미지가 모두 있으면 generate-3d 요청이 시작된다")
def test_정면_후면_이미지가_모두_있으면_generate_3d_요청이_시작된다() -> None:
    """이미지 전제 조건이 충족되면 요청이 수락되어야 한다."""


@scenario(_FEATURE_FILE, "정면 이미지만 있어도 generate-3d 요청이 시작된다")
def test_정면_이미지만_있어도_generate_3d_요청이_시작된다() -> None:
    """정면 이미지만 있어도 요청이 수락되어야 한다."""


@scenario(
    _FEATURE_FILE,
    "처리 중인 의류에 다시 generate-3d를 요청하면 409를 반환한다",
)
def test_처리_중인_의류에_다시_generate_3d를_요청하면_409를_반환한다() -> None:
    """중복 요청 방지를 검증한다."""


@pytest.fixture
def 시나리오_문맥() -> dict[str, object]:
    """시나리오 간 공유 상태를 저장한다."""
    return {}


async def _테스트_의류를_생성한다(
    async_session: AsyncSession,
    test_brand: Brand,
    *,
    include_back_image: bool,
    asset_status: str = PipelineStage.UPLOADED,
) -> Garment:
    """generate-3d 테스트용 의류와 이미지를 생성한다."""
    garment = Garment(
        id=uuid.uuid4(),
        brand_id=test_brand.id,
        name="BDD generate-3d 의류",
        category="top",
        asset_status=asset_status,
    )
    async_session.add(garment)
    await async_session.flush()

    image_specs = [("front", 0)]
    if include_back_image:
        image_specs.append(("back", 1))

    for image_type, sort_order in image_specs:
        filename = f"{garment.id}_{image_type}.png"
        (UPLOAD_DIR / filename).write_bytes(b"\x89PNG\r\n\x1a\nbdd")
        async_session.add(
            GarmentImage(
                garment_id=garment.id,
                image_url=f"/static/uploads/{filename}",
                image_type=image_type,
                is_primary=(image_type == "front"),
                sort_order=sort_order,
            )
        )

    await async_session.commit()
    return garment


@given("정면/후면 이미지가 모두 준비된 의류가 있다")
def 정면_후면_이미지가_모두_준비된_의류가_있다(
    event_loop: asyncio.AbstractEventLoop,
    async_session: AsyncSession,
    test_brand: Brand,
    시나리오_문맥: dict[str, object],
) -> None:
    """front/back 이미지가 있는 의류를 준비한다."""
    garment = event_loop.run_until_complete(
        _테스트_의류를_생성한다(
            async_session,
            test_brand,
            include_back_image=True,
        )
    )
    시나리오_문맥["garment_id"] = str(garment.id)


@given("정면 이미지만 준비된 의류가 있다")
def 정면_이미지만_준비된_의류가_있다(
    event_loop: asyncio.AbstractEventLoop,
    async_session: AsyncSession,
    test_brand: Brand,
    시나리오_문맥: dict[str, object],
) -> None:
    """back 이미지가 없는 의류를 준비한다."""
    garment = event_loop.run_until_complete(
        _테스트_의류를_생성한다(
            async_session,
            test_brand,
            include_back_image=False,
        )
    )
    시나리오_문맥["garment_id"] = str(garment.id)


@given("처리 중인 generate-3d 의류가 있다")
def 처리_중인_generate_3d_의류가_있다(
    event_loop: asyncio.AbstractEventLoop,
    async_session: AsyncSession,
    test_brand: Brand,
    시나리오_문맥: dict[str, object],
) -> None:
    """이미 TRELLIS 대기 상태인 의류를 준비한다."""
    garment = event_loop.run_until_complete(
        _테스트_의류를_생성한다(
            async_session,
            test_brand,
            include_back_image=True,
            asset_status=PipelineStage.TRELLIS_PENDING,
        )
    )
    시나리오_문맥["garment_id"] = str(garment.id)


@given("generate-3d feature flag가 비활성화되어 있다")
def generate_3d_feature_flag가_비활성화되어_있다(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """feature flag를 끈다."""
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: False)


@given("generate-3d feature flag가 활성화되어 있다")
def generate_3d_feature_flag가_활성화되어_있다(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """feature flag를 켠다."""
    monkeypatch.setattr(garment_api, "is_generate_3d_enabled", lambda: True)
    monkeypatch.setattr(
        generate_3d_service,
        "ensure_generate_3d_runtime_ready",
        lambda: None,
    )


@when("generate-3d API를 호출한다")
def generate_3d_api를_호출한다(
    client: TestClient,
    admin_token: str,
    monkeypatch: pytest.MonkeyPatch,
    시나리오_문맥: dict[str, object],
) -> None:
    """generate-3d 요청을 보낸다."""
    scheduled: dict[str, object] = {}

    def fake_start_full_pipeline(
        garment_id: str,
        input_glb_path: Path,
        category: str = "dress",
        image_path: Path | None = None,
        front_path: Path | None = None,
        back_path: Path | None = None,
    ) -> object:
        scheduled["garment_id"] = garment_id
        scheduled["input_glb_path"] = str(input_glb_path)
        scheduled["category"] = category
        scheduled["image_path"] = str(image_path) if image_path is not None else None
        return object()

    monkeypatch.setattr(
        pipeline_service,
        "start_full_pipeline",
        fake_start_full_pipeline,
    )

    response = client.post(
        _GENERATE_3D_ENDPOINT.format(garment_id=시나리오_문맥["garment_id"]),
        json={"include_measurements": True, "target_fit_types": ["regular"]},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    시나리오_문맥["response"] = response
    시나리오_문맥["scheduled"] = scheduled


@then("상태 코드는 404여야 한다")
def 상태_코드는_404여야_한다(시나리오_문맥: dict[str, object]) -> None:
    """feature flag 비활성 시 404여야 한다."""
    assert 시나리오_문맥["response"].status_code == 404


@then("상태 코드는 202여야 한다")
def 상태_코드는_202여야_한다(시나리오_문맥: dict[str, object]) -> None:
    """요청 시작 시 202를 반환해야 한다."""
    response = 시나리오_문맥["response"]
    scheduled = 시나리오_문맥["scheduled"]

    assert response.status_code == 202
    assert response.json()["status_url"] == _PIPELINE_ENDPOINT.format(
        garment_id=시나리오_문맥["garment_id"]
    )
    assert scheduled["garment_id"] == 시나리오_문맥["garment_id"]


@then('asset_status는 "trellis_pending"이어야 한다')
def asset_status는_trellis_pending이어야_한다(
    시나리오_문맥: dict[str, object],
) -> None:
    """응답 asset_status는 trellis_pending이어야 한다."""
    assert 시나리오_문맥["response"].json()["asset_status"] == "trellis_pending"


@then('pipeline 상태 조회 시 "trellis_pending"이어야 한다')
def pipeline_상태_조회_시_trellis_pending이어야_한다(
    client: TestClient,
    admin_token: str,
    시나리오_문맥: dict[str, object],
) -> None:
    """pipeline 조회 API도 trellis_pending을 반환해야 한다."""
    response = client.get(
        _PIPELINE_ENDPOINT.format(garment_id=시나리오_문맥["garment_id"]),
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 200
    assert response.json()["asset_status"] == "trellis_pending"


@then("상태 코드는 400여야 한다")
def 상태_코드는_400여야_한다(시나리오_문맥: dict[str, object]) -> None:
    """필수 이미지가 부족하면 400이어야 한다."""
    assert 시나리오_문맥["response"].status_code == 400


@then("상태 코드는 409여야 한다")
def 상태_코드는_409여야_한다(시나리오_문맥: dict[str, object]) -> None:
    """이미 처리 중인 경우 409여야 한다."""
    assert 시나리오_문맥["response"].status_code == 409
