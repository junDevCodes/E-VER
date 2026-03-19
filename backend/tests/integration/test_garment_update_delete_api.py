"""의류 수정/삭제 API 통합 테스트이다.

T204: `/garments/{id}` 수정, 삭제 API를 구현한다.
vendor/manager/admin RBAC와 브랜드 스코핑, 유효성 검증을 검증한다.
"""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.garment import Garment
from app.models.user import User
from app.schemas.garment import AssetStatus


# ── 테스트용 의류 fixture ─────────────────────────────────────────


@pytest_asyncio.fixture
async def test_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """테스트용 의류를 생성한다."""
    garment = Garment(
        name="수정 테스트 티셔츠",
        category="top",
        description="수정 전 설명",
        material="cotton",
        brand_id=test_brand.id,
        asset_status=AssetStatus.UPLOADED.value,
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest_asyncio.fixture
async def other_brand_garment(
    async_session: AsyncSession,
    other_brand: Brand,
) -> Garment:
    """다른 브랜드에 속한 테스트용 의류를 생성한다."""
    garment = Garment(
        name="다른 브랜드 티셔츠",
        category="top",
        brand_id=other_brand.id,
        asset_status=AssetStatus.UPLOADED.value,
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


# ══════════════════════════════════════════════════════════════════
# PUT /api/v1/garment/{garment_id} 테스트
# ══════════════════════════════════════════════════════════════════


# ── admin 수정 ─────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_admin이_상품_정보를_수정한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """admin이 상품 이름과 설명을 수정하면 200과 변경된 데이터를 반환해야 한다."""
    payload = {
        "name": "수정된 티셔츠",
        "description": "수정 후 설명",
    }

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()

    assert response.status_code == 200
    assert body["name"] == "수정된 티셔츠"
    assert body["description"] == "수정 후 설명"
    # 미전송 필드는 유지되어야 한다
    assert body["category"] == "top"
    assert body["material"] == "cotton"

    # DB 검증
    await async_session.refresh(test_garment)
    assert test_garment.name == "수정된 티셔츠"
    assert test_garment.description == "수정 후 설명"


@pytest.mark.asyncio
async def test_admin이_카테고리와_가격을_수정한다(
    async_client: AsyncClient,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """admin이 카테고리, 가격 등 선택 필드를 수정할 수 있어야 한다."""
    payload = {
        "category": "outer",
        "price": 59000,
        "occlusion_hint": "upper_body",
    }

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()

    assert response.status_code == 200
    assert body["category"] == "outer"
    assert body["price"] == "59000"
    assert body["occlusion_hint"] == "upper_body"


@pytest.mark.asyncio
async def test_admin이_is_active를_비활성화한다(
    async_client: AsyncClient,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """admin이 is_active를 false로 변경할 수 있어야 한다."""
    payload = {"is_active": False}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()

    assert response.status_code == 200
    assert body["is_active"] is False


@pytest.mark.asyncio
async def test_수정_시_전송하지_않은_필드는_유지된다(
    async_client: AsyncClient,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """이름만 변경하면 기존 설명과 소재가 그대로 유지되어야 한다."""
    payload = {"name": "이름만 변경"}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()

    assert response.status_code == 200
    assert body["name"] == "이름만 변경"
    assert body["description"] == "수정 전 설명"
    assert body["material"] == "cotton"


@pytest.mark.asyncio
async def test_빈_body로_수정_시_기존_값_유지(
    async_client: AsyncClient,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """빈 JSON body를 전송하면 기존 값이 그대로 유지되어야 한다."""
    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    body = response.json()

    assert response.status_code == 200
    assert body["name"] == "수정 테스트 티셔츠"


# ── vendor 브랜드 스코핑 ───────────────────────────────────────────


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_상품을_수정한다(
    async_client: AsyncClient,
    vendor_token: str,
    test_garment: Garment,
) -> None:
    """vendor가 자기 브랜드 상품을 수정하면 200을 반환해야 한다."""
    payload = {"name": "벤더 수정 상품"}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert response.status_code == 200
    assert response.json()["name"] == "벤더 수정 상품"


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_상품_수정_시_403(
    async_client: AsyncClient,
    vendor_token: str,
    other_brand_garment: Garment,
) -> None:
    """vendor가 다른 브랜드의 상품을 수정하면 403을 반환해야 한다."""
    payload = {"name": "다른 브랜드 수정 시도"}

    response = await async_client.put(
        f"/api/v1/garment/{other_brand_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert response.status_code == 403


# ── manager 수정 ───────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_manager가_상품을_수정한다(
    async_client: AsyncClient,
    manager_token: str,
    test_garment: Garment,
) -> None:
    """manager가 상품을 수정하면 200을 반환해야 한다."""
    payload = {"name": "매니저 수정 상품"}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 200
    assert response.json()["name"] == "매니저 수정 상품"


# ── 권한 거부 ──────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_일반_사용자가_상품_수정_시_403(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """일반 사용자(user 역할)가 수정을 시도하면 403을 반환해야 한다."""
    payload = {"name": "일반 사용자 수정 시도"}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_상품_수정_시_401(
    async_client: AsyncClient,
    test_garment: Garment,
) -> None:
    """인증 토큰 없이 수정을 시도하면 401을 반환해야 한다."""
    payload = {"name": "인증 없는 수정 시도"}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
    )

    assert response.status_code == 401


# ── 유효성 검증 ────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_존재하지_않는_상품_수정_시_404(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """존재하지 않는 garment_id로 수정하면 404를 반환해야 한다."""
    fake_id = uuid.uuid4()
    payload = {"name": "없는 상품 수정"}

    response = await async_client.put(
        f"/api/v1/garment/{fake_id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_잘못된_카테고리로_수정_시_422(
    async_client: AsyncClient,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """허용되지 않은 카테고리로 수정하면 422를 반환해야 한다."""
    payload = {"category": "invalid_category"}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_공백_이름으로_수정_시_422(
    async_client: AsyncClient,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """이름이 공백만으로 구성되면 422를 반환해야 한다."""
    payload = {"name": "   "}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_잘못된_occlusion_hint로_수정_시_422(
    async_client: AsyncClient,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """허용되지 않은 occlusion_hint로 수정하면 422를 반환해야 한다."""
    payload = {"occlusion_hint": "invalid_hint"}

    response = await async_client.put(
        f"/api/v1/garment/{test_garment.id}",
        json=payload,
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


# ══════════════════════════════════════════════════════════════════
# DELETE /api/v1/garment/{garment_id} 테스트
# ══════════════════════════════════════════════════════════════════


# ── admin 삭제 ─────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_admin이_상품을_삭제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_garment: Garment,
) -> None:
    """admin이 상품을 삭제하면 204를 반환하고 DB에서 제거되어야 한다."""
    garment_id = test_garment.id

    response = await async_client.delete(
        f"/api/v1/garment/{garment_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 204

    # DB 검증
    deleted = await async_session.get(Garment, garment_id)
    assert deleted is None


# ── vendor 브랜드 스코핑 ───────────────────────────────────────────


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_상품을_삭제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_garment: Garment,
) -> None:
    """vendor가 자기 브랜드 상품을 삭제하면 204를 반환해야 한다."""
    garment_id = test_garment.id

    response = await async_client.delete(
        f"/api/v1/garment/{garment_id}",
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert response.status_code == 204

    deleted = await async_session.get(Garment, garment_id)
    assert deleted is None


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_상품_삭제_시_403(
    async_client: AsyncClient,
    vendor_token: str,
    other_brand_garment: Garment,
) -> None:
    """vendor가 다른 브랜드의 상품을 삭제하면 403을 반환해야 한다."""
    response = await async_client.delete(
        f"/api/v1/garment/{other_brand_garment.id}",
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert response.status_code == 403


# ── manager 삭제 ───────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_manager가_상품을_삭제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    manager_token: str,
    test_garment: Garment,
) -> None:
    """manager가 상품을 삭제하면 204를 반환해야 한다."""
    garment_id = test_garment.id

    response = await async_client.delete(
        f"/api/v1/garment/{garment_id}",
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 204

    deleted = await async_session.get(Garment, garment_id)
    assert deleted is None


# ── 권한 거부 ──────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_일반_사용자가_상품_삭제_시_403(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """일반 사용자(user 역할)가 삭제를 시도하면 403을 반환해야 한다."""
    response = await async_client.delete(
        f"/api/v1/garment/{test_garment.id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_상품_삭제_시_401(
    async_client: AsyncClient,
    test_garment: Garment,
) -> None:
    """인증 토큰 없이 삭제를 시도하면 401을 반환해야 한다."""
    response = await async_client.delete(
        f"/api/v1/garment/{test_garment.id}",
    )

    assert response.status_code == 401


# ── 존재하지 않는 상품 ─────────────────────────────────────────────


@pytest.mark.asyncio
async def test_존재하지_않는_상품_삭제_시_404(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """존재하지 않는 garment_id로 삭제하면 404를 반환해야 한다."""
    fake_id = uuid.uuid4()

    response = await async_client.delete(
        f"/api/v1/garment/{fake_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404
