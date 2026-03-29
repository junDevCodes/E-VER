"""상품 이미지 API 통합 테스트를 정의한다.

T205: /garments/{garment_id}/images 업로드/조회/수정/삭제 API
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
from app.models.garment_image import GarmentImage
from app.schemas.garment import AssetStatus

BASE = "/api/v1/garment"


def _make_png_bytes(size: int = 100) -> bytes:
    """최소 유효 PNG 바이트를 생성한다."""
    # 1x1 투명 PNG (67 bytes)
    minimal_png = (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01"
        b"\r\n\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    return minimal_png + b"\x00" * max(0, size - len(minimal_png))


@pytest_asyncio.fixture
async def brand_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """테스트 브랜드에 속한 의류를 생성한다."""
    garment = Garment(
        name="이미지 테스트 의류",
        description="이미지 API 테스트용 의류",
        brand_id=test_brand.id,
        category="top",
        asset_status=AssetStatus.UPLOADED,
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest_asyncio.fixture
async def other_brand_garment(
    async_session: AsyncSession,
    other_brand: Brand,
) -> Garment:
    """다른 브랜드에 속한 의류를 생성한다."""
    garment = Garment(
        name="다른 브랜드 의류",
        description="다른 브랜드 의류",
        brand_id=other_brand.id,
        category="bottom",
        asset_status=AssetStatus.UPLOADED,
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest_asyncio.fixture
async def seeded_images(
    async_session: AsyncSession,
    brand_garment: Garment,
) -> list[GarmentImage]:
    """테스트용 이미지 2장을 미리 등록한다."""
    img1 = GarmentImage(
        garment_id=brand_garment.id,
        image_url="/static/uploads/test_front.png",
        image_type="front",
        sort_order=0,
        is_primary=True,
    )
    img2 = GarmentImage(
        garment_id=brand_garment.id,
        image_url="/static/uploads/test_back.png",
        image_type="back",
        sort_order=1,
        is_primary=False,
    )
    async_session.add_all([img1, img2])
    await async_session.flush()
    return [img1, img2]


# ── 업로드 테스트 ──────────────────────────────────────────────


class TestUploadGarmentImages:
    """상품 이미지 업로드 시나리오를 검증한다."""

    @pytest.mark.asyncio
    async def test_vendor가_자기_브랜드_상품에_이미지를_업로드한다(
        self,
        async_client: AsyncClient,
        vendor_token: str,
        brand_garment: Garment,
    ) -> None:
        """vendor가 자기 브랜드 상품에 front 이미지 1장을 업로드하면 201을 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {vendor_token}"},
            data={"image_type": "front"},
            files=[("files", ("test.png", io.BytesIO(_make_png_bytes()), "image/png"))],
        )

        assert response.status_code == 201
        body = response.json()
        assert len(body) == 1
        assert body[0]["image_type"] == "front"
        assert body[0]["is_primary"] is True  # 첫 이미지는 자동 대표

    @pytest.mark.asyncio
    async def test_다중_이미지를_한_번에_업로드한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """admin이 detail 타입으로 이미지 3장을 업로드하면 3건이 반환된다."""
        files = [
            ("files", (f"detail_{i}.png", io.BytesIO(_make_png_bytes()), "image/png"))
            for i in range(3)
        ]
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "detail"},
            files=files,
        )

        assert response.status_code == 201
        body = response.json()
        assert len(body) == 3
        for img in body:
            assert img["image_type"] == "detail"

    @pytest.mark.asyncio
    async def test_vendor가_다른_브랜드_상품에_업로드하면_403(
        self,
        async_client: AsyncClient,
        vendor_token: str,
        other_brand_garment: Garment,
    ) -> None:
        """vendor가 다른 브랜드 상품에 업로드하면 403을 반환한다."""
        response = await async_client.post(
            f"{BASE}/{other_brand_garment.id}/images",
            headers={"Authorization": f"Bearer {vendor_token}"},
            data={"image_type": "front"},
            files=[("files", ("test.png", io.BytesIO(_make_png_bytes()), "image/png"))],
        )
        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_지원하지_않는_파일_형식은_415(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """txt 파일을 업로드하면 415를 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[("files", ("test.txt", io.BytesIO(b"hello"), "text/plain"))],
        )
        assert response.status_code == 415

    @pytest.mark.asyncio
    async def test_존재하지_않는_의류에_업로드하면_404(
        self,
        async_client: AsyncClient,
        admin_token: str,
    ) -> None:
        """존재하지 않는 garment_id로 업로드하면 404를 반환한다."""
        fake_id = uuid.uuid4()
        response = await async_client.post(
            f"{BASE}/{fake_id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[("files", ("test.png", io.BytesIO(_make_png_bytes()), "image/png"))],
        )
        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_일반_사용자는_이미지를_업로드할_수_없다(
        self,
        async_client: AsyncClient,
        user_token: str,
        brand_garment: Garment,
    ) -> None:
        """일반 사용자(user 역할)가 업로드하면 403을 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {user_token}"},
            data={"image_type": "front"},
            files=[("files", ("test.png", io.BytesIO(_make_png_bytes()), "image/png"))],
        )
        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_허용하지_않는_image_type은_400(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """허용되지 않은 image_type을 전송하면 400을 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "invalid_type"},
            files=[("files", ("test.png", io.BytesIO(_make_png_bytes()), "image/png"))],
        )
        assert response.status_code == 400

    @pytest.mark.asyncio
    async def test_upload_tpose_type_rejected(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """내부 전용 tpose_front 타입으로 업로드하면 400을 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "tpose_front"},
            files=[("files", ("test.png", io.BytesIO(_make_png_bytes()), "image/png"))],
        )
        assert response.status_code == 400

    @pytest.mark.asyncio
    async def test_upload_tpose_back_type_rejected(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """내부 전용 tpose_back 타입으로 업로드하면 400을 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "tpose_back"},
            files=[("files", ("test.png", io.BytesIO(_make_png_bytes()), "image/png"))],
        )
        assert response.status_code == 400


# ── 업로드 검증 테스트 (T206) ───────────────────────────────────


class TestImageUploadValidation:
    """이미지 업로드의 MIME, 용량, 개수, image_type 검증을 검증한다."""

    @pytest.mark.asyncio
    async def test_파일_크기가_10MB를_초과하면_413(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """11MB 크기의 파일을 업로드하면 413을 반환한다."""
        # 유효한 PNG 헤더 + 11MB 패딩
        oversized = _make_png_bytes() + b"\x00" * (11 * 1024 * 1024)
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[("files", ("big.png", io.BytesIO(oversized), "image/png"))],
        )
        assert response.status_code == 413

    @pytest.mark.asyncio
    async def test_빈_파일은_400(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """0바이트 파일을 업로드하면 400을 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[("files", ("empty.png", io.BytesIO(b""), "image/png"))],
        )
        assert response.status_code == 400

    @pytest.mark.asyncio
    async def test_요청당_최대_파일_수를_초과하면_400(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """11개 파일을 한 번에 업로드하면 400을 반환한다."""
        files = [
            ("files", (f"img_{i}.png", io.BytesIO(_make_png_bytes()), "image/png"))
            for i in range(11)
        ]
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=files,
        )
        assert response.status_code == 400

    @pytest.mark.asyncio
    async def test_의류당_최대_이미지_수를_초과하면_400(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        async_session: AsyncSession,
    ) -> None:
        """이미 20장 등록된 의류에 1장을 추가하면 400을 반환한다."""
        # 20장의 이미지를 DB에 직접 삽입
        for i in range(20):
            img = GarmentImage(
                garment_id=brand_garment.id,
                image_url=f"/static/uploads/max_{i}.png",
                image_type="front",
                sort_order=i,
                is_primary=(i == 0),
            )
            async_session.add(img)
        await async_session.flush()

        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[
                ("files", ("extra.png", io.BytesIO(_make_png_bytes()), "image/png"))
            ],
        )
        assert response.status_code == 400

    @pytest.mark.asyncio
    async def test_확장자만_png인_텍스트_파일은_415(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """PNG 확장자이지만 내용이 텍스트인 파일을 업로드하면 415를 반환한다."""
        fake_content = b"this is not an image file at all"
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[("files", ("fake.png", io.BytesIO(fake_content), "image/png"))],
        )
        assert response.status_code == 415

    @pytest.mark.asyncio
    async def test_허용하지_않는_MIME_타입은_415(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """application/octet-stream 등 허용되지 않은 MIME 타입은 415를 반환한다."""
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[
                (
                    "files",
                    (
                        "test.png",
                        io.BytesIO(_make_png_bytes()),
                        "application/octet-stream",
                    ),
                )
            ],
        )
        assert response.status_code == 415

    @pytest.mark.asyncio
    async def test_유효한_JPEG_파일은_성공한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """유효한 JPEG 매직 바이트를 가진 파일은 정상 업로드된다."""
        # 최소 JPEG: SOI + APP0 마커
        jpeg_bytes = b"\xff\xd8\xff\xe0" + b"\x00" * 100
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "front"},
            files=[("files", ("photo.jpg", io.BytesIO(jpeg_bytes), "image/jpeg"))],
        )
        assert response.status_code == 201

    @pytest.mark.asyncio
    async def test_요청당_최대_10개_파일은_성공한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """정확히 10개 파일을 업로드하면 정상 처리된다."""
        files = [
            ("files", (f"img_{i}.png", io.BytesIO(_make_png_bytes()), "image/png"))
            for i in range(10)
        ]
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "detail"},
            files=files,
        )
        assert response.status_code == 201
        assert len(response.json()) == 10


