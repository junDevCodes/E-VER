"""피팅 세션 생성/업데이트/이력 조회 API 통합 테스트이다.

T302: `/fitting-sessions` 생성 API를 구현한다.
T303: `/fitting-sessions/{id}` 업데이트 API를 구현한다.
T304: `/fitting-sessions` 이력 조회 API를 구현한다.
게스트/로그인 사용자 세션 생성, 업데이트, 정책 검증, FK 존재 검증을 다룬다.
"""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.body_preset import BodyPreset
from app.models.brand import Brand
from app.models.fitting_session import FittingSession
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.models.user import User
from app.models.user_body_profile import UserBodyProfile

ENDPOINT = "/api/v1/fitting-sessions"


# ── fixture ──────────────────────────────────────────────────


@pytest_asyncio.fixture
async def test_garment(
    async_session: AsyncSession,
    test_brand: Brand,
) -> Garment:
    """테스트용 의류를 생성한다."""
    garment = Garment(
        name="테스트 티셔츠",
        brand_id=test_brand.id,
        category="top",
        occlusion_hint="upper_body",
    )
    async_session.add(garment)
    await async_session.flush()
    return garment


@pytest_asyncio.fixture
async def test_garment_size(
    async_session: AsyncSession,
    test_garment: Garment,
) -> GarmentSize:
    """테스트용 의류 사이즈를 생성한다."""
    size = GarmentSize(
        garment_id=test_garment.id,
        size="M",
        fit_type="regular",
    )
    async_session.add(size)
    await async_session.flush()
    return size


@pytest_asyncio.fixture
async def test_variant(
    async_session: AsyncSession,
    test_garment: Garment,
    test_garment_size: GarmentSize,
) -> GarmentVariant:
    """테스트용 의류 변형을 생성한다."""
    variant = GarmentVariant(
        garment_id=test_garment.id,
        garment_size_id=test_garment_size.id,
        color="black",
    )
    async_session.add(variant)
    await async_session.flush()
    return variant


@pytest_asyncio.fixture
async def test_body_preset(
    async_session: AsyncSession,
) -> BodyPreset:
    """테스트용 바디 프리셋을 생성한다."""
    unique = uuid.uuid4().hex[:8]
    preset = BodyPreset(
        preset_id=f"male_M_balanced_balanced_{unique}",
        base_gender="male",
        size_band="M",
        upper_body_silhouette="balanced",
        torso_or_pelvis_profile="balanced",
        model_url=f"/assets/body-presets/male_M_{unique}.glb",
        height_cm=175.0,
        chest_cm=95.0,
        waist_cm=80.0,
        hip_cm=95.0,
        shoulder_width_cm=45.0,
        arm_length_cm=60.0,
        inseam_cm=80.0,
        torso_length_cm=45.0,
        neck_to_hip_cm=60.0,
    )
    async_session.add(preset)
    await async_session.flush()
    return preset


@pytest_asyncio.fixture
async def user_body_profile(
    async_session: AsyncSession,
    general_user: User,
) -> UserBodyProfile:
    """테스트 사용자의 바디 프로필을 생성한다."""
    profile = UserBodyProfile(
        user_id=general_user.id,
        profile_name="기본 프로필",
        height_cm=175.0,
        weight_kg=70.0,
    )
    async_session.add(profile)
    await async_session.flush()
    return profile


@pytest_asyncio.fixture
async def other_user_body_profile(
    async_session: AsyncSession,
    admin_user: User,
) -> UserBodyProfile:
    """다른 사용자(admin)의 바디 프로필을 생성한다."""
    profile = UserBodyProfile(
        user_id=admin_user.id,
        profile_name="관리자 프로필",
        height_cm=180.0,
        weight_kg=80.0,
    )
    async_session.add(profile)
    await async_session.flush()
    return profile


# ── 로그인 사용자 세션 생성 ──────────────────────────────────


