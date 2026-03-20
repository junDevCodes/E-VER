"""신체 측정 저장/조회 비즈니스 로직을 제공한다."""

from __future__ import annotations

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.core.utils import utc_now
from app.models.body_measurement import BodyMeasurement
from app.models.fitting_session import FittingSession
from app.models.user import User
from app.schemas.measurement import BodyMeasurementCreate
from app.services.fitting_session import validate_body_data_storage_policy

logger = logging.getLogger(__name__)


async def create_body_measurement(
    db: AsyncSession,
    payload: BodyMeasurementCreate,
    user: User,
) -> BodyMeasurement:
    """신체 측정 결과를 저장하고 세션의 최신 measurement_id를 동기화한다."""
    session = await validate_body_data_storage_policy(db, payload.session_id, user)

    measurement = BodyMeasurement(**payload.model_dump())
    db.add(measurement)
    await db.flush()

    session.measurement_id = measurement.id
    session.updated_at = utc_now()
    await db.flush()
    await db.refresh(measurement)

    logger.info(
        "신체 측정 저장 완료: measurement_id=%s, session_id=%s, user_id=%s",
        measurement.id,
        measurement.session_id,
        user.id,
    )
    return measurement


async def get_body_measurement(
    db: AsyncSession,
    measurement_id: uuid.UUID,
    user: User,
) -> BodyMeasurement:
    """현재 사용자 소유의 신체 측정 결과를 조회한다."""
    stmt = select(BodyMeasurement).where(BodyMeasurement.id == measurement_id)
    result = await db.execute(stmt)
    measurement = result.scalar_one_or_none()

    if measurement is None:
        raise NotFoundError("신체 측정 결과를 찾을 수 없습니다.")

    session = await db.get(FittingSession, measurement.session_id)
    if session is None or session.user_id != user.id:
        raise NotFoundError("신체 측정 결과를 찾을 수 없습니다.")

    return measurement


async def list_session_measurements(
    db: AsyncSession,
    session_id: uuid.UUID,
    user: User,
) -> list[BodyMeasurement]:
    """현재 사용자 소유 세션의 신체 측정 이력을 반환한다."""
    session = await db.get(FittingSession, session_id)
    if session is None or session.user_id != user.id:
        raise NotFoundError("피팅 세션을 찾을 수 없습니다.")

    stmt = (
        select(BodyMeasurement)
        .where(BodyMeasurement.session_id == session_id)
        .order_by(BodyMeasurement.created_at.desc())
    )
    result = await db.execute(stmt)
    measurements = list(result.scalars().all())

    logger.info(
        "세션 측정 이력 조회 완료: session_id=%s, user_id=%s, count=%d",
        session_id,
        user.id,
        len(measurements),
    )
    return measurements
