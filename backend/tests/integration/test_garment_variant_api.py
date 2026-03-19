"""의류 변형(variant) CRUD API 통합 테스트이다.

T207: `/garments/{garment_id}/variants` 목록/생성 API를 구현한다.
T208: variant 수정/삭제 API를 구현한다.
garment_sizes 자동 upsert, 중복 방지, RBAC를 검증한다.
"""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.models.user import User
from app.schemas.garment import AssetStatus


# ── 헬퍼 ──────────────────────────────────────────────────────────


async def _create_garment(
    session: AsyncSession,
    brand_id: uuid.UUID,
    name: str = "테스트 상품",
) -> Garment:
    """테스트용 의류를 생성한다."""
    garment = Garment(
        name=name,
        brand_id=brand_id,
        category="top",
        asset_status=AssetStatus.UPLOADED,
    )
    session.add(garment)
    await session.flush()
    return garment


async def _create_variant_via_api(
    client: AsyncClient,
    garment_id: uuid.UUID,
    token: str,
    *,
    color: str = "navy",
    size: str = "M",
    pattern: str = "solid",
    fit_type: str = "regular",
    **extra: object,
) -> object:
    """API를 통해 변형을 생성하고 응답을 반환한다."""
    payload: dict = {
        "color": color,
        "size": size,
        "pattern": pattern,
        "fit_type": fit_type,
        **extra,
    }
    return await client.post(
        f"/api/v1/garment/{garment_id}/variants",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )


# ── 변형 목록 조회 (GET) ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_변형_목록_조회_성공(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """변형이 있는 상품의 변형 목록을 조회하면 평탄화된 응답을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 변형 생성
    response = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
        shoulder_width_cm=44.0, chest_cm=98.0,
    )
    assert response.status_code == 201

    # 목록 조회
    list_response = await async_client.get(
        f"/api/v1/garment/{garment.id}/variants",
    )

    assert list_response.status_code == 200
    body = list_response.json()
    assert isinstance(body, list)
    assert len(body) == 1

    variant = body[0]
    assert variant["color"] == "navy"
    assert variant["size"] == "M"
    assert variant["fit_type"] == "regular"
    assert variant["shoulder_width_cm"] == 44.0
    assert variant["chest_cm"] == 98.0
    assert "id" in variant
    assert "is_default" in variant


@pytest.mark.asyncio
async def test_변형_없는_상품_목록_조회(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """변형이 없는 상품의 변형 목록을 조회하면 빈 배열을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.get(
        f"/api/v1/garment/{garment.id}/variants",
    )

    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.asyncio
async def test_인증_없이_변형_목록_조회_가능(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """인증 없이도 변형 목록을 조회할 수 있어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 변형 먼저 생성 (인증 필요)
    await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="black", size="S",
    )

    # 인증 없이 조회
    response = await async_client.get(
        f"/api/v1/garment/{garment.id}/variants",
    )

    assert response.status_code == 200
    assert len(response.json()) == 1


@pytest.mark.asyncio
async def test_존재하지_않는_상품_변형_목록_조회_시_404(
    async_client: AsyncClient,
) -> None:
    """존재하지 않는 상품의 변형 목록을 조회하면 404를 반환해야 한다."""
    fake_id = uuid.uuid4()

    response = await async_client.get(
        f"/api/v1/garment/{fake_id}/variants",
    )

    assert response.status_code == 404


# ── 변형 생성 (POST) ─────────────────────────────────────────────


@pytest.mark.asyncio
async def test_admin이_변형을_생성한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """admin이 변형을 생성하면 201과 평탄화된 응답을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M", fit_type="regular",
    )

    assert response.status_code == 201
    body = response.json()
    assert body["color"] == "navy"
    assert body["size"] == "M"
    assert body["fit_type"] == "regular"
    assert body["pattern"] == "solid"
    assert body["is_default"] is False
    assert "id" in body


@pytest.mark.asyncio
async def test_변형_생성_시_garment_sizes_자동_생성(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """변형 생성 시 garment_sizes에 해당 사이즈 레코드가 자동 생성되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="white", size="L", fit_type="slim",
        shoulder_width_cm=46.0, chest_cm=102.0,
    )

    assert response.status_code == 201

    # DB에서 garment_sizes 확인
    stmt = select(GarmentSize).where(
        GarmentSize.garment_id == garment.id,
        GarmentSize.size == "L",
        GarmentSize.fit_type == "slim",
    )
    result = await async_session.execute(stmt)
    garment_size = result.scalar_one_or_none()

    assert garment_size is not None
    assert float(garment_size.shoulder_width_cm) == 46.0
    assert float(garment_size.chest_cm) == 102.0


