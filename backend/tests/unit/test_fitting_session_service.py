"""피팅 세션 서비스 단위 테스트이다.

T302: create_fitting_session 서비스의 비즈니스 규칙을 검증한다.
T305/T306: validate_body_data_storage_policy 저장 정책 검증을 테스트한다.
"""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ForbiddenError, NotFoundError, ValidationError
from app.models.body_preset import BodyPreset
from app.models.brand import Brand
from app.models.fitting_session import FittingSession
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.models.user import User
from app.models.user_body_profile import UserBodyProfile
from app.schemas.fitting_session import FittingSessionCreate
from app.services.fitting_session import (
    create_fitting_session,
    validate_body_data_storage_policy,
)


# ── fixture ──────────────────────────────────────────────────


@pytest_asyncio.fixture
async def brand(async_session: AsyncSession) -> Brand:
    """테스트용 브랜드를 생성한다."""
    b = Brand(name=f"브랜드_{uuid.uuid4().hex[:6]}", contact_email="b@test.com")
    async_session.add(b)
    await async_session.flush()
    return b


@pytest_asyncio.fixture
async def garment(async_session: AsyncSession, brand: Brand) -> Garment:
    """테스트용 의류를 생성한다."""
    g = Garment(
        name="테스트 의류",
        brand_id=brand.id,
        category="top",
        occlusion_hint="upper_body",
    )
    async_session.add(g)
    await async_session.flush()
    return g


@pytest_asyncio.fixture
async def garment_size(
    async_session: AsyncSession,
    garment: Garment,
) -> GarmentSize:
    """테스트용 의류 사이즈를 생성한다."""
    gs = GarmentSize(
        garment_id=garment.id,
        size="L",
        fit_type="regular",
    )
    async_session.add(gs)
    await async_session.flush()
    return gs


@pytest_asyncio.fixture
async def variant(
    async_session: AsyncSession,
    garment: Garment,
    garment_size: GarmentSize,
) -> GarmentVariant:
    """테스트용 의류 변형을 생성한다."""
    v = GarmentVariant(
        garment_id=garment.id,
        garment_size_id=garment_size.id,
        color="navy",
    )
    async_session.add(v)
    await async_session.flush()
    return v


@pytest_asyncio.fixture
async def body_preset(async_session: AsyncSession) -> BodyPreset:
    """테스트용 바디 프리셋을 생성한다."""
    unique = uuid.uuid4().hex[:8]
    bp = BodyPreset(
        preset_id=f"female_S_narrow_tapered_{unique}",
        base_gender="female",
        size_band="S",
        upper_body_silhouette="narrow",
        torso_or_pelvis_profile="tapered",
        model_url=f"/assets/body-presets/female_S_{unique}.glb",
        height_cm=160.0,
        chest_cm=82.0,
        waist_cm=64.0,
        hip_cm=88.0,
        shoulder_width_cm=38.0,
        arm_length_cm=54.0,
        inseam_cm=74.0,
        torso_length_cm=40.0,
        neck_to_hip_cm=55.0,
    )
    async_session.add(bp)
    await async_session.flush()
    return bp


# ── 로그인 사용자 테스트 ─────────────────────────────────────


@pytest.mark.asyncio
async def test_로그인_사용자_기본_세션_생성(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
) -> None:
    """로그인 사용자가 garment_id만으로 세션을 생성할 수 있다."""
    payload = FittingSessionCreate(garment_id=garment.id)

    session = await create_fitting_session(async_session, payload, general_user)

    assert isinstance(session, FittingSession)
    assert session.user_id == general_user.id
    assert session.garment_id == garment.id
    assert session.body_data_consent is False
    assert session.body_data_consented_at is None


@pytest.mark.asyncio
async def test_로그인_사용자_consent_true시_consented_at_설정(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
) -> None:
    """body_data_consent=True 시 consented_at이 자동 설정되어야 한다."""
    payload = FittingSessionCreate(
        garment_id=garment.id,
        body_data_consent=True,
    )

    session = await create_fitting_session(async_session, payload, general_user)

    assert session.body_data_consent is True
    assert session.body_data_consented_at is not None


