"""신체 측정 저장/조회 API 엔드포인트를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.measurement import BodyMeasurementCreate, BodyMeasurementResponse
from app.services.body_measurement import (
    create_body_measurement,
    get_body_measurement,
    list_session_measurements,
)

router = APIRouter(tags=["body-measurements"])


@router.post(
    "/api/v1/body-measurements",
    response_model=BodyMeasurementResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_measurement(
    payload: BodyMeasurementCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> BodyMeasurementResponse:
    """신체 측정 결과를 저장한다."""
    measurement = await create_body_measurement(db, payload, user)
    return BodyMeasurementResponse.model_validate(measurement)


@router.get(
    "/api/v1/body-measurements/{measurement_id}",
    response_model=BodyMeasurementResponse,
)
async def get_measurement(
    measurement_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> BodyMeasurementResponse:
    """신체 측정 결과를 단건 조회한다."""
    measurement = await get_body_measurement(db, measurement_id, user)
    return BodyMeasurementResponse.model_validate(measurement)


@router.get(
    "/api/v1/fitting-sessions/{session_id}/measurements",
    response_model=list[BodyMeasurementResponse],
)
async def get_session_measurements(
    session_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
) -> list[BodyMeasurementResponse]:
    """피팅 세션별 신체 측정 이력을 조회한다."""
    measurements = await list_session_measurements(db, session_id, user)
    return [BodyMeasurementResponse.model_validate(item) for item in measurements]