@pytest.mark.asyncio
async def test_로그인_사용자가_기본_세션을_생성한다(
    async_client: AsyncClient,
    user_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """로그인 사용자가 garment_id만으로 세션을 생성하면 201과 user_id가 반환되어야 한다."""
    payload = {"garment_id": str(test_garment.id)}

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["user_id"] == str(general_user.id)
    assert body["garment_id"] == str(test_garment.id)
    assert body["variant_id"] is None
    assert body["body_preset_id"] is None
    assert body["body_profile_id"] is None
    assert body["body_data_consent"] is False
    assert body["body_data_consented_at"] is None
    assert body["measurement_id"] is None
    assert "id" in body
    assert "created_at" in body
    assert "updated_at" in body


@pytest.mark.asyncio
async def test_로그인_사용자가_variant와_preset을_포함하여_세션을_생성한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
    test_variant: GarmentVariant,
    test_body_preset: BodyPreset,
) -> None:
    """variant_id와 body_preset_id를 포함한 세션 생성 시 해당 값이 설정되어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "variant_id": str(test_variant.id),
        "body_preset_id": str(test_body_preset.id),
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["variant_id"] == str(test_variant.id)
    assert body["body_preset_id"] == str(test_body_preset.id)


@pytest.mark.asyncio
async def test_로그인_사용자가_body_profile을_포함하여_세션을_생성한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
    user_body_profile: UserBodyProfile,
) -> None:
    """본인 소유 body_profile_id를 포함한 세션 생성이 성공해야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_profile_id": str(user_body_profile.id),
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["body_profile_id"] == str(user_body_profile.id)


@pytest.mark.asyncio
async def test_로그인_사용자가_body_data_consent를_true로_설정한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """body_data_consent=true 시 consented_at이 자동 설정되어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_data_consent": True,
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["body_data_consent"] is True
    assert body["body_data_consented_at"] is not None


@pytest.mark.asyncio
async def test_로그인_사용자가_depth_distance를_포함하여_세션을_생성한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """depth_distance_m이 올바르게 저장되어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "depth_distance_m": 1.85,
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["depth_distance_m"] == pytest.approx(1.85)


# ── 게스트 사용자 세션 생성 ──────────────────────────────────


@pytest.mark.asyncio
async def test_게스트_사용자가_세션을_생성한다(
    async_client: AsyncClient,
    test_garment: Garment,
) -> None:
    """인증 없이 세션 생성 시 user_id=null, consent=false로 생성되어야 한다."""
    payload = {"garment_id": str(test_garment.id)}

    response = await async_client.post(ENDPOINT, json=payload)
    body = response.json()

    assert response.status_code == 201
    assert body["user_id"] is None
    assert body["body_data_consent"] is False
    assert body["body_data_consented_at"] is None


@pytest.mark.asyncio
async def test_게스트_사용자가_body_data_consent를_true로_시도하면_거부된다(
    async_client: AsyncClient,
    test_garment: Garment,
) -> None:
    """게스트가 body_data_consent=true로 요청하면 403이어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_data_consent": True,
    }

    response = await async_client.post(ENDPOINT, json=payload)

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_게스트_사용자가_body_profile_id를_사용하면_거부된다(
    async_client: AsyncClient,
    test_garment: Garment,
) -> None:
    """게스트가 body_profile_id를 지정하면 403이어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_profile_id": str(uuid.uuid4()),
    }

    response = await async_client.post(ENDPOINT, json=payload)

    assert response.status_code == 403


# ── FK 존재 검증 ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_존재하지_않는_garment_id로_세션_생성_시_404를_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """존재하지 않는 garment_id로 요청하면 404이어야 한다."""
    payload = {"garment_id": str(uuid.uuid4())}

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_존재하지_않는_variant_id로_세션_생성_시_404를_반환한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """존재하지 않는 variant_id로 요청하면 404이어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "variant_id": str(uuid.uuid4()),
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_다른_garment에_속한_variant_id로_세션_생성_시_400을_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    test_garment: Garment,
    test_brand: Brand,
) -> None:
    """다른 garment에 속한 variant_id로 요청하면 400이어야 한다."""
    # 다른 garment와 그 variant 생성
    other_garment = Garment(
        name="다른 의류",
        brand_id=test_brand.id,
        category="bottom",
        occlusion_hint="none",
    )
    async_session.add(other_garment)
    await async_session.flush()

    other_size = GarmentSize(
        garment_id=other_garment.id,
        size="L",
        fit_type="regular",
    )
    async_session.add(other_size)
    await async_session.flush()

    other_variant = GarmentVariant(
        garment_id=other_garment.id,
        garment_size_id=other_size.id,
        color="white",
    )
    async_session.add(other_variant)
    await async_session.flush()

    payload = {
        "garment_id": str(test_garment.id),
        "variant_id": str(other_variant.id),
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_존재하지_않는_body_preset_id로_세션_생성_시_404를_반환한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """존재하지 않는 body_preset_id로 요청하면 404이어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_preset_id": str(uuid.uuid4()),
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_다른_사용자의_body_profile_id로_세션_생성_시_404를_반환한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
    other_user_body_profile: UserBodyProfile,
) -> None:
    """다른 사용자의 body_profile_id로 요청하면 404이어야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_profile_id": str(other_user_body_profile.id),
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


# ── 입력값 검증 ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_depth_distance가_0이하이면_422를_반환한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
) -> None:
    """depth_distance_m이 0 이하이면 유효성 검증 실패여야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "depth_distance_m": -1.0,
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_garment_id_없이_세션_생성_시_422를_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """garment_id가 없으면 유효성 검증 실패여야 한다."""
    payload: dict = {}

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 422