@pytest.mark.asyncio
async def test_동일_사이즈_다른_색상_변형_생성_시_기존_사이즈_재사용(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """동일 사이즈로 다른 색상의 변형을 생성하면 기존 garment_size를 공유해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 첫 번째 변형 생성 (navy, M)
    resp1 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert resp1.status_code == 201

    # 두 번째 변형 생성 (black, M) — 같은 사이즈
    resp2 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="black", size="M",
    )
    assert resp2.status_code == 201

    # garment_sizes에는 1개만 존재해야 한다
    stmt = select(GarmentSize).where(
        GarmentSize.garment_id == garment.id,
        GarmentSize.size == "M",
        GarmentSize.fit_type == "regular",
    )
    result = await async_session.execute(stmt)
    sizes = list(result.scalars().all())
    assert len(sizes) == 1


@pytest.mark.asyncio
async def test_중복_변형_생성_시_409(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """동일한 (size, color, pattern) 조합으로 변형을 중복 생성하면 409를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 첫 번째 생성
    resp1 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M", pattern="solid",
    )
    assert resp1.status_code == 201

    # 동일 조합으로 재생성
    resp2 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M", pattern="solid",
    )
    assert resp2.status_code == 409


@pytest.mark.asyncio
async def test_실측_치수_포함_변형_생성(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """실측 치수를 포함하여 변형을 생성하면 응답에 치수가 포함되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="white", size="XL",
        shoulder_width_cm=48.5,
        chest_cm=108.0,
        total_length_cm=72.0,
        waist_cm=96.0,
        hip_cm=104.0,
        sleeve_length_cm=24.5,
    )

    assert response.status_code == 201
    body = response.json()
    assert body["shoulder_width_cm"] == 48.5
    assert body["chest_cm"] == 108.0
    assert body["total_length_cm"] == 72.0
    assert body["waist_cm"] == 96.0
    assert body["hip_cm"] == 104.0
    assert body["sleeve_length_cm"] == 24.5


@pytest.mark.asyncio
async def test_is_default_변형_생성(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """is_default=true로 변형을 생성할 수 있어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M", is_default=True,
    )

    assert response.status_code == 201
    assert response.json()["is_default"] is True


