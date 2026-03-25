"""브랜드 API 통합 테스트를 제공한다."""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand


BASE_URL = "/api/v1/brands"


@pytest_asyncio.fixture
async def sample_brand(async_session: AsyncSession) -> Brand:
    """테스트용 브랜드를 생성한다."""
    brand = Brand(
        name="테스트브랜드",
        logo_url="/logos/test.png",
        website_url="https://test.co.kr",
        contact_email="biz@test.co.kr",
    )
    async_session.add(brand)
    await async_session.flush()
    return brand


@pytest_asyncio.fixture
async def multiple_brands(async_session: AsyncSession) -> list[Brand]:
    """복수 브랜드를 생성한다."""
    brands = []
    for name in ["모던웨어", "클래식룩", "스트릿랩"]:
        brand = Brand(name=name)
        async_session.add(brand)
        brands.append(brand)
    await async_session.flush()
    return brands


class TestGetBrands:
    """GET /api/v1/brands 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_인증_없이_브랜드_목록을_조회할_수_있다(
        self, async_client: AsyncClient, multiple_brands: list[Brand]
    ):
        response = await async_client.get(BASE_URL)

        assert response.status_code == 200
        data = response.json()
        assert "items" in data
        assert "total" in data
        assert data["total"] >= 3

    @pytest.mark.asyncio
    async def test_검색어로_브랜드를_필터링한다(
        self, async_client: AsyncClient, multiple_brands: list[Brand]
    ):
        response = await async_client.get(BASE_URL, params={"search": "모던"})

        assert response.status_code == 200
        data = response.json()
        assert data["total"] >= 1
        assert any("모던" in item["name"] for item in data["items"])

    @pytest.mark.asyncio
    async def test_페이지네이션이_동작한다(
        self, async_client: AsyncClient, multiple_brands: list[Brand]
    ):
        response = await async_client.get(
            BASE_URL, params={"page": 1, "per_page": 2}
        )

        assert response.status_code == 200
        data = response.json()
        assert data["per_page"] == 2
        assert len(data["items"]) <= 2

    @pytest.mark.asyncio
    async def test_빈_목록도_정상_응답한다(self, async_client: AsyncClient):
        response = await async_client.get(BASE_URL)

        assert response.status_code == 200
        data = response.json()
        assert data["items"] == [] or isinstance(data["items"], list)


class TestGetBrandDetail:
    """GET /api/v1/brands/{id} 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_브랜드_상세를_조회한다(
        self, async_client: AsyncClient, sample_brand: Brand
    ):
        response = await async_client.get(f"{BASE_URL}/{sample_brand.id}")

        assert response.status_code == 200
        data = response.json()
        assert data["name"] == "테스트브랜드"
        assert data["logo_url"] == "/logos/test.png"
        assert data["website_url"] == "https://test.co.kr"
        assert data["contact_email"] == "biz@test.co.kr"
        assert data["is_active"] is True

    @pytest.mark.asyncio
    async def test_존재하지_않는_브랜드_조회_시_404를_반환한다(
        self, async_client: AsyncClient
    ):
        fake_id = uuid.uuid4()
        response = await async_client.get(f"{BASE_URL}/{fake_id}")

        assert response.status_code == 404