@pytest.mark.asyncio
async def test_로그인_사용자_전체_필드_세션_생성(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
    variant: GarmentVariant,
    body_preset: BodyPreset,
) -> None:
    """모든 선택 필드를 포함하여 세션을 생성할 수 있다."""
    profile = UserBodyProfile(
        user_id=general_user.id,
        profile_name="테스트 프로필",
        height_cm=175.0,
    )
    async_session.add(profile)
    await async_session.flush()

    payload = FittingSessionCreate(
        garment_id=garment.id,
        variant_id=variant.id,
        body_preset_id=body_preset.id,
        body_profile_id=profile.id,
        depth_distance_m=1.5,
        body_data_consent=True,
    )

    session = await create_fitting_session(async_session, payload, general_user)

    assert session.variant_id == variant.id
    assert session.body_preset_id == body_preset.id
    assert session.body_profile_id == profile.id
    assert session.depth_distance_m == pytest.approx(1.5)


# ── 게스트 사용자 테스트 ─────────────────────────────────────


@pytest.mark.asyncio
async def test_게스트_기본_세션_생성(
    async_session: AsyncSession,
    garment: Garment,
) -> None:
    """게스트 사용자가 세션을 생성하면 user_id=None이어야 한다."""
    payload = FittingSessionCreate(garment_id=garment.id)

    session = await create_fitting_session(async_session, payload, user=None)

    assert session.user_id is None
    assert session.body_data_consent is False


@pytest.mark.asyncio
async def test_게스트_consent_true_거부(
    async_session: AsyncSession,
    garment: Garment,
) -> None:
    """게스트가 body_data_consent=True로 요청하면 ForbiddenError가 발생한다."""
    payload = FittingSessionCreate(
        garment_id=garment.id,
        body_data_consent=True,
    )

    with pytest.raises(ForbiddenError):
        await create_fitting_session(async_session, payload, user=None)


@pytest.mark.asyncio
async def test_게스트_body_profile_사용_거부(
    async_session: AsyncSession,
    garment: Garment,
) -> None:
    """게스트가 body_profile_id를 지정하면 ForbiddenError가 발생한다."""
    payload = FittingSessionCreate(
        garment_id=garment.id,
        body_profile_id=uuid.uuid4(),
    )

    with pytest.raises(ForbiddenError):
        await create_fitting_session(async_session, payload, user=None)


# ── FK 존재 검증 테스트 ──────────────────────────────────────


@pytest.mark.asyncio
async def test_존재하지_않는_garment_id_NotFoundError(
    async_session: AsyncSession,
    general_user: User,
) -> None:
    """존재하지 않는 garment_id로 요청하면 NotFoundError가 발생한다."""
    payload = FittingSessionCreate(garment_id=uuid.uuid4())

    with pytest.raises(NotFoundError, match="의류를 찾을 수 없습니다"):
        await create_fitting_session(async_session, payload, general_user)


@pytest.mark.asyncio
async def test_존재하지_않는_variant_id_NotFoundError(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
) -> None:
    """존재하지 않는 variant_id로 요청하면 NotFoundError가 발생한다."""
    payload = FittingSessionCreate(
        garment_id=garment.id,
        variant_id=uuid.uuid4(),
    )

    with pytest.raises(NotFoundError, match="변형"):
        await create_fitting_session(async_session, payload, general_user)


@pytest.mark.asyncio
async def test_다른_garment의_variant_id_ValidationError(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
    brand: Brand,
) -> None:
    """다른 garment에 속한 variant_id로 요청하면 ValidationError가 발생한다."""
    other_garment = Garment(
        name="다른 의류",
        brand_id=brand.id,
        category="bottom",
        occlusion_hint="none",
    )
    async_session.add(other_garment)
    await async_session.flush()

    other_size = GarmentSize(
        garment_id=other_garment.id,
        size="S",
        fit_type="regular",
    )
    async_session.add(other_size)
    await async_session.flush()

    other_variant = GarmentVariant(
        garment_id=other_garment.id,
        garment_size_id=other_size.id,
        color="red",
    )
    async_session.add(other_variant)
    await async_session.flush()

    payload = FittingSessionCreate(
        garment_id=garment.id,
        variant_id=other_variant.id,
    )

    with pytest.raises(ValidationError, match="속하지 않습니다"):
        await create_fitting_session(async_session, payload, general_user)


@pytest.mark.asyncio
async def test_존재하지_않는_body_preset_id_NotFoundError(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
) -> None:
    """존재하지 않는 body_preset_id로 요청하면 NotFoundError가 발생한다."""
    payload = FittingSessionCreate(
        garment_id=garment.id,
        body_preset_id=uuid.uuid4(),
    )

    with pytest.raises(NotFoundError, match="프리셋"):
        await create_fitting_session(async_session, payload, general_user)


