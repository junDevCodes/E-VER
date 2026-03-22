"""피팅 세션 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ForbiddenError, NotFoundError, ValidationError
from app.models.body_measurement import BodyMeasurement
from app.models.body_preset import BodyPreset
from app.models.fitting_session import FittingSession
from app.models.garment import Garment
from app.models.garment_variant import GarmentVariant
from app.models.user import User
from app.models.user_body_profile import UserBodyProfile
from app.schemas.fitting_session import FittingSessionCreate, FittingSessionUpdate

logger = logging.getLogger(__name__)


async def create_fitting_session(
    db: AsyncSession,
    payload: FittingSessionCreate,
    user: User | None,
    *,
    sdk_config_id: uuid.UUID | None = None,
    sdk_brand_id: uuid.UUID | None = None,
) -> FittingSession:
    """피팅 세션을 생성한다.

    - 게스트(user=None): user_id=NULL, body_data_consent=False 강제, body_profile_id 사용 불가
    - 로그인 사용자: user_id 자동 설정, body_data_consent 설정 가능
    - garment_id, variant_id, body_preset_id, body_profile_id 존재 여부를 검증한다.
    - variant_id 지정 시 해당 garment_id에 속하는지 검증한다.
    - body_profile_id 지정 시 본인 소유인지 검증한다.
    """
    # 게스트 사용자 정책 검증
    if user is None:
        if payload.body_data_consent:
            raise ForbiddenError(
                "게스트 사용자는 신체 데이터 저장에 동의할 수 없습니다."
            )
        if payload.body_profile_id is not None:
            raise ForbiddenError("게스트 사용자는 바디 프로필을 사용할 수 없습니다.")

    # garment 존재 확인
    await _verify_garment_exists(
        db,
        payload.garment_id,
        brand_id=sdk_brand_id,
    )

    # variant 존재 및 garment 소속 확인
    if payload.variant_id is not None:
        await _verify_variant_belongs_to_garment(
            db, payload.variant_id, payload.garment_id
        )

    # body_preset 존재 확인
    if payload.body_preset_id is not None:
        await _verify_body_preset_exists(db, payload.body_preset_id)

    # body_profile 존재 및 소유권 확인
    if payload.body_profile_id is not None and user is not None:
        await _verify_body_profile_ownership(db, payload.body_profile_id, user.id)

    # body_data_consented_at 산정
    consented_at: datetime | None = None
    if payload.body_data_consent and user is not None:
        consented_at = datetime.now(timezone.utc)

    session = FittingSession(
        user_id=user.id if user is not None else None,
        garment_id=payload.garment_id,
        variant_id=payload.variant_id,
        body_preset_id=payload.body_preset_id,
        body_profile_id=payload.body_profile_id if user is not None else None,
        sdk_config_id=sdk_config_id,
        depth_distance_m=payload.depth_distance_m,
        body_data_consent=payload.body_data_consent if user is not None else False,
        body_data_consented_at=consented_at,
    )
    db.add(session)
    await db.flush()
    await db.refresh(session)

    logger.info(
        "피팅 세션 생성 완료: session_id=%s, user_id=%s, garment_id=%s",
        session.id,
        session.user_id,
        session.garment_id,
    )
    return session


async def update_fitting_session(
    db: AsyncSession,
    session_id: uuid.UUID,
    payload: FittingSessionUpdate,
    user: User,
) -> FittingSession:
    """피팅 세션을 업데이트한다.

    - 본인 세션만 업데이트 가능하다.
    - body_data_consent는 false -> true 전환만 가능하다.
    - variant_id, body_preset_id, body_profile_id 변경 시 FK 검증을 수행한다.
    """
    # 세션 존재 및 소유권 검증
    session = await db.get(FittingSession, session_id)
    if session is None or session.user_id != user.id:
        raise NotFoundError("피팅 세션을 찾을 수 없습니다.")

    # 명시적으로 전달된 필드만 추출
    update_data = payload.model_dump(exclude_unset=True)

    # body_data_consent 정책 검증: true -> false 전환 금지
    if "body_data_consent" in update_data:
        new_consent = update_data["body_data_consent"]
        if session.body_data_consent and not new_consent:
            raise ValidationError("동의 철회는 별도 정책을 통해 처리해야 합니다.")
        # false -> true 전환 시 consented_at 자동 설정
        if not session.body_data_consent and new_consent:
            session.body_data_consented_at = datetime.now(timezone.utc)

    # variant_id 변경 시 garment 소속 검증
    if "variant_id" in update_data and update_data["variant_id"] is not None:
        await _verify_variant_belongs_to_garment(
            db, update_data["variant_id"], session.garment_id
        )

    # body_preset_id 변경 시 존재 여부 검증
    if "body_preset_id" in update_data and update_data["body_preset_id"] is not None:
        await _verify_body_preset_exists(db, update_data["body_preset_id"])

    # body_profile_id 변경 시 소유권 검증
    if "body_profile_id" in update_data and update_data["body_profile_id"] is not None:
        await _verify_body_profile_ownership(
            db, update_data["body_profile_id"], user.id
        )

    # measurement_id 변경 시 같은 세션 소속 검증
    if "measurement_id" in update_data and update_data["measurement_id"] is not None:
        await _verify_measurement_belongs_to_session(
            db,
            update_data["measurement_id"],
            session.id,
        )

    # 필드 업데이트 적용
    for field, value in update_data.items():
        setattr(session, field, value)

    await db.flush()
    await db.refresh(session)

    logger.info(
        "피팅 세션 업데이트 완료: session_id=%s, user_id=%s, 변경 필드=%s",
        session.id,
        session.user_id,
        list(update_data.keys()),
    )
    return session


async def validate_body_data_storage_policy(
    db: AsyncSession,
    session_id: uuid.UUID,
    user: User,
) -> FittingSession:
    """신체 데이터 저장 정책을 검증하고 세션을 반환한다.

    측정 데이터를 저장하기 전에 반드시 호출해야 한다.
    - 세션이 존재하고 본인 소유인지 확인한다.
    - 게스트 세션이면 저장 불가(ForbiddenError).
    - body_data_consent=false이면 저장 불가(ForbiddenError).

    Returns:
        검증 통과한 FittingSession 객체
    """
    session = await db.get(FittingSession, session_id)
    if session is None or session.user_id != user.id:
        raise NotFoundError("피팅 세션을 찾을 수 없습니다.")

    # T305: 게스트 세션 정책 - user_id가 NULL이면 저장 불가
    if session.user_id is None:
        raise ForbiddenError("게스트 세션에는 신체 데이터를 저장할 수 없습니다.")

    # T306: 동의 정책 - consent가 false이면 저장 불가
    if not session.body_data_consent:
        raise ForbiddenError(
            "신체 데이터 저장에 동의하지 않은 세션에는 데이터를 저장할 수 없습니다."
        )

    logger.info(
        "신체 데이터 저장 정책 검증 통과: session_id=%s, user_id=%s",
        session.id,
        session.user_id,
    )
    return session


async def list_fitting_sessions(
    db: AsyncSession,
    user: User,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[FittingSession], int]:
    """사용자의 피팅 세션 목록을 조회한다.

    - 본인 세션만 조회한다.
    - created_at 역순으로 정렬한다.
    - (세션 목록, 전체 건수) 튜플을 반환한다.
    """
    # 전체 건수 조회
    count_stmt = (
        select(func.count())
        .select_from(FittingSession)
        .where(
            FittingSession.user_id == user.id,
        )
    )
    total_result = await db.execute(count_stmt)
    total = total_result.scalar_one()

    # 페이지네이션 적용 목록 조회
    list_stmt = (
        select(FittingSession)
        .where(FittingSession.user_id == user.id)
        .order_by(FittingSession.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    result = await db.execute(list_stmt)
    items = list(result.scalars().all())

    logger.info(
        "피팅 세션 목록 조회 완료: user_id=%s, total=%d, page=%d, per_page=%d",
        user.id,
        total,
        page,
        per_page,
    )
    return items, total


async def list_all_fitting_sessions(
    db: AsyncSession,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[FittingSession], int]:
    """관리자용 전체 피팅 세션 목록을 조회한다.

    - 모든 사용자의 세션을 반환한다.
    - garment 관계를 eager load한다.
    - created_at 역순으로 정렬한다.
    - (세션 목록, 전체 건수) 튜플을 반환한다.
    """
    # 전체 건수 조회
    count_stmt = select(func.count()).select_from(FittingSession)
    total_result = await db.execute(count_stmt)
    total = total_result.scalar_one()

    # garment eager loading 포함 목록 조회
    list_stmt = (
        select(FittingSession)
        .options(selectinload(FittingSession.garment))
        .order_by(FittingSession.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    result = await db.execute(list_stmt)
    items = list(result.scalars().all())

    logger.info(
        "관리자 전체 피팅 세션 목록 조회 완료: total=%d, page=%d, per_page=%d",
        total,
        page,
        per_page,
    )
    return items, total


async def _verify_garment_exists(
    db: AsyncSession,
    garment_id: uuid.UUID,
    *,
    brand_id: uuid.UUID | None = None,
) -> Garment:
    """garment가 존재하는지 확인한다."""
    garment = await db.get(Garment, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    if brand_id is not None and garment.brand_id != brand_id:
        raise NotFoundError("의류를 찾을 수 없습니다.")
    return garment


async def _verify_variant_belongs_to_garment(
    db: AsyncSession,
    variant_id: uuid.UUID,
    garment_id: uuid.UUID,
) -> None:
    """variant가 존재하고 해당 garment에 속하는지 확인한다."""
    stmt = select(GarmentVariant).where(GarmentVariant.id == variant_id)
    result = await db.execute(stmt)
    variant = result.scalar_one_or_none()

    if variant is None:
        raise NotFoundError("의류 변형(variant)을 찾을 수 없습니다.")

    if variant.garment_id != garment_id:
        raise ValidationError("해당 변형(variant)은 지정된 의류에 속하지 않습니다.")


async def _verify_body_preset_exists(
    db: AsyncSession,
    body_preset_id: uuid.UUID,
) -> None:
    """body_preset이 존재하는지 확인한다."""
    preset = await db.get(BodyPreset, body_preset_id)
    if preset is None:
        raise NotFoundError("바디 프리셋을 찾을 수 없습니다.")


async def _verify_body_profile_ownership(
    db: AsyncSession,
    body_profile_id: uuid.UUID,
    user_id: uuid.UUID,
) -> None:
    """body_profile이 존재하고 해당 사용자 소유인지 확인한다."""
    stmt = select(UserBodyProfile).where(
        UserBodyProfile.id == body_profile_id,
        UserBodyProfile.user_id == user_id,
    )
    result = await db.execute(stmt)
    profile = result.scalar_one_or_none()

    if profile is None:
        raise NotFoundError("바디 프로필을 찾을 수 없습니다.")


async def _verify_measurement_belongs_to_session(
    db: AsyncSession,
    measurement_id: uuid.UUID,
    session_id: uuid.UUID,
) -> None:
    """measurement가 존재하고 해당 세션에 속하는지 확인한다."""
    stmt = select(BodyMeasurement).where(BodyMeasurement.id == measurement_id)
    result = await db.execute(stmt)
    measurement = result.scalar_one_or_none()

    if measurement is None:
        raise NotFoundError("신체 측정 결과를 찾을 수 없습니다.")

    if measurement.session_id != session_id:
        raise ValidationError(
            "해당 신체 측정 결과는 지정된 피팅 세션에 속하지 않습니다."
        )