class TestCreateBrand:
    """POST /api/v1/brands 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_관리자가_브랜드를_생성한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "name": "새브랜드",
                "website_url": "https://new.co.kr",
                "contact_email": "info@new.co.kr",
            },
        )

        assert response.status_code == 201
        data = response.json()
        assert data["name"] == "새브랜드"
        assert data["website_url"] == "https://new.co.kr"
        assert data["is_active"] is True
        assert "id" in data
        assert "created_at" in data

    @pytest.mark.asyncio
    async def test_이름만으로_브랜드를_생성할_수_있다(
        self, async_client: AsyncClient, admin_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": "미니멀브랜드"},
        )

        assert response.status_code == 201
        data = response.json()
        assert data["name"] == "미니멀브랜드"
        assert data["logo_url"] is None

    @pytest.mark.asyncio
    async def test_일반_사용자는_브랜드_생성_불가하다(
        self, async_client: AsyncClient, user_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {user_token}"},
            json={"name": "거부대상"},
        )

        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_인증_없이_브랜드_생성_불가하다(self, async_client: AsyncClient):
        response = await async_client.post(
            BASE_URL,
            json={"name": "인증없음"},
        )

        assert response.status_code == 401

    @pytest.mark.asyncio
    async def test_빈_이름은_검증_에러를_반환한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": "   "},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_중복_브랜드명_생성_시_409를_반환한다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        response = await async_client.post(
            BASE_URL,
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": sample_brand.name.lower()},
        )

        assert response.status_code == 409
        assert response.json()["detail"] == "이미 사용 중인 업체명입니다."


class TestUpdateBrand:
    """PUT /api/v1/brands/{id} 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_관리자가_브랜드명을_수정한다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        response = await async_client.put(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": "수정된브랜드"},
        )

        assert response.status_code == 200
        assert response.json()["name"] == "수정된브랜드"

    @pytest.mark.asyncio
    async def test_부분_수정이_동작한다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        response = await async_client.put(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"website_url": "https://updated.co.kr"},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["website_url"] == "https://updated.co.kr"
        assert data["name"] == "테스트브랜드"

    @pytest.mark.asyncio
    async def test_존재하지_않는_브랜드_수정_시_404를_반환한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        fake_id = uuid.uuid4()
        response = await async_client.put(
            f"{BASE_URL}/{fake_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": "없는브랜드"},
        )

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_일반_사용자는_브랜드_수정_불가하다(
        self, async_client: AsyncClient, user_token: str, sample_brand: Brand
    ):
        response = await async_client.put(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {user_token}"},
            json={"name": "수정시도"},
        )

        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_공백_브랜드명_수정_시_422를_반환한다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        response = await async_client.put(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": "   "},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_null_브랜드명_수정_시_422를_반환한다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        response = await async_client.put(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": None},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_null_활성_상태_수정_시_422를_반환한다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        response = await async_client.put(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_active": None},
        )

        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_다른_활성_브랜드명과_중복되게_수정하면_409를_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        async_session: AsyncSession,
        sample_brand: Brand,
    ):
        other_brand = Brand(name="다른브랜드")
        async_session.add(other_brand)
        await async_session.flush()

        response = await async_client.put(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"name": other_brand.name.upper()},
        )

        assert response.status_code == 409
        assert response.json()["detail"] == "이미 사용 중인 업체명입니다."


class TestDeleteBrand:
    """DELETE /api/v1/brands/{id} 엔드포인트를 검증한다."""

    @pytest.mark.asyncio
    async def test_관리자가_브랜드를_소프트_삭제한다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        response = await async_client.delete(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )

        assert response.status_code == 204

        # 삭제 후 상세 조회 시 비활성 상태 확인
        detail = await async_client.get(f"{BASE_URL}/{sample_brand.id}")
        assert detail.status_code == 200
        assert detail.json()["is_active"] is False

    @pytest.mark.asyncio
    async def test_삭제된_브랜드는_목록에_노출되지_않는다(
        self, async_client: AsyncClient, admin_token: str, sample_brand: Brand
    ):
        await async_client.delete(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )

        list_response = await async_client.get(BASE_URL)
        data = list_response.json()
        brand_ids = [item["id"] for item in data["items"]]
        assert str(sample_brand.id) not in brand_ids

    @pytest.mark.asyncio
    async def test_존재하지_않는_브랜드_삭제_시_404를_반환한다(
        self, async_client: AsyncClient, admin_token: str
    ):
        fake_id = uuid.uuid4()
        response = await async_client.delete(
            f"{BASE_URL}/{fake_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )

        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_일반_사용자는_브랜드_삭제_불가하다(
        self, async_client: AsyncClient, user_token: str, sample_brand: Brand
    ):
        response = await async_client.delete(
            f"{BASE_URL}/{sample_brand.id}",
            headers={"Authorization": f"Bearer {user_token}"},
        )

        assert response.status_code == 403