@pytest.mark.asyncio
async def test_다른_사용자의_body_profile_id_NotFoundError(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
    admin_user: User,
) -> None:
    """다른 사용자의 body_profile_id로 요청하면 NotFoundError가 발생한다."""
    other_profile = UserBodyProfile(
        user_id=admin_user.id,
        profile_name="다른 프로필",
        height_cm=180.0,
    )
    async_session.add(other_profile)
    await async_session.flush()

    payload = FittingSessionCreate(
        garment_id=garment.id,
        body_profile_id=other_profile.id,
    )

    with pytest.raises(NotFoundError, match="프로필"):
        await create_fitting_session(async_session, payload, general_user)


# ── T305/T306: 신체 데이터 저장 정책 검증 ─────────────────


@pytest.mark.asyncio
async def test_게스트_세션에_데이터_저장_시_NotFoundError를_발생시킨다(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
) -> None:
    """게스트 세션(user_id=None)에 로그인 사용자가 저장을 시도하면 NotFoundError가 발생한다.

    세션의 user_id가 None이므로 요청 사용자의 id와 불일치하여
    보안상 NotFoundError로 숨겨진다.
    """
    guest_session = FittingSession(
        user_id=None,
        garment_id=garment.id,
        body_data_consent=False,
    )
    async_session.add(guest_session)
    await async_session.flush()

    with pytest.raises(NotFoundError, match="피팅 세션을 찾을 수 없습니다"):
        await validate_body_data_storage_policy(
            async_session, guest_session.id, general_user
        )


@pytest.mark.asyncio
async def test_미동의_세션에_데이터_저장_시_ForbiddenError를_발생시킨다(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
) -> None:
    """body_data_consent=False인 로그인 세션에 저장을 시도하면 ForbiddenError가 발생한다."""
    unconsented_session = FittingSession(
        user_id=general_user.id,
        garment_id=garment.id,
        body_data_consent=False,
    )
    async_session.add(unconsented_session)
    await async_session.flush()

    with pytest.raises(ForbiddenError, match="동의하지 않은"):
        await validate_body_data_storage_policy(
            async_session, unconsented_session.id, general_user
        )


@pytest.mark.asyncio
async def test_동의_세션에_데이터_저장_시_세션을_반환한다(
    async_session: AsyncSession,
    general_user: User,
    garment: Garment,
) -> None:
    """body_data_consent=True인 로그인 세션에 저장을 시도하면 FittingSession이 반환된다."""
    from datetime import datetime, timezone

    consented_session = FittingSession(
        user_id=general_user.id,
        garment_id=garment.id,
        body_data_consent=True,
        body_data_consented_at=datetime.now(timezone.utc),
    )
    async_session.add(consented_session)
    await async_session.flush()

    result = await validate_body_data_storage_policy(
        async_session, consented_session.id, general_user
    )

    assert isinstance(result, FittingSession)
    assert result.id == consented_session.id
    assert result.body_data_consent is True


@pytest.mark.asyncio
async def test_다른_사용자의_세션에_데이터_저장_시_NotFoundError를_발생시킨다(
    async_session: AsyncSession,
    general_user: User,
    admin_user: User,
    garment: Garment,
) -> None:
    """다른 사용자(admin)의 세션에 일반 사용자가 저장을 시도하면 NotFoundError가 발생한다."""
    from datetime import datetime, timezone

    admin_session = FittingSession(
        user_id=admin_user.id,
        garment_id=garment.id,
        body_data_consent=True,
        body_data_consented_at=datetime.now(timezone.utc),
    )
    async_session.add(admin_session)
    await async_session.flush()

    with pytest.raises(NotFoundError, match="피팅 세션을 찾을 수 없습니다"):
        await validate_body_data_storage_policy(
            async_session, admin_session.id, general_user
        )


@pytest.mark.asyncio
async def test_존재하지_않는_세션에_데이터_저장_시_NotFoundError를_발생시킨다(
    async_session: AsyncSession,
    general_user: User,
) -> None:
    """존재하지 않는 세션 ID로 저장을 시도하면 NotFoundError가 발생한다."""
    with pytest.raises(NotFoundError, match="피팅 세션을 찾을 수 없습니다"):
        await validate_body_data_storage_policy(
            async_session, uuid.uuid4(), general_user
        )
