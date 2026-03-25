"""신체 측정 저장/조회 API 통합 테스트이다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.fitting_session import FittingSession
from app.models.garment import Garment
from app.models.user import User


@pytest_asyncio.fixture
async def measurement_garment(
    async_session: AsyncSession,
    test_brand,
) -> Garment:
    """측정 저장 테스트용 의류를 생성한다."""
    garment = Garment(
        name="측정 테스트 의류",
        brand_id=test_brand.id,
        category="top",
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest_asyncio.fixture
async def consented_session(
    async_session: AsyncSession,
    general_user: User,
    measurement_garment: Garment,
) -> FittingSession:
    """동의된 로그인 사용자 세션을 생성한다."""
    session = FittingSession(
        user_id=general_user.id,
        garment_id=measurement_garment.id,
        body_data_consent=True,
        body_data_consented_at=datetime.now(timezone.utc),
    )
    async_session.add(session)
    await async_session.flush()
    return session


@pytest_asyncio.fixture
async def non_consented_session(
    async_session: AsyncSession,
    general_user: User,
    measurement_garment: Garment,
) -> FittingSession:
    """미동의 로그인 사용자 세션을 생성한다."""
    session = FittingSession(
        user_id=general_user.id,
        garment_id=measurement_garment.id,
        body_data_consent=False,
    )
    async_session.add(session)
    await async_session.flush()
    return session


def _measurement_payload(session_id: str) -> dict[str, object]:
    """테스트용 측정 저장 요청 바디를 구성한다."""
    return {
        "session_id": session_id,
        "measurement_method": "silhouette_bmi",
        "shoulder_width_cm": 44.2,
        "chest_circumference_cm": 96.5,
        "waist_circumference_cm": 80.3,
        "hip_circumference_cm": 95.8,
        "height_cm": 175.5,
        "arm_length_left_cm": 60.2,
        "arm_length_right_cm": 60.5,
        "inseam_left_cm": 78.5,
        "inseam_right_cm": 78.3,
        "torso_length_cm": 42.8,
        "neck_to_hip_cm": 58.1,
        "accuracy_grade": "standard",
        "confidence_score": 0.92,
    }


@pytest.mark.asyncio
async def test_동의된_세션에_신체_측정을_저장한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    consented_session: FittingSession,
) -> None:
    """동의된 본인 세션이면 측정 저장과 session.measurement_id 동기화가 성공해야 한다."""
    response = await async_client.post(
        "/api/v1/body-measurements",
        json=_measurement_payload(str(consented_session.id)),
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["session_id"] == str(consented_session.id)
    assert body["measurement_method"] == "silhouette_bmi"
    assert body["accuracy_grade"] == "standard"

    await async_session.refresh(consented_session)
    assert str(consented_session.measurement_id) == body["id"]


@pytest.mark.asyncio
async def test_미동의_세션에는_신체_측정_저장을_거부한다(
    async_client: AsyncClient,
    user_token: str,
    non_consented_session: FittingSession,
) -> None:
    """body_data_consent=false 세션이면 403을 반환해야 한다."""
    response = await async_client.post(
        "/api/v1/body-measurements",
        json=_measurement_payload(str(non_consented_session.id)),
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403
    assert response.json()["detail"] == (
        "신체 데이터 저장에 동의하지 않은 세션에는 데이터를 저장할 수 없습니다."
    )


@pytest.mark.asyncio
async def test_MVP에서_silhouette_depth_측정은_422를_반환한다(
    async_client: AsyncClient,
    user_token: str,
    consented_session: FittingSession,
) -> None:
    """MVP 범위를 벗어나는 silhouette_depth 요청은 검증 단계에서 차단해야 한다."""
    payload = _measurement_payload(str(consented_session.id))
    payload["measurement_method"] = "silhouette_depth"

    response = await async_client.post(
        "/api/v1/body-measurements",
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_세션별_신체_측정_이력을_조회한다(
    async_client: AsyncClient,
    user_token: str,
    consented_session: FittingSession,
) -> None:
    """세션에 저장된 측정 이력을 최신순으로 조회할 수 있어야 한다."""
    create_response = await async_client.post(
        "/api/v1/body-measurements",
        json=_measurement_payload(str(consented_session.id)),
        headers={"Authorization": f"Bearer {user_token}"},
    )
    measurement_id = create_response.json()["id"]

    list_response = await async_client.get(
        f"/api/v1/fitting-sessions/{consented_session.id}/measurements",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    detail_response = await async_client.get(
        f"/api/v1/body-measurements/{measurement_id}",
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert list_response.status_code == 200
    list_body = list_response.json()
    assert len(list_body) == 1
    assert list_body[0]["id"] == measurement_id

    assert detail_response.status_code == 200
    assert detail_response.json()["id"] == measurement_id


@pytest.mark.asyncio
async def test_인증_없이_측정_저장_시_401(
    async_client: AsyncClient,
    consented_session: FittingSession,
) -> None:
    """인증 없이 측정 저장 요청 시 401을 반환해야 한다."""
    response = await async_client.post(
        "/api/v1/body-measurements",
        json=_measurement_payload(str(consented_session.id)),
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_필수_필드_누락_시_422(
    async_client: AsyncClient,
    user_token: str,
    consented_session: FittingSession,
) -> None:
    """session_id 없이 측정 저장 시 422를 반환해야 한다."""
    response = await async_client.post(
        "/api/v1/body-measurements",
        json={
            "measurement_method": "silhouette_bmi",
            "shoulder_width_cm": 44.2,
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_존재하지_않는_세션_ID로_측정_저장_시_404(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """존재하지 않는 세션 ID로 측정 저장 시 404를 반환해야 한다."""
    payload = _measurement_payload(str(uuid.uuid4()))
    response = await async_client.post(
        "/api/v1/body-measurements",
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_극단값_측정도_정상_저장된다(
    async_client: AsyncClient,
    user_token: str,
    consented_session: FittingSession,
) -> None:
    """큰 값의 측정 데이터도 정상 저장되어야 한다."""
    payload = _measurement_payload(str(consented_session.id))
    payload["height_cm"] = 210.0
    payload["chest_circumference_cm"] = 130.0
    payload["waist_circumference_cm"] = 120.0

    response = await async_client.post(
        "/api/v1/body-measurements",
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["height_cm"] == 210.0
