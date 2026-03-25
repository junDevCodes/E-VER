"""Body avatar 생성 서비스를 제공한다.

SAM3D 호출, 결과 저장, same-user 동시 재생성 방지를 관리한다.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AVATAR_ASSETS_DIR, AVATAR_SOURCE_DIR
from app.core.exceptions import ConflictError, NotFoundError, ServiceUnavailableError
from app.models.generated_avatar import GeneratedAvatar

logger = logging.getLogger(__name__)

# same-user 동시 재생성 방지 — process-local lock
_avatar_locks: dict[uuid.UUID, asyncio.Lock] = {}
_locks_guard = asyncio.Lock()


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def _get_user_lock(user_id: uuid.UUID) -> asyncio.Lock:
    """사용자별 비동기 락을 스레드 안전하게 반환한다."""
    async with _locks_guard:
        if user_id not in _avatar_locks:
            _avatar_locks[user_id] = asyncio.Lock()
        return _avatar_locks[user_id]


def _save_source_photo(user_id: uuid.UUID, photo_data: bytes, suffix: str) -> Path:
    """source photo를 private 디렉토리에 저장한다."""
    user_dir = AVATAR_SOURCE_DIR / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    filename = f"source_{int(time.time())}{suffix}"
    dest = user_dir / filename
    dest.write_bytes(photo_data)
    return dest


def _save_avatar_glb(user_id: uuid.UUID, glb_path: Path) -> tuple[Path, str]:
    """avatar GLB를 public assets 디렉토리에 저장한다."""
    user_dir = AVATAR_ASSETS_DIR / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    dest = user_dir / "rigged_avatar.glb"
    shutil.copy2(glb_path, dest)
    public_url = f"/assets/avatars/{user_id}/rigged_avatar.glb"
    return dest, public_url


async def get_user_avatar(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> GeneratedAvatar | None:
    """사용자의 생성된 아바타를 반환한다."""
    stmt = select(GeneratedAvatar).where(GeneratedAvatar.user_id == user_id)
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def generate_body_avatar(
    db: AsyncSession,
    user_id: uuid.UUID,
    photo_data: bytes,
    photo_suffix: str = ".png",
) -> GeneratedAvatar:
    """전신 사진으로 body avatar를 생성한다.

    same-user 동시 요청은 409 ConflictError.
    결과는 upsert — 기존 avatar가 있으면 update.
    """
    from app.services.sam3d import ensure_sam3d_available, generate_avatar

    # feature check
    from app.core.config import get_settings

    if not get_settings().body_avatar_enabled:
        raise NotFoundError("Body avatar 기능이 비활성화되어 있습니다.")

    # sam3d availability
    ensure_sam3d_available()

    # same-user concurrent lock
    # asyncio는 단일 스레드이므로 locked() → async with 사이에 interleave 없음
    lock = await _get_user_lock(user_id)
    if lock.locked():
        raise ConflictError(
            "이미 아바타 생성이 진행 중입니다. 완료 후 다시 시도해 주세요."
        )

    async with lock:
        # source photo를 먼저 저장 (source_photo_url NOT NULL 충족)
        source_path = await asyncio.to_thread(
            _save_source_photo, user_id, photo_data, photo_suffix
        )
        source_photo_url = str(source_path)

        # upsert — existing row를 찾거나 새로 생성
        avatar = await get_user_avatar(db, user_id)
        if avatar is None:
            avatar = GeneratedAvatar(
                user_id=user_id,
                source_photo_url=source_photo_url,
                status="processing",
            )
            db.add(avatar)
        else:
            avatar.source_photo_url = source_photo_url
            avatar.status = "processing"
            avatar.error_message = None
            # 재생성 시 이전 결과 전부 초기화
            avatar.avatar_url = None
            avatar.shape_params = None
            avatar.vertices = None
            avatar.joints = None
            avatar.skinning_verified = None
            avatar.file_size_kb = None
            avatar.elapsed_seconds = None
            avatar.method = None

        avatar.updated_at = _now()
        await db.flush()

        try:
            # SAM3D 호출
            glb_path, metadata = await generate_avatar(source_path)

            # avatar GLB 저장
            _, public_url = await asyncio.to_thread(
                _save_avatar_glb, user_id, glb_path
            )

            # DB 업데이트 — 개별 컬럼 할당
            avatar.avatar_url = public_url
            avatar.status = "ready"
            avatar.method = (metadata.get("method") or "personalized") if metadata else "personalized"
            avatar.shape_params = metadata.get("shape_params") if metadata else None
            avatar.vertices = metadata.get("vertices") if metadata else None
            avatar.joints = metadata.get("joints") if metadata else None
            avatar.skinning_verified = metadata.get("skinning_verified") if metadata else None
            avatar.file_size_kb = metadata.get("file_size_kb") if metadata else None
            avatar.elapsed_seconds = metadata.get("elapsed_seconds") if metadata else None
            avatar.error_message = None
            avatar.updated_at = _now()
            await db.flush()

            return avatar

        except (ServiceUnavailableError, ConflictError):
            raise
        except Exception as exc:
            avatar.status = "failed"
            avatar.error_message = str(exc)
            avatar.updated_at = _now()
            await db.flush()
            raise
