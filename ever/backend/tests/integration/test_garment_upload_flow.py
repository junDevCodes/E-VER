"""상품 업로드 전체 흐름 통합 테스트를 정의한다.

T217: garment/image/variant/asset upload 흐름의 API 테스트

Feature: 상품 업로드 전체 흐름
  - upload 엔드포인트에 material, price, external_url 확장 필드를 검증한다.
  - 생성 → 이미지 업로드 → 변형 등록 → 에셋 연결 전체 흐름을 검증한다.
"""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from sqlalchemy import select

from app.core.config import GLB_DIR
from app.models.brand import Brand
from app.models.garment_image import GarmentImage
from app.models.user import User
from app.services import pipeline as pipeline_service

BASE = "/api/v1/garment"


@pytest.fixture(autouse=True)
def _ensure_sample_glb() -> None:
    """upload 엔드포인트의 legacy stub 흐름에 필요한 sample GLB 파일을 생성한다."""
    sample_glb_path = GLB_DIR / "sample_garment.glb"
    if not sample_glb_path.exists():
        sample_glb_path.parent.mkdir(parents=True, exist_ok=True)
        sample_glb_path.write_bytes(b"glTF\x02\x00\x00\x00" + b"\x00" * 100)


def _make_png_bytes(size: int = 100) -> bytes:
    """최소 유효 PNG 바이트를 생성한다."""
    minimal_png = (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01"
        b"\r\n\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    return minimal_png + b"\x00" * max(0, size - len(minimal_png))


def _make_glb_bytes(size: int = 100) -> bytes:
    """최소 유효 GLB 매직 바이트를 생성한다."""
    header = b"glTF\x02\x00\x00\x00"
    return header + b"\x00" * max(0, size - len(header))


async def _create_garment_json(
    client: AsyncClient,
    token: str,
    brand_id: uuid.UUID,
    *,
    name: str = "테스트 의류",
    category: str = "top",
    material: str | None = None,
    price: str | None = None,
    external_url: str | None = None,
) -> dict:
    """JSON 기반으로 의류를 생성하고 응답을 반환한다."""
    body: dict = {
        "name": name,
        "category": category,
        "brand_id": str(brand_id),
    }
    if material is not None:
        body["material"] = material
    if price is not None:
        body["price"] = price
    if external_url is not None:
        body["external_url"] = external_url

    response = await client.post(
        f"{BASE}/",
        json=body,
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 201, response.text
    return response.json()


# ── upload 엔드포인트 확장 필드 테스트 ──


class Test_업로드_확장_필드:
    """upload 엔드포인트의 material, price, external_url 필드를 검증한다."""

    @pytest.mark.asyncio
    async def test_material_price_external_url이_상품에_저장된다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """확장 필드가 포함된 상품을 upload 엔드포인트로 생성하고 상세 조회로 검증한다."""
        import app.services.pipeline as _ps

        monkeypatch.setattr(_ps, "start_asset_pipeline", lambda *a, **kw: None)

        response = await async_client.post(
            f"{BASE}/upload",
            data={
                "name": "확장 필드 테스트 의류",
                "category": "outer",
                "brand_id": str(test_brand.id),
                "material": "울 80%, 폴리에스터 20%",
                "price": "129000",
                "external_url": "https://shop.example.com/jacket",
            },
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 202, response.text
        garment_id = response.json()["id"]

        # 상세 조회로 저장된 값을 검증
        detail = await async_client.get(f"{BASE}/{garment_id}")
        assert detail.status_code == 200
        data = detail.json()
        assert data["material"] == "울 80%, 폴리에스터 20%"
        assert data["price"] == "129000.00"
        assert data["external_url"] == "https://shop.example.com/jacket"
        assert data["category"] == "outer"

    @pytest.mark.asyncio
    async def test_확장_필드_없이도_상품이_생성된다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """material, price, external_url 없이도 정상 생성되어야 한다."""
        import app.services.pipeline as _ps

        monkeypatch.setattr(_ps, "start_asset_pipeline", lambda *a, **kw: None)

        response = await async_client.post(
            f"{BASE}/upload",
            data={
                "name": "기본 필드만 테스트",
                "category": "top",
                "brand_id": str(test_brand.id),
            },
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 202
        garment_id = response.json()["id"]

        detail = await async_client.get(f"{BASE}/{garment_id}")
        data = detail.json()
        assert data["material"] is None
        assert data["price"] is None
        assert data["external_url"] is None

    @pytest.mark.asyncio
    async def test_빈_문자열_확장_필드는_null로_저장된다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """빈 문자열이나 공백만 있는 확장 필드는 null로 저장되어야 한다."""
        import app.services.pipeline as _ps

        monkeypatch.setattr(_ps, "start_asset_pipeline", lambda *a, **kw: None)

        response = await async_client.post(
            f"{BASE}/upload",
            data={
                "name": "빈 확장 필드 테스트",
                "category": "top",
                "brand_id": str(test_brand.id),
                "material": "   ",
                "price": "",
                "external_url": "  ",
            },
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 202
        garment_id = response.json()["id"]

        detail = await async_client.get(f"{BASE}/{garment_id}")
        data = detail.json()
        assert data["material"] is None
        assert data["price"] is None
        assert data["external_url"] is None

    @pytest.mark.asyncio
    async def test_유효하지_않은_가격이면_400을_반환한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """price가 숫자가 아니면 400 에러를 반환해야 한다."""
        import app.services.pipeline as _ps

        monkeypatch.setattr(_ps, "start_asset_pipeline", lambda *a, **kw: None)

        response = await async_client.post(
            f"{BASE}/upload",
            data={
                "name": "잘못된 가격 테스트",
                "category": "top",
                "brand_id": str(test_brand.id),
                "price": "abc",
            },
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 400


# ── 상품 생성 → 이미지 → 변형 전체 흐름 테스트 ──


class Test_상품_운영_전체_흐름:
    """생성 → 이미지 업로드 → 변형 등록 → 에셋 연결 전체 흐름을 검증한다."""

    @pytest.mark.asyncio
    async def test_JSON_생성_후_이미지와_변형을_추가한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
    ) -> None:
        """상품을 생성하고, 이미지를 업로드하고, 변형을 추가하는 전체 흐름."""
        # 1단계: 상품 생성
        garment = await _create_garment_json(
            async_client,
            admin_token,
            test_brand.id,
            name="전체 흐름 테스트 셔츠",
            category="top",
            material="면 100%",
        )
        garment_id = garment["id"]
        assert garment["name"] == "전체 흐름 테스트 셔츠"
        assert garment["material"] == "면 100%"

        # 2단계: 정면 이미지 2장 업로드
        png_data = _make_png_bytes(200)
        img_response = await async_client.post(
            f"{BASE}/{garment_id}/images",
            data={"image_type": "front"},
            files=[
                ("files", ("front1.png", png_data, "image/png")),
                ("files", ("front2.png", png_data, "image/png")),
            ],
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert img_response.status_code == 201
        images = img_response.json()
        assert len(images) == 2
        # 첫 번째 이미지가 대표여야 한다
        assert images[0]["is_primary"] is True

        # 3단계: 변형 등록 (M 사이즈)
        v1_response = await async_client.post(
            f"{BASE}/{garment_id}/variants",
            json={
                "color": "화이트",
                "size": "M",
                "fit_type": "regular",
                "shoulder_width_cm": 44.0,
                "chest_cm": 98.0,
                "total_length_cm": 70.0,
            },
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert v1_response.status_code == 201
        v1 = v1_response.json()
        assert v1["color"] == "화이트"
        assert v1["size"] == "M"
        assert v1["shoulder_width_cm"] == 44.0

        # 4단계: 추가 변형 등록 (L 사이즈)
        v2_response = await async_client.post(
            f"{BASE}/{garment_id}/variants",
            json={
                "color": "화이트",
                "size": "L",
                "fit_type": "regular",
                "shoulder_width_cm": 46.0,
                "chest_cm": 104.0,
                "total_length_cm": 73.0,
            },
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert v2_response.status_code == 201

        # 5단계: 상세 조회로 전체 데이터 검증
        detail = await async_client.get(f"{BASE}/{garment_id}")
        assert detail.status_code == 200
        data = detail.json()
        assert data["name"] == "전체 흐름 테스트 셔츠"
        assert data["material"] == "면 100%"
        assert len(data["images"]) == 2
        assert len(data["variants"]) == 2
        # 변형 사이즈 확인
        sizes = sorted([v["size"] for v in data["variants"]])
        assert sizes == ["L", "M"]

    @pytest.mark.asyncio
    async def test_이미지_대표_지정과_정렬_순서_변경(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
    ) -> None:
        """이미지 업로드 후 대표 이미지 변경과 정렬 순서를 조작한다."""
        # 상품 생성
        garment = await _create_garment_json(
            async_client,
            admin_token,
            test_brand.id,
            name="이미지 관리 테스트",
        )
        garment_id = garment["id"]

        # 이미지 3장 업로드
        png_data = _make_png_bytes(200)
        img_response = await async_client.post(
            f"{BASE}/{garment_id}/images",
            data={"image_type": "front"},
            files=[
                ("files", ("img1.png", png_data, "image/png")),
                ("files", ("img2.png", png_data, "image/png")),
                ("files", ("img3.png", png_data, "image/png")),
            ],
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert img_response.status_code == 201
        images = img_response.json()
        img1_id, img2_id, img3_id = images[0]["id"], images[1]["id"], images[2]["id"]

        # 첫 번째가 대표
        assert images[0]["is_primary"] is True

        # 두 번째를 대표로 변경
        update_resp = await async_client.put(
            f"{BASE}/{garment_id}/images/{img2_id}",
            json={"is_primary": True},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert update_resp.status_code == 200
        assert update_resp.json()["is_primary"] is True

        # 목록 조회 시 대표가 먼저 정렬되어야 한다
        list_resp = await async_client.get(f"{BASE}/{garment_id}/images")
        assert list_resp.status_code == 200
        img_list = list_resp.json()
        assert img_list[0]["id"] == img2_id
        assert img_list[0]["is_primary"] is True

        # 세 번째 이미지의 정렬 순서 변경
        sort_resp = await async_client.put(
            f"{BASE}/{garment_id}/images/{img3_id}",
            json={"sort_order": 0},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert sort_resp.status_code == 200
        assert sort_resp.json()["sort_order"] == 0

    @pytest.mark.asyncio
    async def test_이미지_삭제와_변형_삭제(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
    ) -> None:
        """이미지와 변형을 삭제하면 상세에서 사라져야 한다."""
        garment = await _create_garment_json(
            async_client,
            admin_token,
            test_brand.id,
            name="삭제 흐름 테스트",
        )
        garment_id = garment["id"]

        # 이미지 1장 업로드
        png_data = _make_png_bytes(200)
        img_resp = await async_client.post(
            f"{BASE}/{garment_id}/images",
            data={"image_type": "detail"},
            files=[("files", ("detail.png", png_data, "image/png"))],
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert img_resp.status_code == 201
        img_id = img_resp.json()[0]["id"]

        # 변형 1개 등록
        v_resp = await async_client.post(
            f"{BASE}/{garment_id}/variants",
            json={"color": "블랙", "size": "S", "fit_type": "slim"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert v_resp.status_code == 201
        variant_id = v_resp.json()["id"]

        # 이미지 삭제
        del_img = await async_client.delete(
            f"{BASE}/{garment_id}/images/{img_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert del_img.status_code == 204

        # 변형 삭제
        del_var = await async_client.delete(
            f"{BASE}/{garment_id}/variants/{variant_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert del_var.status_code == 204

        # 상세 조회에서 비어야 한다
        detail = await async_client.get(f"{BASE}/{garment_id}")
        data = detail.json()
        assert len(data["images"]) == 0
        assert len(data["variants"]) == 0

    @pytest.mark.asyncio
    async def test_에셋_연결_후_상태가_rigging_pending으로_전환된다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """GLB 원본을 연결하면 asset_status가 rigging_pending으로 바뀌어야 한다."""
        monkeypatch.setattr(
            pipeline_service,
            "start_asset_pipeline",
            lambda *args, **kwargs: None,
        )
        garment = await _create_garment_json(
            async_client,
            admin_token,
            test_brand.id,
            name="에셋 연결 테스트",
        )
        garment_id = garment["id"]

        # GLB 에셋 연결
        glb_data = _make_glb_bytes(200)
        attach_resp = await async_client.put(
            f"{BASE}/{garment_id}/asset",
            files=[("file", ("model.glb", glb_data, "model/gltf-binary"))],
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert attach_resp.status_code == 200
        attach_data = attach_resp.json()
        assert "asset_url" in attach_data

        # 상세 조회에서 model_url과 asset_status 확인
        detail = await async_client.get(f"{BASE}/{garment_id}")
        data = detail.json()
        assert data["model_url"] == f"/static/glb/{garment_id}.glb"
        assert data["asset_status"] == "rigging_pending"

    @pytest.mark.asyncio
    async def test_에셋_해제_후_상태가_uploaded로_복귀한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """GLB 에셋을 해제하면 asset_status가 uploaded로 돌아가야 한다."""
        monkeypatch.setattr(
            pipeline_service,
            "start_asset_pipeline",
            lambda *args, **kwargs: None,
        )
        garment = await _create_garment_json(
            async_client,
            admin_token,
            test_brand.id,
            name="에셋 해제 테스트",
        )
        garment_id = garment["id"]

        # 에셋 연결
        glb_data = _make_glb_bytes(200)
        await async_client.put(
            f"{BASE}/{garment_id}/asset",
            files=[("file", ("model.glb", glb_data, "model/gltf-binary"))],
            headers={"Authorization": f"Bearer {admin_token}"},
        )

        # 에셋 해제
        detach_resp = await async_client.delete(
            f"{BASE}/{garment_id}/asset",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert detach_resp.status_code == 204

        # 상태 확인
        detail = await async_client.get(f"{BASE}/{garment_id}")
        data = detail.json()
        assert data["model_url"] is None
        assert data["asset_status"] == "uploaded"


# ── upload 엔드포인트 이미지 행 생성 테스트 ──


class Test_업로드_이미지_행_생성:
    """upload 엔드포인트가 GarmentImage 행을 올바르게 생성하는지 검증한다."""

    @pytest.mark.asyncio
    async def test_upload_creates_front_image_row(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        async_session: AsyncSession,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """이미지와 함께 upload하면 image_type='front'인 GarmentImage 행이 생성된다."""
        import app.services.pipeline as _ps

        monkeypatch.setattr(_ps, "start_asset_pipeline", lambda *a, **kw: None)
        monkeypatch.setattr(_ps, "start_full_pipeline", lambda *a, **kw: None)

        response = await async_client.post(
            f"{BASE}/upload",
            data={
                "name": "이미지 행 테스트",
                "category": "top",
                "brand_id": str(test_brand.id),
            },
            files=[("image", ("front.png", _make_png_bytes(), "image/png"))],
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 202
        garment_id = uuid.UUID(response.json()["id"])

        stmt = select(GarmentImage).where(
            GarmentImage.garment_id == garment_id,
            GarmentImage.image_type == "front",
        )
        result = await async_session.execute(stmt)
        images = list(result.scalars().all())
        assert len(images) >= 1
        assert images[0].image_type == "front"

    @pytest.mark.asyncio
    async def test_upload_without_trellis_keeps_uploaded_status(
        self,
        async_client: AsyncClient,
        admin_token: str,
        test_brand: Brand,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """TRELLIS 사용 불가 시 이미지가 있어도 asset_status='uploaded'를 유지한다."""
        import app.services.pipeline as _ps
        import app.services.trellis as _trellis

        monkeypatch.setattr(_ps, "start_asset_pipeline", lambda *a, **kw: None)
        monkeypatch.setattr(_trellis, "is_trellis_available", lambda: False)

        response = await async_client.post(
            f"{BASE}/upload",
            data={
                "name": "TRELLIS 미사용 테스트",
                "category": "top",
                "brand_id": str(test_brand.id),
            },
            files=[("image", ("front.png", _make_png_bytes(), "image/png"))],
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 202
        assert response.json()["asset_status"] == "uploaded"
