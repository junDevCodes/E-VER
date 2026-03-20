"""즐겨찾기 CRUD API 통합 테스트이다.

T307: `/api/v1/favorites` 즐겨찾기 추가/목록 조회/삭제 API를 검증한다.
"""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.favorite import favorites
from app.models.garment import Garment
from app.models.user import User

ENDPOINT = "/api/v1/favorites"


# ── fixture ──────────────────────────────────────────────────


@pytest_asyncio.fixture
async def test_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """테스트용 의류를 생성한다."""
    garment = Garment(
        name="즐겨찾기 테스트 티셔츠",
        brand_id=test_brand.id,
        category="top",
        occlusion_hint="upper_body",
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest_asyncio.fixture
async def second_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """두 번째 테스트용 의류를 생성한다."""
    garment = Garment(
        name="즐겨찾기 테스트 바지",
        brand_id=test_brand.id,
        category="bottom",
        occlusion_hint="none",
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest_asyncio.fixture
async def third_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """세 번째 테스트용 의류를 생성한다."""
    garment = Garment(
        name="즐겨찾기 테스트 자켓",
        brand_id=test_brand.id,
        category="outer",
        occlusion_hint="upper_body",
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


# ── 즐겨찾기 추가 ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_로그인_사용자가_즐겨찾기를_추가한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """즐겨찾기 추가 시 201과 garment_id, created_at이 반환되어야 한다."""
    payload = {"garment_id": str(test_garment.id)}

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["garment_id"] == str(test_garment.id)
    assert "created_at" in body


@pytest.mark.asyncio
async def test_이미_즐겨찾기된_상품을_다시_추가하면_409를_반환한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """같은 상품을 두 번 즐겨찾기 추가하면 409 CONFLICT여야 한다."""
    payload = {"garment_id": str(test_garment.id)}

    # 첫 번째 추가
    first_response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert first_response.status_code == 201

    # 두 번째 추가 — 충돌
    second_response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert second_response.status_code == 409


@pytest.mark.asyncio
async def test_존재하지_않는_garment_id로_즐겨찾기_추가_시_404를_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """존재하지 않는 garment_id로 즐겨찾기 추가 시 404여야 한다."""
    payload = {"garment_id": str(uuid.uuid4())}

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


# ── 즐겨찾기 목록 조회 ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_즐겨찾기_목록을_조회한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
    second_garment: Garment,
) -> None:
    """2개 즐겨찾기 추가 후 목록 조회 시 items 2개, total==2여야 한다."""
    # 2개 즐겨찾기 추가
    for garment in [test_garment, second_garment]:
        await async_client.post(
            ENDPOINT,
            json={"garment_id": str(garment.id)},
            headers={"Authorization": f"Bearer {user_token}"},
        )

    response = await async_client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 2
    assert body["total"] == 2


@pytest.mark.asyncio
async def test_다른_사용자의_즐겨찾기는_조회되지_않는다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    user_token: str,
    admin_user: User,
    general_user: User,
    test_garment: Garment,
    second_garment: Garment,
) -> None:
    """다른 사용자의 즐겨찾기는 본인의 목록에 포함되지 않아야 한다."""
    # admin 사용자의 즐겨찾기
    await async_client.post(
        ENDPOINT,
        json={"garment_id": str(test_garment.id)},
        headers={"Authorization": f"Bearer {admin_token}"},
    )

    # general_user의 즐겨찾기
    await async_client.post(
        ENDPOINT,
        json={"garment_id": str(second_garment.id)},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    # general_user로 조회 — 본인 것만 반환
    response = await async_client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 1
    assert body["items"][0]["garment_id"] == str(second_garment.id)


@pytest.mark.asyncio
async def test_즐겨찾기_페이지네이션이_동작한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
    second_garment: Garment,
    third_garment: Garment,
) -> None:
    """3개 추가 후 per_page=2 조회 시 items 2개, total==3이어야 한다."""
    # 3개 즐겨찾기 추가
    for garment in [test_garment, second_garment, third_garment]:
        await async_client.post(
            ENDPOINT,
            json={"garment_id": str(garment.id)},
            headers={"Authorization": f"Bearer {user_token}"},
        )

    response = await async_client.get(
        f"{ENDPOINT}?per_page=2",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 2
    assert body["total"] == 3


# ── 즐겨찾기 삭제 ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_즐겨찾기를_삭제한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """즐겨찾기 추가 후 삭제하면 204이고, 목록 조회 시 빈 목록이어야 한다."""
    # 추가
    await async_client.post(
        ENDPOINT,
        json={"garment_id": str(test_garment.id)},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    # 삭제
    delete_response = await async_client.delete(
        f"{ENDPOINT}/{test_garment.id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert delete_response.status_code == 204

    # 목록 확인
    list_response = await async_client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = list_response.json()

    assert body["items"] == []
    assert body["total"] == 0


@pytest.mark.asyncio
async def test_즐겨찾기에_없는_상품_삭제_시_404를_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """즐겨찾기에 없는 상품 삭제 시 404여야 한다."""
    response = await async_client.delete(
        f"{ENDPOINT}/{uuid.uuid4()}",
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


# ── 인증 없이 호출 ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_인증_없이_즐겨찾기_추가_시_401을_반환한다(
    async_client: AsyncClient,
    test_garment: Garment,
) -> None:
    """인증 토큰 없이 즐겨찾기 추가 시 401이어야 한다."""
    payload = {"garment_id": str(test_garment.id)}

    response = await async_client.post(ENDPOINT, json=payload)

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_인증_없이_즐겨찾기_목록_조회_시_401을_반환한다(
    async_client: AsyncClient,
) -> None:
    """인증 토큰 없이 즐겨찾기 목록 조회 시 401이어야 한다."""
    response = await async_client.get(ENDPOINT)

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_인증_없이_즐겨찾기_삭제_시_401을_반환한다(
    async_client: AsyncClient,
) -> None:
    """인증 토큰 없이 즐겨찾기 삭제 시 401이어야 한다."""
    response = await async_client.delete(f"{ENDPOINT}/{uuid.uuid4()}")

    assert response.status_code == 401