# ── 조회 테스트 ──────────────────────────────────────────────


class TestListGarmentImages:
    """상품 이미지 목록 조회 시나리오를 검증한다."""

    @pytest.mark.asyncio
    async def test_이미지_목록을_조회한다(
        self,
        async_client: AsyncClient,
        brand_garment: Garment,
        seeded_images: list[GarmentImage],
    ) -> None:
        """의류에 등록된 이미지 2건을 반환한다."""
        response = await async_client.get(f"{BASE}/{brand_garment.id}/images")

        assert response.status_code == 200
        body = response.json()
        assert len(body) == 2

    @pytest.mark.asyncio
    async def test_대표_이미지가_우선_정렬된다(
        self,
        async_client: AsyncClient,
        brand_garment: Garment,
        seeded_images: list[GarmentImage],
    ) -> None:
        """is_primary=true인 이미지가 첫 번째로 반환된다."""
        response = await async_client.get(f"{BASE}/{brand_garment.id}/images")

        body = response.json()
        assert body[0]["is_primary"] is True

    @pytest.mark.asyncio
    async def test_존재하지_않는_의류의_이미지_조회는_404(
        self,
        async_client: AsyncClient,
    ) -> None:
        """존재하지 않는 garment_id로 조회하면 404를 반환한다."""
        fake_id = uuid.uuid4()
        response = await async_client.get(f"{BASE}/{fake_id}/images")
        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_이미지가_없으면_빈_목록을_반환한다(
        self,
        async_client: AsyncClient,
        brand_garment: Garment,
    ) -> None:
        """이미지가 등록되지 않은 의류는 빈 배열을 반환한다."""
        response = await async_client.get(f"{BASE}/{brand_garment.id}/images")

        assert response.status_code == 200
        assert response.json() == []


