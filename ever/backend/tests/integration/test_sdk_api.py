"""SDK API 통합 테스트이다."""

from __future__ import annotations

import uuid
from collections.abc import Iterator

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

import app.core.sdk_auth as sdk_auth
from app.models.brand import Brand
from app.models.fitting_session import FittingSession
from app.models.garment import Garment


def _auth_header(token: str) -> dict[str, str]:
    """Bearer 인증 헤더를 반환한다."""
    return {"Authorization": f"Bearer {token}"}


async def _create_sdk_config(
    async_client: AsyncClient,
    vendor_token: str,
    *,
    rate_limit: int = 1000,
) -> dict[str, object]:
    """테스트용 SDK 설정을 생성하고 응답 본문을 반환한다."""
    response = await async_client.post(
        "/api/v1/sdk/configs",
        json={
            "client_name": "SDK 테스트 클라이언트",
            "permissions": ["garment_catalog"],
            "rate_limit": rate_limit,
            "allowed_origins": ["*"],
        },
        headers=_auth_header(vendor_token),
    )

    assert response.status_code == 201
    return response.json()


@pytest.fixture(autouse=True)
def _reset_sdk_rate_counter() -> Iterator[None]:
    """테스트 간 인메모리 SDK 레이트 카운터를 초기화한다."""
    sdk_auth._rate_counters.clear()
    yield
    sdk_auth._rate_counters.clear()


@pytest.mark.asyncio
async def test_sdk_카탈로그_조회는_API키_브랜드로_스코프된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_brand: Brand,
    other_brand: Brand,
) -> None:
    """SDK 공개 카탈로그는 발급된 브랜드의 의류만 반환해야 한다."""
    own_garment = Garment(
        brand_id=test_brand.id,
        name="우리 브랜드 티셔츠",
        category="top",
    )
    other_garment = Garment(
        brand_id=other_brand.id,
        name="다른 브랜드 재킷",
        category="outer",
    )
    async_session.add_all([own_garment, other_garment])
    await async_session.flush()

    config = await _create_sdk_config(async_client, vendor_token)

    response = await async_client.get(
        "/api/v1/sdk/public/garments",
        headers={"X-API-Key": str(config["api_key"])},
    )

    body = response.json()

    assert response.status_code == 200
    assert body["total"] == 1
    assert [item["id"] for item in body["items"]] == [str(own_garment.id)]


@pytest.mark.asyncio
async def test_sdk_다른_브랜드_의류_상세_조회는_404다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    other_brand: Brand,
) -> None:
    """SDK 키로 다른 브랜드 의류를 직접 조회하면 404를 반환해야 한다."""
    other_garment = Garment(
        brand_id=other_brand.id,
        name="외부 브랜드 코트",
        category="outer",
    )
    async_session.add(other_garment)
    await async_session.flush()

    config = await _create_sdk_config(async_client, vendor_token)

    response = await async_client.get(
        f"/api/v1/sdk/public/garments/{other_garment.id}",
        headers={"X-API-Key": str(config["api_key"])},
    )

    body = response.json()

    assert response.status_code == 404
    assert body["detail"] == "의류를 찾을 수 없습니다."


@pytest.mark.asyncio
async def test_sdk_레이트리밋_초과시_429와_전용_코드를_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_brand: Brand,
) -> None:
    """SDK 공개 API는 레이트 리밋 초과 시 429를 반환해야 한다."""
    garment = Garment(
        brand_id=test_brand.id,
        name="레이트 리밋 테스트 의류",
        category="top",
    )
    async_session.add(garment)
    await async_session.flush()

    config = await _create_sdk_config(async_client, vendor_token, rate_limit=1)
    headers = {"X-API-Key": str(config["api_key"])}

    first_response = await async_client.get(
        "/api/v1/sdk/public/garments",
        headers=headers,
    )
    second_response = await async_client.get(
        "/api/v1/sdk/public/garments",
        headers=headers,
    )

    assert first_response.status_code == 200
    assert second_response.status_code == 429
    assert second_response.json()["code"] == "RATE_LIMIT_EXCEEDED"


