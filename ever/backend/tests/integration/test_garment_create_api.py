"""의류 JSON 생성 API 통합 테스트이다.

T203: `/garments` 생성 API를 brand/category/material/description 중심으로 재작성.
vendor/manager/admin RBAC와 브랜드 스코핑을 검증한다.
"""

from __future__ import annotations

import io
import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.garment import Garment
from app.models.user import User
from app.schemas.garment import AssetStatus


def _make_png_bytes() -> bytes:
    """최소 유효 PNG 바이트를 생성한다."""
    return (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01"
        b"\r\n\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )


@pytest_asyncio.fixture
async def rbac_test_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """RBAC 테스트용 의류를 생성한다."""
    garment = Garment(
        name="RBAC 테스트 의류",
        brand_id=test_brand.id,
        category="top",
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


# ── admin 생성 ─────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_admin이_JSON으로_상품을_생성한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """admin이 JSON 요청으로 의류를 생성하면 201과 전체 GarmentResponse를 반환해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": "기본 티셔츠",
        "category": "top",
        "description": "편안한 면 소재의 기본 티셔츠",
        "material": "cotton",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()

    assert response.status_code == 201
    assert body["name"] == "기본 티셔츠"
    assert body["category"] == "top"
    assert body["description"] == "편안한 면 소재의 기본 티셔츠"
    assert body["material"] == "cotton"
    assert body["brand_id"] == str(test_brand.id)
    assert body["asset_status"] == AssetStatus.UPLOADED.value
    assert body["is_active"] is True
    assert "id" in body
    assert "created_at" in body
    assert "updated_at" in body

    # DB 검증
    created = await async_session.get(Garment, uuid.UUID(body["id"]))
    assert created is not None
    assert created.name == "기본 티셔츠"


@pytest.mark.asyncio
async def test_admin이_선택_필드를_포함하여_생성한다(
    async_client: AsyncClient,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """admin이 thumbnail_url, model_url, price 등 선택 필드를 포함하여 생성해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": "프리미엄 재킷",
        "category": "outer",
        "description": "고급 울 소재 재킷",
        "material": "wool",
        "price": 129000,
        "external_url": "https://shop.example.com/jacket",
        "thumbnail_url": "/assets/thumbnails/jacket.jpg",
        "model_url": "/assets/models/jacket.glb",
        "occlusion_hint": "upper_body",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()

    assert response.status_code == 201
    assert body["price"] == "129000"  # Decimal → 문자열
    assert body["external_url"] == "https://shop.example.com/jacket"
    assert body["thumbnail_url"] == "/assets/thumbnails/jacket.jpg"
    assert body["model_url"] == "/assets/models/jacket.glb"
    assert body["occlusion_hint"] == "upper_body"


# ── vendor 브랜드 스코핑 ───────────────────────────────────────────


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_상품을_생성한다(
    async_client: AsyncClient,
    vendor_token: str,
    vendor_user: User,
    test_brand: Brand,
) -> None:
    """vendor가 자기 브랜드 ID로 생성하면 201을 반환해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": "벤더 티셔츠",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    body = response.json()

    assert response.status_code == 201
    assert body["brand_id"] == str(test_brand.id)


@pytest.mark.asyncio
async def test_vendor가_brand_id_생략_시_자기_브랜드_자동_적용(
    async_client: AsyncClient,
    vendor_token: str,
    vendor_user: User,
    test_brand: Brand,
) -> None:
    """vendor가 brand_id를 생략하면 자기 브랜드가 자동 적용되어야 한다."""
    payload = {
        "name": "자동 브랜드 티셔츠",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    body = response.json()

    assert response.status_code == 201
    assert body["brand_id"] == str(test_brand.id)


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_상품_생성_시_403(
    async_client: AsyncClient,
    vendor_token: str,
    other_brand: Brand,
) -> None:
    """vendor가 다른 브랜드의 brand_id로 생성을 시도하면 403을 반환해야 한다."""
    payload = {
        "brand_id": str(other_brand.id),
        "name": "다른 브랜드 티셔츠",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert response.status_code == 403


# ── manager 생성 ───────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_manager가_상품을_생성한다(
    async_client: AsyncClient,
    manager_token: str,
    test_brand: Brand,
) -> None:
    """manager가 brand_id를 지정하여 생성하면 201을 반환해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": "매니저 생성 드레스",
        "category": "dress",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 201
    assert response.json()["category"] == "dress"


@pytest.mark.asyncio
async def test_manager가_brand_id_누락_시_400(
    async_client: AsyncClient,
    manager_token: str,
) -> None:
    """manager가 brand_id를 생략하면 400을 반환해야 한다."""
    payload = {
        "name": "brand_id 없는 상품",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 400


# ── 권한 거부 ──────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_일반_사용자가_상품_생성_시_403(
    async_client: AsyncClient,
    user_token: str,
    test_brand: Brand,
) -> None:
    """일반 사용자(user 역할)가 생성을 시도하면 403을 반환해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": "일반 사용자 시도",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_일반_사용자가_이미지_업로드_시_403(
    async_client: AsyncClient,
    user_token: str,
    rbac_test_garment: Garment,
) -> None:
    """일반 사용자(user 역할)가 이미지 업로드를 시도하면 403을 반환해야 한다."""
    png_data = _make_png_bytes()
    response = await async_client.post(
        f"/api/v1/garment/{rbac_test_garment.id}/images",
        data={"image_type": "front"},
        files=[("files", ("test.png", io.BytesIO(png_data), "image/png"))],
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_일반_사용자가_사이즈_등록_시_403(
    async_client: AsyncClient,
    user_token: str,
    rbac_test_garment: Garment,
) -> None:
    """일반 사용자(user 역할)가 사이즈 등록을 시도하면 403을 반환해야 한다."""
    payload = {
        "sizes": [
            {"size": "M", "fit_type": "regular"},
        ],
    }

    response = await async_client.post(
        f"/api/v1/garment/{rbac_test_garment.id}/sizes",
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_상품_생성_시_401(
    async_client: AsyncClient,
) -> None:
    """인증 토큰 없이 생성을 시도하면 401을 반환해야 한다."""
    payload = {
        "name": "인증 없는 시도",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
    )

    assert response.status_code == 401


# ── 유효성 검증 ────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_필수_필드_name_누락_시_422(
    async_client: AsyncClient,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """name 필드가 없으면 422를 반환해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_잘못된_카테고리_시_422(
    async_client: AsyncClient,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """허용되지 않은 카테고리 값이면 422를 반환해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": "잘못된 카테고리 상품",
        "category": "invalid_category",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_존재하지_않는_brand_id로_생성_시_404(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """존재하지 않는 brand_id로 생성하면 404를 반환해야 한다."""
    fake_brand_id = str(uuid.uuid4())
    payload = {
        "brand_id": fake_brand_id,
        "name": "없는 브랜드 상품",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_공백_이름으로_생성_시_422(
    async_client: AsyncClient,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """이름이 공백만으로 구성되면 422를 반환해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": "   ",
        "category": "top",
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


# ── 모든 카테고리 ──────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("category", ["top", "bottom", "dress", "outer", "accessory"])
async def test_모든_허용_카테고리로_생성_가능(
    async_client: AsyncClient,
    admin_token: str,
    test_brand: Brand,
    category: str,
) -> None:
    """허용된 5개 카테고리 모두 생성이 가능해야 한다."""
    payload = {
        "brand_id": str(test_brand.id),
        "name": f"{category} 테스트 상품",
        "category": category,
    }

    response = await async_client.post(
        "/api/v1/garment/",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 201
    assert response.json()["category"] == category