# ── RBAC ─────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_상품에_변형_생성(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_brand: Brand,
) -> None:
    """vendor가 자기 브랜드 상품에 변형을 생성하면 201을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await _create_variant_via_api(
        async_client, garment.id, vendor_token,
        color="red", size="S",
    )

    assert response.status_code == 201


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_상품에_변형_생성_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    other_brand: Brand,
) -> None:
    """vendor가 다른 브랜드 상품에 변형을 생성하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, other_brand.id, "다른 브랜드 상품")

    response = await _create_variant_via_api(
        async_client, garment.id, vendor_token,
        color="blue", size="M",
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_일반_사용자가_변형_생성_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    test_brand: Brand,
) -> None:
    """일반 사용자(user 역할)가 변형을 생성하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await _create_variant_via_api(
        async_client, garment.id, user_token,
        color="green", size="L",
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_변형_생성_시_401(
    async_client: AsyncClient,
    async_session: AsyncSession,
    test_brand: Brand,
) -> None:
    """인증 토큰 없이 변형을 생성하면 401을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.post(
        f"/api/v1/garment/{garment.id}/variants",
        json={"color": "navy", "size": "M"},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_존재하지_않는_상품에_변형_생성_시_404(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """존재하지 않는 garment_id로 변형을 생성하면 404를 반환해야 한다."""
    fake_id = uuid.uuid4()

    response = await _create_variant_via_api(
        async_client, fake_id, admin_token,
        color="navy", size="M",
    )

    assert response.status_code == 404


# ── 유효성 검증 ──────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_필수_필드_color_누락_시_422(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """color 필드가 없으면 422를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.post(
        f"/api/v1/garment/{garment.id}/variants",
        json={"size": "M"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_필수_필드_size_누락_시_422(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """size 필드가 없으면 422를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.post(
        f"/api/v1/garment/{garment.id}/variants",
        json={"color": "navy"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_잘못된_사이즈_값_시_422(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """허용되지 않은 사이즈 값이면 422를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.post(
        f"/api/v1/garment/{garment.id}/variants",
        json={"color": "navy", "size": "XXXL"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_잘못된_fit_type_값_시_422(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """허용되지 않은 fit_type 값이면 422를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await async_client.post(
        f"/api/v1/garment/{garment.id}/variants",
        json={"color": "navy", "size": "M", "fit_type": "skinny"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 422


# ── manager 생성 ──────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_manager가_변형을_생성한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    manager_token: str,
    test_brand: Brand,
) -> None:
    """manager가 변형을 생성하면 201을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    response = await _create_variant_via_api(
        async_client, garment.id, manager_token,
        color="navy", size="M",
    )

    assert response.status_code == 201


# ── 복수 변형 조회 정렬 ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_복수_변형_목록_조회(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """여러 변형이 있는 상품의 변형 목록을 생성 순서대로 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 3개 변형 생성
    for color, size in [("navy", "S"), ("white", "M"), ("black", "L")]:
        resp = await _create_variant_via_api(
            async_client, garment.id, admin_token,
            color=color, size=size,
        )
        assert resp.status_code == 201

    # 목록 조회
    list_response = await async_client.get(
        f"/api/v1/garment/{garment.id}/variants",
    )

    assert list_response.status_code == 200
    body = list_response.json()
    assert len(body) == 3

    colors = [v["color"] for v in body]
    assert colors == ["navy", "white", "black"]


# ── 변형 수정 (PUT) ──────────────────────────────────────────────


async def _update_variant_via_api(
    client: AsyncClient,
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
    token: str,
    **fields: object,
) -> object:
    """API를 통해 변형을 수정하고 응답을 반환한다."""
    return await client.put(
        f"/api/v1/garment/{garment_id}/variants/{variant_id}",
        json=fields,
        headers={"Authorization": f"Bearer {token}"},
    )


@pytest.mark.asyncio
async def test_admin이_변형_색상을_수정한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """admin이 변형의 color를 수정하면 200과 변경된 응답을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 변형 생성
    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    # 수정
    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), admin_token,
        color="red",
    )

    assert update_resp.status_code == 200
    body = update_resp.json()
    assert body["color"] == "red"
    assert body["size"] == "M"  # 기존 값 유지


@pytest.mark.asyncio
async def test_변형_수정_시_전송하지_않은_필드는_기존_값_유지(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """변형 수정 시 전송하지 않은 필드는 기존 값을 유지해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M", pattern="stripe", model_url="/test.glb",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    # color만 수정
    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), admin_token,
        color="black",
    )

    assert update_resp.status_code == 200
    body = update_resp.json()
    assert body["color"] == "black"
    assert body["pattern"] == "stripe"  # 기존 값 유지
    assert body["model_url"] == "/test.glb"  # 기존 값 유지


@pytest.mark.asyncio
async def test_변형_수정_시_사이즈_변경하면_garment_size_upsert(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """변형의 size를 변경하면 새 garment_size가 upsert되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    # size를 L로 변경
    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), admin_token,
        size="L",
    )

    assert update_resp.status_code == 200
    body = update_resp.json()
    assert body["size"] == "L"

    # DB에서 garment_sizes 확인
    stmt = select(GarmentSize).where(
        GarmentSize.garment_id == garment.id,
        GarmentSize.size == "L",
    )
    result = await async_session.execute(stmt)
    assert result.scalar_one_or_none() is not None


@pytest.mark.asyncio
async def test_변형_수정_시_실측_치수_갱신(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """변형 수정 시 실측 치수를 갱신할 수 있어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M", shoulder_width_cm=44.0,
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    # 실측 치수 갱신
    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), admin_token,
        shoulder_width_cm=50.0, chest_cm=102.0,
    )

    assert update_resp.status_code == 200
    body = update_resp.json()
    assert body["shoulder_width_cm"] == 50.0
    assert body["chest_cm"] == 102.0


@pytest.mark.asyncio
async def test_변형_수정_시_is_default_변경(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """변형의 is_default를 true로 변경할 수 있어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]
    assert create_resp.json()["is_default"] is False

    # is_default를 true로 변경
    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), admin_token,
        is_default=True,
    )

    assert update_resp.status_code == 200
    assert update_resp.json()["is_default"] is True


@pytest.mark.asyncio
async def test_변형_수정으로_중복_조합_되면_409(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """수정 결과 동일한 (size, color, pattern) 조합이 되면 409를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 두 변형 생성
    resp1 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M", pattern="solid",
    )
    assert resp1.status_code == 201

    resp2 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="black", size="M", pattern="solid",
    )
    assert resp2.status_code == 201
    variant2_id = resp2.json()["id"]

    # 두 번째 변형의 color를 navy로 수정 → 중복
    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant2_id), admin_token,
        color="navy",
    )

    assert update_resp.status_code == 409


@pytest.mark.asyncio
async def test_변경_사항_없으면_현재_상태_반환(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """빈 body로 수정 요청하면 현재 상태를 그대로 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    # 빈 body로 수정
    update_resp = await async_client.put(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
        json={},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert update_resp.status_code == 200
    assert update_resp.json()["color"] == "navy"


# ── 변형 수정 RBAC ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_상품_변형을_수정한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """vendor가 자기 브랜드 상품의 변형을 수정하면 200을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), vendor_token,
        color="red",
    )

    assert update_resp.status_code == 200


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_상품_변형_수정_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    admin_token: str,
    other_brand: Brand,
) -> None:
    """vendor가 다른 브랜드 상품의 변형을 수정하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, other_brand.id, "다른 브랜드 상품")

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), vendor_token,
        color="red",
    )

    assert update_resp.status_code == 403


@pytest.mark.asyncio
async def test_일반_사용자가_변형_수정_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """일반 사용자(user 역할)가 변형을 수정하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), user_token,
        color="red",
    )

    assert update_resp.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_변형_수정_시_401(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """인증 토큰 없이 변형을 수정하면 401을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    response = await async_client.put(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
        json={"color": "red"},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_존재하지_않는_변형_수정_시_404(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """존재하지 않는 variant_id로 수정하면 404를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    fake_variant_id = uuid.uuid4()

    response = await _update_variant_via_api(
        async_client, garment.id, fake_variant_id, admin_token,
        color="red",
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_존재하지_않는_상품의_변형_수정_시_404(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """존재하지 않는 garment_id로 변형을 수정하면 404를 반환해야 한다."""
    fake_garment_id = uuid.uuid4()
    fake_variant_id = uuid.uuid4()

    response = await _update_variant_via_api(
        async_client, fake_garment_id, fake_variant_id, admin_token,
        color="red",
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_manager가_변형을_수정한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    manager_token: str,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """manager가 변형을 수정하면 200을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    update_resp = await _update_variant_via_api(
        async_client, garment.id, uuid.UUID(variant_id), manager_token,
        color="red",
    )

    assert update_resp.status_code == 200


# ── 변형 삭제 (DELETE) ────────────────────────────────────────────


@pytest.mark.asyncio
async def test_admin이_변형을_삭제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """admin이 변형을 삭제하면 204를 반환하고 DB에서 제거되어야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    # 삭제
    delete_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert delete_resp.status_code == 204

    # DB에서 제거 확인
    stmt = select(GarmentVariant).where(GarmentVariant.id == uuid.UUID(variant_id))
    result = await async_session.execute(stmt)
    assert result.scalar_one_or_none() is None


@pytest.mark.asyncio
async def test_삭제_후_변형_목록에서_제거됨(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """변형 삭제 후 목록 조회에서 해당 변형이 나타나지 않아야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    # 2개 변형 생성
    resp1 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    resp2 = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="black", size="L",
    )
    assert resp1.status_code == 201
    assert resp2.status_code == 201
    variant1_id = resp1.json()["id"]

    # 첫 번째 변형 삭제
    delete_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant1_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert delete_resp.status_code == 204

    # 목록 조회 — 1개만 남아야 한다
    list_resp = await async_client.get(
        f"/api/v1/garment/{garment.id}/variants",
    )
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1
    assert list_resp.json()[0]["color"] == "black"


# ── 변형 삭제 RBAC ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_vendor가_자기_브랜드_상품_변형을_삭제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """vendor가 자기 브랜드 상품의 변형을 삭제하면 204를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    delete_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert delete_resp.status_code == 204


@pytest.mark.asyncio
async def test_vendor가_다른_브랜드_상품_변형_삭제_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    admin_token: str,
    other_brand: Brand,
) -> None:
    """vendor가 다른 브랜드 상품의 변형을 삭제하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, other_brand.id, "다른 브랜드 상품")

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    delete_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
        headers={"Authorization": f"Bearer {vendor_token}"},
    )

    assert delete_resp.status_code == 403


@pytest.mark.asyncio
async def test_일반_사용자가_변형_삭제_시_403(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """일반 사용자(user 역할)가 변형을 삭제하면 403을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    delete_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert delete_resp.status_code == 403


@pytest.mark.asyncio
async def test_인증_없이_변형_삭제_시_401(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """인증 토큰 없이 변형을 삭제하면 401을 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    response = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_존재하지_않는_변형_삭제_시_404(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """존재하지 않는 variant_id로 삭제하면 404를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)
    fake_variant_id = uuid.uuid4()

    response = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{fake_variant_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_존재하지_않는_상품의_변형_삭제_시_404(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """존재하지 않는 garment_id로 변형을 삭제하면 404를 반환해야 한다."""
    fake_garment_id = uuid.uuid4()
    fake_variant_id = uuid.uuid4()

    response = await async_client.delete(
        f"/api/v1/garment/{fake_garment_id}/variants/{fake_variant_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_manager가_변형을_삭제한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    manager_token: str,
    admin_token: str,
    test_brand: Brand,
) -> None:
    """manager가 변형을 삭제하면 204를 반환해야 한다."""
    garment = await _create_garment(async_session, test_brand.id)

    create_resp = await _create_variant_via_api(
        async_client, garment.id, admin_token,
        color="navy", size="M",
    )
    assert create_resp.status_code == 201
    variant_id = create_resp.json()["id"]

    delete_resp = await async_client.delete(
        f"/api/v1/garment/{garment.id}/variants/{variant_id}",
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert delete_resp.status_code == 204
