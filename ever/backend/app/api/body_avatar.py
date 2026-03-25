"""Body avatar 생성 API 엔드포인트를 제공한다."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.deps import require_body_avatar_access
from app.core.exceptions import NotFoundError
from app.core.image_validation import read_and_validate_image
from app.database import get_db
from app.models.user import User
from app.schemas.body_avatar import BodyAvatarResponse
from app.services import body_avatar as body_avatar_service

router = APIRouter(prefix="/api/v1/body-avatars", tags=["body-avatar"])


@router.post(
    "/generate",
    response_model=BodyAvatarResponse,
)
async def generate_body_avatar(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_body_avatar_access)],
    photo: UploadFile = File(...),
) -> BodyAvatarResponse:
    """전신 사진으로 body avatar를 생성한다.

    - user_id는 받지 않음 — 현재 로그인 사용자 자신만 대상
    - 허용 역할: user, manager, admin (vendor 차단)
    - same-user 동시 요청 시 409 Conflict
    - 사진에서 사람 미감지 시 422
    - SAM3D 서비스 불가 시 503
    """
    if not get_settings().body_avatar_enabled:
        raise NotFoundError("Body avatar 기능이 비활성화되어 있습니다.")

    try:
        photo_data, suffix = await read_and_validate_image(photo)
    finally:
        await photo.close()

    try:
        avatar = await body_avatar_service.generate_body_avatar(
            db,
            current_user.id,
            photo_data,
            photo_suffix=suffix,
        )
        await db.commit()
        return BodyAvatarResponse.from_avatar(avatar)
    except Exception:
        # 실패 시에도 failed 상태를 DB에 영속화한다
        await db.commit()
        raise
