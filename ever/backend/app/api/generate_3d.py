"""내부 generate-3d 요청/상태 추적 API를 제공한다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_vendor_access, verify_brand_access
from app.core.exceptions import NotFoundError
from app.database import get_db
from app.models.user import User
from app.schemas.generate_3d import Generate3DRequest, Generate3DStatusResponse
from app.services import garment as garment_service
from app.services import generate_3d as generate_3d_service

router = APIRouter(prefix="/api/v1/garments", tags=["internal-generate-3d"])


@router.post(
    "/{garment_id}/generate-3d",
    response_model=Generate3DStatusResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def request_generate_3d(
    garment_id: uuid.UUID,
    body: Generate3DRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Generate3DStatusResponse:
    """내부 generate-3d 파이프라인을 요청한다."""
    generate_3d_service.ensure_generate_3d_enabled()

    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    command, response = await generate_3d_service.prepare_generate_3d_request(
        db,
        garment,
        body,
    )
    await db.commit()

    generate_3d_service.start_generate_3d_pipeline(
        command.garment_id,
        image_path=command.image_path,
        front_path=command.front_path,
        back_path=command.back_path,
        category=command.category,
        include_measurements=command.include_measurements,
        target_fit_types=command.target_fit_types,
    )
    return response


@router.get(
    "/{garment_id}/generate-3d/status",
    response_model=Generate3DStatusResponse,
)
async def get_generate_3d_status(
    garment_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_vendor_access)],
) -> Generate3DStatusResponse:
    """내부 generate-3d 상태를 조회한다."""
    garment = await garment_service.get_garment(db, garment_id)
    if garment is None:
        raise NotFoundError("의류를 찾을 수 없습니다.")

    if current_user.is_vendor:
        verify_brand_access(current_user, garment.brand_id)

    return await generate_3d_service.get_generate_3d_status(db, garment_id)