@pytest.mark.asyncio
async def test_sdk_allowed_origins는_빈_배열로_수정할_수_없다(
    async_client: AsyncClient,
    vendor_token: str,
) -> None:
    """SDK 설정 수정 시 빈 allowed_origins는 검증 오류여야 한다."""
    config = await _create_sdk_config(async_client, vendor_token)

    response = await async_client.put(
        f"/api/v1/sdk/configs/{config['id']}",
        json={"allowed_origins": []},
        headers=_auth_header(vendor_token),
    )

    body = response.json()

    assert response.status_code == 422
    assert body["code"] == "UNPROCESSABLE_ENTITY"
    assert body["detail"] == "요청 데이터가 올바르지 않습니다."


@pytest.mark.asyncio
async def test_sdk_key_재생성_후_기존_키는_즉시_실패하고_새_키는_즉시_사용된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_brand: Brand,
) -> None:
    """키 재생성 시 기존 키는 무효화되고 레이트 리밋 카운터도 초기화되어야 한다."""
    garment = Garment(
        brand_id=test_brand.id,
        name="키 재생성 테스트 의류",
        category="top",
    )
    async_session.add(garment)
    await async_session.flush()

    created = await _create_sdk_config(async_client, vendor_token, rate_limit=1)
    old_key = str(created["api_key"])

    first_response = await async_client.get(
        "/api/v1/sdk/public/garments",
        headers={"X-API-Key": old_key},
    )
    assert first_response.status_code == 200

    regenerate_response = await async_client.post(
        f"/api/v1/sdk/configs/{created['id']}/regenerate-key",
        headers=_auth_header(vendor_token),
    )
    regenerate_body = regenerate_response.json()

    assert regenerate_response.status_code == 200

    old_key_response = await async_client.get(
        "/api/v1/sdk/public/garments",
        headers={"X-API-Key": old_key},
    )
    new_key_response = await async_client.get(
        "/api/v1/sdk/public/garments",
        headers={"X-API-Key": regenerate_body["api_key"]},
    )

    assert old_key_response.status_code == 401
    assert old_key_response.json()["code"] == "UNAUTHORIZED"
    assert new_key_response.status_code == 200


@pytest.mark.asyncio
async def test_manager는_brand_id_없이_sdk_설정을_생성할_수_없다(
    async_client: AsyncClient,
    manager_token: str,
) -> None:
    """manager/admin의 brand_id 누락은 권한 오류가 아니라 검증 오류여야 한다."""
    response = await async_client.post(
        "/api/v1/sdk/configs",
        json={"client_name": "관리자 SDK"},
        headers=_auth_header(manager_token),
    )

    body = response.json()

    assert response.status_code == 400
    assert body["code"] == "VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_sdk_키로_생성한_피팅_세션은_sdk_config_id를_저장한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    test_brand: Brand,
) -> None:
    """X-API-Key로 생성한 게스트 피팅 세션은 sdk_config_id를 기록해야 한다."""
    garment = Garment(
        brand_id=test_brand.id,
        name="SDK 세션 테스트 의류",
        category="top",
    )
    async_session.add(garment)
    await async_session.flush()

    created = await _create_sdk_config(async_client, vendor_token)

    response = await async_client.post(
        "/api/v1/fitting-sessions",
        json={"garment_id": str(garment.id)},
        headers={"X-API-Key": str(created["api_key"])},
    )

    body = response.json()
    session = await async_session.get(FittingSession, uuid.UUID(body["id"]))

    assert response.status_code == 201
    assert session is not None
    assert session.user_id is None
    assert session.sdk_config_id == uuid.UUID(str(created["id"]))


@pytest.mark.asyncio
async def test_sdk_키로_다른_브랜드_의류_세션_생성은_404다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    vendor_token: str,
    other_brand: Brand,
) -> None:
    """SDK 키는 자기 브랜드 의류에 대해서만 세션을 시작할 수 있어야 한다."""
    garment = Garment(
        brand_id=other_brand.id,
        name="다른 브랜드 세션 의류",
        category="top",
    )
    async_session.add(garment)
    await async_session.flush()

    created = await _create_sdk_config(async_client, vendor_token)

    response = await async_client.post(
        "/api/v1/fitting-sessions",
        json={"garment_id": str(garment.id)},
        headers={"X-API-Key": str(created["api_key"])},
    )

    body = response.json()

    assert response.status_code == 404
    assert body["detail"] == "의류를 찾을 수 없습니다."
