"""의류 상세 API 통합 테스트를 제공한다."""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_image import GarmentImage
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.schemas.garment import AssetStatus


BASE_URL = "/api/v1/garment"


@pytest_asyncio.fixture
async def brand_for_detail(async_session: AsyncSession) -> Brand:
    """테스트용 브랜드를 생성한다."""
    brand = Brand(
        name="디테일테스트브랜드",
        logo_url="/logos/detail.png",
        website_url="https://detail.co.kr",
    )
    async_session.add(brand)
    await async_session.flush()
    return brand


@pytest_asyncio.fixture
async def garment_with_relations(
    async_session: AsyncSession,
    brand_for_detail: Brand,
) -> Garment:
    """이미지와 변형을 가진 의류를 생성한다."""
    garment = Garment(
        name="테스트 티셔츠",
        category="top",
        occlusion_hint="upper_body",
        description="통합 테스트용 티셔츠",
        brand_id=brand_for_detail.id,
        asset_status=AssetStatus.READY,
        model_url="/static/glb/test.glb",
    )
    async_session.add(garment)
    await async_session.flush()

    # 이미지 2장 추가
    img1 = GarmentImage(
        garment_id=garment.id,
        image_url="/images/front.jpg",
        image_type="front",
        sort_order=0,
        is_primary=True,
    )
    img2 = GarmentImage(
        garment_id=garment.id,
        image_url="/images/back.jpg",
        image_type="back",
        sort_order=1,
        is_primary=False,
    )
    async_session.add_all([img1, img2])

    # 사이즈 + 변형 추가
    size_m = GarmentSize(
        garment_id=garment.id,
        size="M",
        fit_type="regular",
        shoulder_width_cm=44.0,
        chest_cm=96.0,
        total_length_cm=68.0,
    )
    async_session.add(size_m)
    await async_session.flush()

    variant = GarmentVariant(
        garment_id=garment.id,
        garment_size_id=size_m.id,
        color="white",
        pattern="solid",
        is_default=True,
        model_url="/static/glb/test_white_m.glb",
    )
    async_session.add(variant)
    await async_session.flush()

    return garment


@pytest_asyncio.fixture
async def garment_no_relations(
    async_session: AsyncSession,
    brand_for_detail: Brand,
) -> Garment:
    """이미지와 변형이 없는 의류를 생성한다."""
    garment = Garment(
        name="빈 의류",
        category="bottom",
        brand_id=brand_for_detail.id,
        asset_status=AssetStatus.UPLOADED,
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


class TestGarmentDetail:
    """GET /api/v1/garment/{id} 상세 응답을 검증한다."""

    @pytest.mark.asyncio
    async def test_상세_응답에_brand_객체가_포함된다(
        self, async_client: AsyncClient, garment_with_relations: Garment
    ):
        response = await async_client.get(
            f"{BASE_URL}/{garment_with_relations.id}"
        )

        assert response.status_code == 200
        data = response.json()
        assert "brand" in data
        assert data["brand"]["name"] == "디테일테스트브랜드"
        assert data["brand"]["logo_url"] == "/logos/detail.png"
        assert "id" in data["brand"]

    @pytest.mark.asyncio
    async def test_상세_응답에_images_배열이_포함된다(
        self, async_client: AsyncClient, garment_with_relations: Garment
    ):
        response = await async_client.get(
            f"{BASE_URL}/{garment_with_relations.id}"
        )

        assert response.status_code == 200
        data = response.json()
        assert "images" in data
        assert len(data["images"]) == 2

        front_img = next(i for i in data["images"] if i["image_type"] == "front")
        assert front_img["image_url"] == "/images/front.jpg"
        assert front_img["sort_order"] == 0
        assert front_img["is_primary"] is True

    @pytest.mark.asyncio
    async def test_상세_응답에_variants_배열이_포함된다(
        self, async_client: AsyncClient, garment_with_relations: Garment
    ):
        response = await async_client.get(
            f"{BASE_URL}/{garment_with_relations.id}"
        )

        assert response.status_code == 200
        data = response.json()
        assert "variants" in data
        assert len(data["variants"]) == 1

        variant = data["variants"][0]
        assert variant["color"] == "white"
        assert variant["pattern"] == "solid"
        assert variant["is_default"] is True
        assert variant["model_url"] == "/static/glb/test_white_m.glb"

    @pytest.mark.asyncio
    async def test_variant에_garment_size_실측_치수가_포함된다(
        self, async_client: AsyncClient, garment_with_relations: Garment
    ):
        response = await async_client.get(
            f"{BASE_URL}/{garment_with_relations.id}"
        )

        variant = response.json()["variants"][0]
        assert variant["size"] == "M"
        assert variant["fit_type"] == "regular"
        assert variant["shoulder_width_cm"] == 44.0
        assert variant["chest_cm"] == 96.0
        assert variant["total_length_cm"] == 68.0

    @pytest.mark.asyncio
    async def test_이미지_변형_없는_의류는_빈_배열을_반환한다(
        self, async_client: AsyncClient, garment_no_relations: Garment
    ):
        response = await async_client.get(
            f"{BASE_URL}/{garment_no_relations.id}"
        )

        assert response.status_code == 200
        data = response.json()
        assert data["images"] == []
        assert data["variants"] == []
        assert data["brand"]["name"] == "디테일테스트브랜드"

    @pytest.mark.asyncio
    async def test_존재하지_않는_의류_조회_시_404를_반환한다(
        self, async_client: AsyncClient
    ):
        fake_id = uuid.uuid4()
        response = await async_client.get(f"{BASE_URL}/{fake_id}")

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_기존_필드도_유지된다(
        self, async_client: AsyncClient, garment_with_relations: Garment
    ):
        response = await async_client.get(
            f"{BASE_URL}/{garment_with_relations.id}"
        )

        data = response.json()
        assert data["name"] == "테스트 티셔츠"
        assert data["category"] == "top"
        assert data["occlusion_hint"] == "upper_body"
        assert data["description"] == "통합 테스트용 티셔츠"
        assert data["asset_status"] == "ready"
        assert data["model_url"] == "/static/glb/test.glb"
        assert "id" in data
        assert "created_at" in data

    @pytest.mark.asyncio
    async def test_detail_hides_internal_tpose_images(
        self,
        async_client: AsyncClient,
        async_session: AsyncSession,
        brand_for_detail: Brand,
    ):
        """상세 응답에서 내부 tpose 이미지는 숨겨져야 한다."""
        garment = Garment(
            name="tpose 필터 테스트",
            category="top",
            brand_id=brand_for_detail.id,
            asset_status=AssetStatus.UPLOADED,
        )
        async_session.add(garment)
        await async_session.flush()

        # source front 이미지
        source_img = GarmentImage(
            garment_id=garment.id,
            image_url="/images/source_front.jpg",
            image_type="front",
            sort_order=0,
            is_primary=True,
        )
        # internal tpose_front 이미지 (숨겨져야 한다)
        tpose_img = GarmentImage(
            garment_id=garment.id,
            image_url="/images/tpose_front.jpg",
            image_type="tpose_front",
            sort_order=1,
            is_primary=False,
        )
        async_session.add_all([source_img, tpose_img])
        await async_session.flush()

        response = await async_client.get(f"{BASE_URL}/{garment.id}")

        assert response.status_code == 200
        data = response.json()
        assert len(data["images"]) == 1
        assert data["images"][0]["image_type"] == "front"
        image_types = [img["image_type"] for img in data["images"]]
        assert "tpose_front" not in image_types