# ── 수정 테스트 ──────────────────────────────────────────────


class TestUpdateGarmentImage:
    """상품 이미지 수정 시나리오를 검증한다."""

    @pytest.mark.asyncio
    async def test_이미지_정렬_순서를_수정한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        seeded_images: list[GarmentImage],
    ) -> None:
        """sort_order를 5로 수정하면 반영된다."""
        image_id = seeded_images[0].id
        response = await async_client.put(
            f"{BASE}/{brand_garment.id}/images/{image_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"sort_order": 5},
        )

        assert response.status_code == 200
        assert response.json()["sort_order"] == 5

    @pytest.mark.asyncio
    async def test_대표_이미지를_변경하면_기존_대표가_해제된다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        seeded_images: list[GarmentImage],
    ) -> None:
        """두 번째 이미지를 대표로 설정하면 기존 대표는 자동 해제된다."""
        second_id = seeded_images[1].id
        response = await async_client.put(
            f"{BASE}/{brand_garment.id}/images/{second_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"is_primary": True},
        )

        assert response.status_code == 200
        assert response.json()["is_primary"] is True

        # 목록 조회로 기존 대표가 해제되었는지 확인
        list_resp = await async_client.get(f"{BASE}/{brand_garment.id}/images")
        images = list_resp.json()
        first_image = next(
            img for img in images if img["id"] == str(seeded_images[0].id)
        )
        assert first_image["is_primary"] is False

    @pytest.mark.asyncio
    async def test_존재하지_않는_이미지_수정은_404(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """존재하지 않는 image_id로 수정하면 404를 반환한다."""
        fake_id = uuid.uuid4()
        response = await async_client.put(
            f"{BASE}/{brand_garment.id}/images/{fake_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"sort_order": 1},
        )
        assert response.status_code == 404


# ── 삭제 테스트 ──────────────────────────────────────────────


class TestDeleteGarmentImage:
    """상품 이미지 삭제 시나리오를 검증한다."""

    @pytest.mark.asyncio
    async def test_이미지를_삭제한다(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        seeded_images: list[GarmentImage],
    ) -> None:
        """이미지를 삭제하면 204를 반환하고 목록에서 제거된다."""
        image_id = seeded_images[0].id
        response = await async_client.delete(
            f"{BASE}/{brand_garment.id}/images/{image_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 204

        # 삭제 후 목록 확인
        list_resp = await async_client.get(f"{BASE}/{brand_garment.id}/images")
        assert len(list_resp.json()) == 1

    @pytest.mark.asyncio
    async def test_존재하지_않는_이미지_삭제는_404(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
    ) -> None:
        """존재하지 않는 image_id로 삭제하면 404를 반환한다."""
        fake_id = uuid.uuid4()
        response = await async_client.delete(
            f"{BASE}/{brand_garment.id}/images/{fake_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_vendor가_다른_브랜드_이미지를_삭제하면_403(
        self,
        async_client: AsyncClient,
        vendor_token: str,
        other_brand_garment: Garment,
        async_session: AsyncSession,
    ) -> None:
        """vendor가 다른 브랜드 의류의 이미지를 삭제하면 403을 반환한다."""
        img = GarmentImage(
            garment_id=other_brand_garment.id,
            image_url="/static/uploads/other.png",
            image_type="front",
            sort_order=0,
            is_primary=False,
        )
        async_session.add(img)
        await async_session.flush()

        response = await async_client.delete(
            f"{BASE}/{other_brand_garment.id}/images/{img.id}",
            headers={"Authorization": f"Bearer {vendor_token}"},
        )
        assert response.status_code == 403


# ── internal 이미지 보호 테스트 (3-7) ───────────────────────────


class TestInternalImageProtection:
    """internal(vton_fullbody) 이미지에 대한 PUT/DELETE 차단을 검증한다."""

    @pytest.mark.asyncio
    async def test_internal_image_put_returns_404(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        async_session: AsyncSession,
    ) -> None:
        """internal vton_fullbody 이미지를 PUT하면 404를 반환한다."""
        img = GarmentImage(
            garment_id=brand_garment.id,
            image_url="/static/uploads/vton_fullbody.png",
            image_type="vton_fullbody",
            sort_order=9000,
            is_primary=False,
        )
        async_session.add(img)
        await async_session.flush()

        response = await async_client.put(
            f"{BASE}/{brand_garment.id}/images/{img.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"sort_order": 1},
        )
        assert response.status_code == 404

    @pytest.mark.asyncio
    async def test_internal_image_delete_returns_404(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        async_session: AsyncSession,
    ) -> None:
        """internal vton_fullbody 이미지를 DELETE하면 404를 반환한다."""
        img = GarmentImage(
            garment_id=brand_garment.id,
            image_url="/static/uploads/vton_fullbody.png",
            image_type="vton_fullbody",
            sort_order=9000,
            is_primary=False,
        )
        async_session.add(img)
        await async_session.flush()

        response = await async_client.delete(
            f"{BASE}/{brand_garment.id}/images/{img.id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.status_code == 404


# ── GET 목록에서 internal 이미지 제외 (3-8) ──────────────────────


class TestGetImagesExcludesInternal:
    """GET /images 목록에서 internal 이미지가 제외되는지 검증한다."""

    @pytest.mark.asyncio
    async def test_get_images_excludes_internal_generated_image(
        self,
        async_client: AsyncClient,
        brand_garment: Garment,
        async_session: AsyncSession,
    ) -> None:
        """front source 이미지 + vton_fullbody internal 이미지가 있을 때 source만 반환한다."""
        source_img = GarmentImage(
            garment_id=brand_garment.id,
            image_url="/static/uploads/source_front.png",
            image_type="front",
            sort_order=0,
            is_primary=True,
        )
        internal_img = GarmentImage(
            garment_id=brand_garment.id,
            image_url="/static/uploads/vton_fullbody.png",
            image_type="vton_fullbody",
            sort_order=9000,
            is_primary=False,
        )
        async_session.add_all([source_img, internal_img])
        await async_session.flush()

        response = await async_client.get(f"{BASE}/{brand_garment.id}/images")

        assert response.status_code == 200
        body = response.json()
        # source 이미지만 반환 (vton_fullbody 제외)
        assert len(body) == 1
        assert body[0]["image_type"] == "front"


# ── 파이프라인 자동 트리거 조건 (3-12) ───────────────────────────


class TestPipelineAutoTrigger:
    """image_type에 따른 파이프라인 자동 트리거를 검증한다."""

    @pytest.mark.asyncio
    async def test_back_upload_does_not_trigger_pipeline(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """back 타입 이미지 업로드 시 maybe_trigger_pipeline이 호출되지 않는다."""
        import app.services.pipeline as pipeline_service

        trigger_called = False

        async def mock_maybe_trigger(garment_id):
            nonlocal trigger_called
            trigger_called = True
            return False

        monkeypatch.setattr(
            pipeline_service, "maybe_trigger_pipeline", mock_maybe_trigger
        )

        png_bytes = _make_png_bytes()
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "back"},
            files=[("files", ("back.png", io.BytesIO(png_bytes), "image/png"))],
        )

        assert response.status_code == 201
        assert trigger_called is False

    @pytest.mark.asyncio
    async def test_detail_upload_does_not_trigger_pipeline(
        self,
        async_client: AsyncClient,
        admin_token: str,
        brand_garment: Garment,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """detail 타입 이미지 업로드 시 maybe_trigger_pipeline이 호출되지 않는다."""
        import app.services.pipeline as pipeline_service

        trigger_called = False

        async def mock_maybe_trigger(garment_id):
            nonlocal trigger_called
            trigger_called = True
            return False

        monkeypatch.setattr(
            pipeline_service, "maybe_trigger_pipeline", mock_maybe_trigger
        )

        png_bytes = _make_png_bytes()
        response = await async_client.post(
            f"{BASE}/{brand_garment.id}/images",
            headers={"Authorization": f"Bearer {admin_token}"},
            data={"image_type": "detail"},
            files=[("files", ("detail.png", io.BytesIO(png_bytes), "image/png"))],
        )

        assert response.status_code == 201
        assert trigger_called is False