# ── DB 정합성 검증 ───────────────────────────────────────────


@pytest.mark.asyncio
async def test_생성된_세션이_DB에_정상_저장된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """생성된 세션의 ID로 DB에서 직접 조회하여 필드를 검증한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_data_consent": True,
        "depth_distance_m": 2.0,
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()
    session_id = uuid.UUID(body["id"])

    # DB 직접 검증
    db_session = await async_session.get(FittingSession, session_id)
    assert db_session is not None
    assert db_session.user_id == general_user.id
    assert db_session.garment_id == test_garment.id
    assert db_session.body_data_consent is True
    assert db_session.body_data_consented_at is not None
    assert db_session.depth_distance_m == pytest.approx(2.0)
    assert db_session.duration_seconds is None
    assert db_session.screenshot_url is None


# ── 세션 업데이트 ──────────────────────────────────────────────


@pytest_asyncio.fixture
async def existing_session(
    async_session: AsyncSession,
    general_user: User,
    test_garment: Garment,
) -> FittingSession:
    """업데이트 테스트용 기존 세션을 생성한다."""
    session = FittingSession(
        user_id=general_user.id,
        garment_id=test_garment.id,
    )
    async_session.add(session)
    await async_session.flush()
    return session


@pytest_asyncio.fixture
async def consented_session(
    async_session: AsyncSession,
    general_user: User,
    test_garment: Garment,
) -> FittingSession:
    """body_data_consent=true인 업데이트 테스트용 세션을 생성한다."""
    from datetime import datetime, timezone

    session = FittingSession(
        user_id=general_user.id,
        garment_id=test_garment.id,
        body_data_consent=True,
        body_data_consented_at=datetime.now(timezone.utc),
    )
    async_session.add(session)
    await async_session.flush()
    return session


@pytest.mark.asyncio
async def test_로그인_사용자가_duration_seconds를_업데이트한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
) -> None:
    """duration_seconds 업데이트 시 200과 요청값이 반환되어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"duration_seconds": 120},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["duration_seconds"] == 120


@pytest.mark.asyncio
async def test_로그인_사용자가_consent를_true로_변경한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
) -> None:
    """consent=false에서 true로 변경 시 consented_at이 설정되어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"body_data_consent": True},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["body_data_consent"] is True
    assert body["body_data_consented_at"] is not None


@pytest.mark.asyncio
async def test_consent_true에서_false로_변경_시_400을_반환한다(
    async_client: AsyncClient,
    user_token: str,
    consented_session: FittingSession,
) -> None:
    """consent=true에서 false로 변경 시도 시 400이어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{consented_session.id}",
        json={"body_data_consent": False},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_다른_사용자의_세션_업데이트_시_404를_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    admin_user: User,
    test_garment: Garment,
) -> None:
    """다른 사용자(admin)의 세션을 일반 사용자가 업데이트 시 404이어야 한다."""
    # admin 사용자의 세션 생성
    admin_session = FittingSession(
        user_id=admin_user.id,
        garment_id=test_garment.id,
    )
    async_session.add(admin_session)
    await async_session.flush()

    response = await async_client.put(
        f"{ENDPOINT}/{admin_session.id}",
        json={"duration_seconds": 60},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_존재하지_않는_세션_업데이트_시_404를_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """존재하지 않는 세션 ID로 업데이트 시 404이어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{uuid.uuid4()}",
        json={"duration_seconds": 60},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_인증_없이_세션_업데이트_시_401을_반환한다(
    async_client: AsyncClient,
    existing_session: FittingSession,
) -> None:
    """인증 토큰 없이 업데이트 시 401이어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"duration_seconds": 60},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_variant_id를_업데이트한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
    test_variant: GarmentVariant,
) -> None:
    """variant_id 업데이트 시 200과 설정된 값이 반환되어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"variant_id": str(test_variant.id)},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["variant_id"] == str(test_variant.id)


@pytest.mark.asyncio
async def test_다른_garment의_variant로_업데이트_시_400을_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    existing_session: FittingSession,
    test_brand: Brand,
) -> None:
    """다른 garment에 속한 variant로 업데이트 시 400이어야 한다."""
    # 다른 garment와 그 variant 생성
    other_garment = Garment(
        name="다른 의류",
        brand_id=test_brand.id,
        category="bottom",
        occlusion_hint="none",
    )
    async_session.add(other_garment)
    await async_session.flush()

    other_size = GarmentSize(
        garment_id=other_garment.id,
        size="L",
        fit_type="regular",
    )
    async_session.add(other_size)
    await async_session.flush()

    other_variant = GarmentVariant(
        garment_id=other_garment.id,
        garment_size_id=other_size.id,
        color="white",
    )
    async_session.add(other_variant)
    await async_session.flush()

    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"variant_id": str(other_variant.id)},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_body_preset_id를_업데이트한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
    test_body_preset: BodyPreset,
) -> None:
    """body_preset_id 업데이트 시 200과 설정된 값이 반환되어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"body_preset_id": str(test_body_preset.id)},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["body_preset_id"] == str(test_body_preset.id)


@pytest.mark.asyncio
async def test_body_profile_id를_업데이트한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
    user_body_profile: UserBodyProfile,
) -> None:
    """body_profile_id 업데이트 시 200과 설정된 값이 반환되어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"body_profile_id": str(user_body_profile.id)},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["body_profile_id"] == str(user_body_profile.id)


@pytest.mark.asyncio
async def test_depth_distance_m을_업데이트한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
) -> None:
    """depth_distance_m 업데이트 시 200과 요청값이 반환되어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"depth_distance_m": 2.5},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["depth_distance_m"] == pytest.approx(2.5)


@pytest.mark.asyncio
async def test_duration_seconds가_음수이면_422를_반환한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
) -> None:
    """duration_seconds가 음수이면 유효성 검증 실패여야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"duration_seconds": -1},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_빈_payload로_업데이트하면_기존값이_유지된다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
) -> None:
    """빈 payload 업데이트 시 200이고 기존 값이 변경되지 않아야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={},
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["id"] == str(existing_session.id)
    assert body["duration_seconds"] is None
    assert body["body_data_consent"] is False


# ── 세션 이력 조회 (T304) ──────────────────────────────────────


async def _create_sessions(
    async_session: AsyncSession,
    user: User,
    garment: Garment,
    count: int,
) -> list[FittingSession]:
    """지정 사용자의 피팅 세션을 여러 개 생성하는 헬퍼이다."""
    import asyncio
    from datetime import datetime, timedelta, timezone

    sessions: list[FittingSession] = []
    for i in range(count):
        session = FittingSession(
            user_id=user.id,
            garment_id=garment.id,
            created_at=datetime.now(timezone.utc) + timedelta(seconds=i),
        )
        async_session.add(session)
        sessions.append(session)
        # 정렬 테스트를 위해 시간 간격 보장
        await asyncio.sleep(0)
    await async_session.flush()
    return sessions


@pytest.mark.asyncio
async def test_로그인_사용자가_세션_이력을_조회한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """로그인 사용자가 세션 이력 조회 시 본인의 세션만 반환되어야 한다."""
    await _create_sessions(async_session, general_user, test_garment, 3)

    response = await async_client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 3
    assert body["total"] == 3
    assert body["page"] == 1


@pytest.mark.asyncio
async def test_다른_사용자의_세션은_조회되지_않는다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    general_user: User,
    admin_user: User,
    test_garment: Garment,
) -> None:
    """다른 사용자의 세션은 목록에 포함되지 않아야 한다."""
    # admin 사용자의 세션 2개
    await _create_sessions(async_session, admin_user, test_garment, 2)
    # general 사용자의 세션 1개
    await _create_sessions(async_session, general_user, test_garment, 1)

    response = await async_client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 1
    assert body["total"] == 1
    # 본인 세션만 포함 확인
    for item in body["items"]:
        assert item["user_id"] == str(general_user.id)


@pytest.mark.asyncio
async def test_페이지네이션이_정상_동작한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """페이지네이션 파라미터가 올바르게 적용되어야 한다."""
    await _create_sessions(async_session, general_user, test_garment, 5)

    response = await async_client.get(
        f"{ENDPOINT}?page=1&per_page=2",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 2
    assert body["total"] == 5
    assert body["page"] == 1
    assert body["per_page"] == 2


@pytest.mark.asyncio
async def test_두번째_페이지를_조회한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """두 번째 페이지 조회 시 올바른 개수의 항목이 반환되어야 한다."""
    await _create_sessions(async_session, general_user, test_garment, 5)

    response = await async_client.get(
        f"{ENDPOINT}?page=2&per_page=2",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 2
    assert body["total"] == 5
    assert body["page"] == 2
    assert body["per_page"] == 2


@pytest.mark.asyncio
async def test_세션이_없으면_빈_목록을_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """세션이 없는 사용자가 조회하면 빈 목록이 반환되어야 한다."""
    response = await async_client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["items"] == []
    assert body["total"] == 0


@pytest.mark.asyncio
async def test_인증_없이_세션_이력_조회_시_401을_반환한다(
    async_client: AsyncClient,
) -> None:
    """인증 토큰 없이 세션 이력 조회 시 401이어야 한다."""
    response = await async_client.get(ENDPOINT)

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_created_at_역순으로_정렬된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """세션 목록이 created_at 역순(최신 먼저)으로 정렬되어야 한다."""
    from datetime import datetime, timedelta, timezone

    # 시간 간격을 두고 세션 2개 생성
    old_session = FittingSession(
        user_id=general_user.id,
        garment_id=test_garment.id,
        created_at=datetime.now(timezone.utc) - timedelta(hours=1),
    )
    async_session.add(old_session)
    await async_session.flush()

    new_session = FittingSession(
        user_id=general_user.id,
        garment_id=test_garment.id,
        created_at=datetime.now(timezone.utc),
    )
    async_session.add(new_session)
    await async_session.flush()

    response = await async_client.get(
        ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 2
    # 최신 세션이 먼저 나와야 한다
    assert body["items"][0]["created_at"] > body["items"][1]["created_at"]


@pytest.mark.asyncio
async def test_per_page_범위_초과_시_422를_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """per_page가 100을 초과하면 유효성 검증 실패여야 한다."""
    response = await async_client.get(
        f"{ENDPOINT}?per_page=101",
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_page_0이면_422를_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """page가 0이면 유효성 검증 실패여야 한다."""
    response = await async_client.get(
        f"{ENDPOINT}?page=0",
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 422


# ── 관리자 세션 조회 (T311) ──────────────────────────────────

ADMIN_ENDPOINT = f"{ENDPOINT}/admin"


@pytest.mark.asyncio
async def test_관리자가_전체_세션_목록을_조회한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    admin_user: User,
    general_user: User,
    test_garment: Garment,
) -> None:
    """admin 토큰으로 전체 세션 목록 조회 시 모든 사용자의 세션이 반환되어야 한다."""
    # 일반 사용자 세션 1개
    await _create_sessions(async_session, general_user, test_garment, 1)
    # 관리자 세션 1개
    await _create_sessions(async_session, admin_user, test_garment, 1)

    response = await async_client.get(
        ADMIN_ENDPOINT,
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["total"] >= 2
    assert body["page"] == 1
    assert body["per_page"] == 20


@pytest.mark.asyncio
async def test_일반_사용자가_관리자_세션_API_호출_시_403을_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """일반 사용자(user 역할)가 관리자 세션 API를 호출하면 403이어야 한다."""
    response = await async_client.get(
        ADMIN_ENDPOINT,
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 403


@pytest.mark.asyncio
async def test_관리자_세션_응답에_garment_정보가_포함된다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """관리자 세션 조회 응답에 garment 객체(id, name)가 포함되어야 한다."""
    await _create_sessions(async_session, general_user, test_garment, 1)

    response = await async_client.get(
        ADMIN_ENDPOINT,
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) >= 1
    # garment 객체가 포함되어야 한다
    garment_item = body["items"][0]["garment"]
    assert garment_item is not None
    assert garment_item["id"] == str(test_garment.id)
    assert garment_item["name"] == test_garment.name


@pytest.mark.asyncio
async def test_인증_없이_관리자_세션_API_호출_시_401을_반환한다(
    async_client: AsyncClient,
) -> None:
    """인증 토큰 없이 관리자 세션 API를 호출하면 401이어야 한다."""
    response = await async_client.get(ADMIN_ENDPOINT)

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_매니저가_관리자_세션_API를_호출할_수_있다(
    async_client: AsyncClient,
    manager_token: str,
) -> None:
    """manager 역할도 관리자 세션 API를 호출할 수 있어야 한다."""
    response = await async_client.get(
        ADMIN_ENDPOINT,
        headers={"Authorization": f"Bearer {manager_token}"},
    )

    assert response.status_code == 200


@pytest.mark.asyncio
async def test_관리자_세션_페이지네이션이_동작한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    admin_token: str,
    general_user: User,
    test_garment: Garment,
) -> None:
    """세션 3개 생성 후 per_page=2로 관리자 조회 시 items 2개, total==3이어야 한다."""
    await _create_sessions(async_session, general_user, test_garment, 3)

    response = await async_client.get(
        f"{ADMIN_ENDPOINT}?per_page=2",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert len(body["items"]) == 2
    assert body["total"] == 3
    assert body["per_page"] == 2


# ── 복합 시나리오 보강 ──────────────────────────────────────


@pytest.mark.asyncio
async def test_여러_필드를_동시에_업데이트한다(
    async_client: AsyncClient,
    user_token: str,
    existing_session: FittingSession,
    test_variant: GarmentVariant,
) -> None:
    """duration_seconds, depth_distance_m, variant_id를 동시 업데이트하면 모두 반영되어야 한다."""
    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={
            "duration_seconds": 90,
            "depth_distance_m": 2.1,
            "variant_id": str(test_variant.id),
        },
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["duration_seconds"] == 90
    assert body["depth_distance_m"] == pytest.approx(2.1)
    assert body["variant_id"] == str(test_variant.id)


@pytest.mark.asyncio
async def test_screenshot_url을_업데이트한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
    user_token: str,
    existing_session: FittingSession,
) -> None:
    """screenshot_url 업데이트 시 200이고 DB에 값이 저장되어야 한다."""
    screenshot = "https://cdn.example.com/screenshots/abc123.png"

    response = await async_client.put(
        f"{ENDPOINT}/{existing_session.id}",
        json={"screenshot_url": screenshot},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    assert response.status_code == 200

    # 응답 스키마에 screenshot_url이 없으므로 DB 직접 검증
    db_session = await async_session.get(FittingSession, existing_session.id)
    assert db_session is not None
    assert db_session.screenshot_url == screenshot


@pytest.mark.asyncio
async def test_body_profile_id와_consent를_동시에_설정하여_세션을_생성한다(
    async_client: AsyncClient,
    user_token: str,
    test_garment: Garment,
    user_body_profile: UserBodyProfile,
) -> None:
    """body_profile_id와 body_data_consent=true를 동시에 포함한 세션 생성이 성공해야 한다."""
    payload = {
        "garment_id": str(test_garment.id),
        "body_profile_id": str(user_body_profile.id),
        "body_data_consent": True,
    }

    response = await async_client.post(
        ENDPOINT,
        json=payload,
        headers={"Authorization": f"Bearer {user_token}"},
    )
    body = response.json()

    assert response.status_code == 201
    assert body["body_profile_id"] == str(user_body_profile.id)
    assert body["body_data_consent"] is True
    assert body["body_data_consented_at"] is not None
