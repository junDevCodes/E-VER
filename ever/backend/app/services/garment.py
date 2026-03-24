"""의류 메타데이터와 파이프라인 상태를 관리한다."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import GARMENTS_ASSETS_DIR, GLB_DIR, RIGGED_DIR, UPLOAD_DIR
from app.core.paths import resolve_asset_path
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_image import GarmentImage
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.schemas.garment import AssetStatus, INTERNAL_IMAGE_TYPES, SOURCE_IMAGE_TYPES

ALLOWED_IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}
DEFAULT_BRAND_NAME = "Ever 샘플 브랜드"
DEFAULT_BRAND_CONTACT_EMAIL = "sample@example.com"
PIPELINE_PROGRESS: dict[str, int] = {
    AssetStatus.UPLOADED: 10,
    AssetStatus.TRELLIS_PENDING: 20,
    AssetStatus.TRELLIS_COMPLETE: 25,
    AssetStatus.RIGGING_PENDING: 30,
    AssetStatus.RIGGING_IN_PROGRESS: 50,
    AssetStatus.RIGGING_COMPLETE: 80,
    AssetStatus.RIGGING_FAILED: 100,
    AssetStatus.RIGGING_FALLBACK: 100,
    AssetStatus.READY: 100,
}
PIPELINE_MESSAGES: dict[str, str] = {
    AssetStatus.UPLOADED: "이미지 업로드가 완료되었습니다.",
    AssetStatus.TRELLIS_PENDING: "3D 모델 생성을 대기 중입니다.",
    AssetStatus.TRELLIS_COMPLETE: "기본 GLB 모델 준비가 완료되었습니다.",
    AssetStatus.RIGGING_PENDING: "리깅 작업을 대기 중입니다.",
    AssetStatus.RIGGING_IN_PROGRESS: "리깅 작업을 진행 중입니다.",
    AssetStatus.RIGGING_COMPLETE: "리깅 결과 생성이 완료되었습니다.",
    AssetStatus.RIGGING_FAILED: "리깅 파이프라인 실행에 실패했습니다.",
    AssetStatus.RIGGING_FALLBACK: "Blender 없이 원본 GLB를 그대로 서빙합니다.",
    AssetStatus.READY: "프론트엔드에서 사용할 준비가 완료되었습니다.",
}

# PipelineStage 레거시 별칭 → app.schemas.garment.PipelineStage 사용 권장

_UPDATABLE_FIELDS = frozenset(
    {
        "model_url",
        "asset_error_message",
        "thumbnail_url",
        "pipeline_retry_count",
    }
)


def _now() -> datetime:
    """현재 UTC 시각을 반환한다."""
    return datetime.now(timezone.utc)


def _build_image_destination(
    garment_id: str,
    original_filename: str | None,
) -> tuple[Path, str]:
    """업로드 이미지를 저장할 경로와 공개 URL을 반환한다."""
    suffix = Path(original_filename or "").suffix.lower()
    if suffix not in ALLOWED_IMAGE_SUFFIXES:
        suffix = ".png"

    filename = f"{garment_id}{suffix}"
    return UPLOAD_DIR / filename, f"/static/uploads/{filename}"


def _resolve_garment_image_path(image_url: str) -> Path | None:
    """의류 이미지 URL을 실제 파일 경로로 변환한다."""
    resolved = resolve_asset_path(image_url)
    if resolved is not None and resolved.exists():
        return resolved
    return None


async def list_garments(
    db: AsyncSession,
    *,
    brand_id: uuid.UUID | None = None,
    category: str | None = None,
    search: str | None = None,
    page: int = 1,
    size: int = 20,
) -> tuple[list[Garment], int]:
    """카테고리/검색 필터와 페이지네이션을 적용하여 의류 목록과 전체 수를 반환한다."""
    base = select(Garment)

    if brand_id is not None:
        base = base.where(Garment.brand_id == brand_id)

    if category is not None:
        base = base.where(Garment.category == category)

    if search is not None and search.strip():
        keyword = f"%{search.strip()}%"
        base = base.where(Garment.name.ilike(keyword))

    # 전체 수 계산
    count_stmt = select(func.count()).select_from(base.subquery())
    total_result = await db.execute(count_stmt)
    total = total_result.scalar_one()

    # 페이지네이션 적용
    offset = (page - 1) * size
    items_stmt = base.order_by(Garment.created_at.desc()).offset(offset).limit(size)
    items_result = await db.execute(items_stmt)

    return list(items_result.scalars().all()), total


async def list_garments_by_statuses(
    db: AsyncSession,
    *,
    statuses: list[str],
) -> list[Garment]:
    """지정한 asset_status 목록에 해당하는 의류를 반환한다."""
    stmt = (
        select(Garment)
        .where(Garment.asset_status.in_(statuses))
        .order_by(Garment.created_at.asc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def list_garments_for_pipeline_scan(
    db: AsyncSession,
    *,
    pending_statuses: list[str],
) -> list[Garment]:
    """파이프라인 스캔 대상 의류를 반환한다.

    기존에 `/static/garments/...`로 저장된 원본 GLB도 복구 대상에 포함한다.
    """
    stmt = (
        select(Garment)
        .where(
            or_(
                Garment.asset_status.in_(pending_statuses),
                Garment.model_url.like("/static/garments/%"),
                Garment.model_url.like("/assets/garments/%"),
            )
        )
        .order_by(Garment.created_at.asc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_garment(db: AsyncSession, garment_id: uuid.UUID) -> Garment | None:
    """의류 단건 정보를 반환한다."""
    return await db.get(Garment, garment_id)


async def get_garment_detail(db: AsyncSession, garment_id: uuid.UUID) -> Garment | None:
    """의류 상세 정보를 brand, images, variants(+garment_size)와 함께 반환한다."""
    from app.models.garment_variant import GarmentVariant

    stmt = (
        select(Garment)
        .where(Garment.id == garment_id)
        .options(
            selectinload(Garment.brand),
            selectinload(Garment.images),
            selectinload(Garment.sizes),
            selectinload(Garment.variants).selectinload(GarmentVariant.garment_size),
        )
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def ensure_default_brand(db: AsyncSession) -> Brand:
    """샘플 기본 브랜드가 없으면 생성하고 반환한다."""
    stmt = (
        select(Brand)
        .where(
            Brand.name == DEFAULT_BRAND_NAME,
            Brand.contact_email == DEFAULT_BRAND_CONTACT_EMAIL,
        )
        .limit(1)
    )
    result = await db.execute(stmt)
    brand = result.scalar_one_or_none()
    if brand is not None:
        return brand

    brand = Brand(
        name=DEFAULT_BRAND_NAME,
        contact_email=DEFAULT_BRAND_CONTACT_EMAIL,
    )
    db.add(brand)
    await db.flush()
    return brand


async def resolve_brand_id(
    db: AsyncSession,
    brand_id: uuid.UUID | None,
    *,
    allow_default_brand: bool = False,
) -> uuid.UUID:
    """입력 브랜드 ID를 검증하고 필요 시 샘플 기본 브랜드 ID를 반환한다."""
    if brand_id is None:
        if not allow_default_brand:
            raise ValueError("brand_id를 지정해야 합니다.")
        default_brand = await ensure_default_brand(db)
        return default_brand.id

    brand = await db.get(Brand, brand_id)
    if brand is None:
        raise ValueError("브랜드를 찾을 수 없습니다.")
    return brand_id


async def create_garment(
    db: AsyncSession,
    name: str,
    description: str | None,
    brand_id: uuid.UUID | None = None,
    category: str = "top",
    occlusion_hint: str | None = None,
    material: str | None = None,
    price: Decimal | None = None,
    external_url: str | None = None,
    thumbnail_url: str | None = None,
    model_url: str | None = None,
    image_data: bytes | None = None,
    original_filename: str | None = None,
    *,
    brand_id_verified: bool = False,
    allow_default_brand: bool = False,
) -> Garment:
    """새 의류를 생성하고 업로드 이미지를 저장한다.

    brand_id_verified=True이면 brand_id가 이미 검증되었다고 간주하여
    중복 DB 조회를 건너뛴다.
    """
    garment_id = uuid.uuid4()
    if brand_id_verified:
        if brand_id is None:
            raise ValueError("검증된 brand_id가 필요합니다.")
        resolved_brand_id = brand_id
    else:
        resolved_brand_id = await resolve_brand_id(
            db,
            brand_id,
            allow_default_brand=allow_default_brand,
        )
    garment = Garment(
        id=garment_id,
        name=name,
        description=description,
        brand_id=resolved_brand_id,
        category=category,
        occlusion_hint=occlusion_hint,
        material=material,
        price=price,
        external_url=external_url,
        thumbnail_url=thumbnail_url,
        model_url=model_url,
        asset_status=AssetStatus.UPLOADED,
    )

    # 이미지 저장 → garment_images 테이블로 이관 예정
    if image_data is not None:
        image_path, image_url = _build_image_destination(
            garment_id.hex, original_filename
        )
        image_path.write_bytes(image_data)
        garment.thumbnail_url = image_url

    db.add(garment)
    await db.flush()
    return garment


_GARMENT_EDITABLE_FIELDS = frozenset(
    {
        "name",
        "category",
        "occlusion_hint",
        "description",
        "material",
        "price",
        "external_url",
        "thumbnail_url",
        "is_active",
    }
)


async def update_garment(
    db: AsyncSession,
    garment_id: uuid.UUID,
    **kwargs: Any,
) -> Garment | None:
    """의류 메타데이터를 갱신한다.

    전송된 필드만 업데이트하며, brand_id와 asset_status는 변경하지 않는다.
    """
    garment = await db.get(Garment, garment_id)
    if garment is None:
        return None

    updated = False
    for key, value in kwargs.items():
        if key in _GARMENT_EDITABLE_FIELDS:
            setattr(garment, key, value)
            updated = True

    if updated:
        garment.updated_at = _now()
        await db.flush()

    return garment


async def delete_garment(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> bool:
    """의류를 삭제한다.

    cascade로 images, sizes, variants도 함께 삭제된다.
    존재하지 않으면 False를 반환한다.
    """
    garment = await db.get(Garment, garment_id)
    if garment is None:
        return False

    await db.delete(garment)
    await db.flush()
    return True


async def update_garment_stage(
    db: AsyncSession,
    garment_id: uuid.UUID,
    stage: AssetStatus,
    **kwargs: Any,
) -> Garment | None:
    """의류 상태와 부가 정보를 갱신한다."""
    garment = await db.get(Garment, garment_id)
    if garment is None:
        return None

    garment.asset_status = stage
    garment.updated_at = _now()

    for key, value in kwargs.items():
        if key in _UPDATABLE_FIELDS:
            setattr(garment, key, value)

    await db.flush()
    return garment


async def get_primary_image_path(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> Path | None:
    """의류의 대표 이미지 파일 경로를 반환한다.

    대표 이미지가 없으면 첫 번째 이미지를 사용한다.
    이미지가 전혀 없으면 None을 반환한다.
    """
    # 대표 이미지 조회
    stmt = (
        select(GarmentImage)
        .where(
            GarmentImage.garment_id == garment_id,
            GarmentImage.is_primary.is_(True),
        )
        .limit(1)
    )
    result = await db.execute(stmt)
    image = result.scalar_one_or_none()

    if image is None:
        # 대표 이미지가 없으면 첫 번째 이미지를 사용
        stmt = (
            select(GarmentImage)
            .where(GarmentImage.garment_id == garment_id)
            .order_by(GarmentImage.sort_order)
            .limit(1)
        )
        result = await db.execute(stmt)
        image = result.scalar_one_or_none()

    if image is None:
        return None

    return _resolve_garment_image_path(image.image_url)


async def get_generate_3d_reference_images(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> tuple[Path, Path] | None:
    """generate-3d 요청에 필요한 front/back 이미지 경로를 반환한다."""
    images = await list_garment_images(db, garment_id)

    front_path: Path | None = None
    back_path: Path | None = None

    for image in images:
        resolved = _resolve_garment_image_path(image.image_url)
        if resolved is None:
            continue

        if image.image_type == "front" and front_path is None:
            front_path = resolved
        elif image.image_type == "back" and back_path is None:
            back_path = resolved

        if front_path is not None and back_path is not None:
            return front_path, back_path

    return None


def build_pipeline_status(garment: Garment) -> dict[str, Any]:
    """응답용 파이프라인 상태 정보를 생성한다."""
    status = garment.asset_status
    return {
        "garment_id": str(garment.id),
        "asset_status": status,
        "progress": PIPELINE_PROGRESS.get(status, 0),
        "message": PIPELINE_MESSAGES.get(status, "파이프라인 상태를 확인 중입니다."),
    }


# ── 이미지 CRUD ──────────────────────────────────────────────


async def count_garment_images(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> int:
    """의류에 등록된 이미지 수를 반환한다."""
    stmt = select(func.count()).where(GarmentImage.garment_id == garment_id)
    result = await db.execute(stmt)
    return result.scalar_one()


async def list_garment_images(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> list[GarmentImage]:
    """의류 이미지 목록을 대표 이미지 우선, sort_order 순으로 반환한다."""
    stmt = (
        select(GarmentImage)
        .where(GarmentImage.garment_id == garment_id)
        .order_by(GarmentImage.is_primary.desc(), GarmentImage.sort_order)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def create_garment_images(
    db: AsyncSession,
    garment_id: uuid.UUID,
    image_type: str,
    image_entries: list[tuple[str, str]],
) -> list[GarmentImage]:
    """다수의 이미지 레코드를 생성한다.

    image_entries: [(image_url, original_filename), ...] 형태의 리스트이다.
    첫 번째 이미지이고 기존 이미지가 없으면 자동으로 is_primary=True로 설정한다.
    """
    # 기존 source 이미지 수 확인 (sort_order와 is_primary 결정용)
    # internal row(tpose_*)를 제외해야 정렬/대표 이미지 판단이 정확하다
    count_stmt = select(func.count()).where(
        GarmentImage.garment_id == garment_id,
        GarmentImage.image_type.notin_(INTERNAL_IMAGE_TYPES),
    )
    count_result = await db.execute(count_stmt)
    existing_count = count_result.scalar_one()

    images: list[GarmentImage] = []
    for idx, (image_url, _original_filename) in enumerate(image_entries):
        order = existing_count + idx
        image = GarmentImage(
            garment_id=garment_id,
            image_url=image_url,
            image_type=image_type,
            sort_order=order,
            is_primary=(existing_count == 0 and idx == 0),
        )
        db.add(image)
        images.append(image)

    await db.flush()
    return images


async def get_garment_image(
    db: AsyncSession,
    garment_id: uuid.UUID,
    image_id: uuid.UUID,
) -> GarmentImage | None:
    """특정 의류에 속한 이미지 단건을 반환한다."""
    stmt = select(GarmentImage).where(
        GarmentImage.id == image_id,
        GarmentImage.garment_id == garment_id,
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def update_garment_image(
    db: AsyncSession,
    garment_id: uuid.UUID,
    image_id: uuid.UUID,
    *,
    sort_order: int | None = None,
    is_primary: bool | None = None,
) -> GarmentImage | None:
    """이미지 메타데이터를 갱신한다.

    is_primary=True로 설정하면 같은 의류의 다른 대표 이미지를 해제한다.
    """
    image = await get_garment_image(db, garment_id, image_id)
    if image is None:
        return None

    updated = False
    if sort_order is not None:
        image.sort_order = sort_order
        updated = True

    if is_primary is not None:
        # 대표 이미지로 설정 시 기존 대표를 해제한다
        if is_primary:
            reset_stmt = select(GarmentImage).where(
                GarmentImage.garment_id == garment_id,
                GarmentImage.is_primary.is_(True),
                GarmentImage.id != image_id,
            )
            result = await db.execute(reset_stmt)
            for other in result.scalars().all():
                other.is_primary = False

        image.is_primary = is_primary
        updated = True

    if updated:
        image.updated_at = _now()
        await db.flush()

    return image


async def delete_garment_image(
    db: AsyncSession,
    garment_id: uuid.UUID,
    image_id: uuid.UUID,
) -> bool:
    """의류 이미지를 삭제한다. 존재하지 않으면 False를 반환한다."""
    image = await get_garment_image(db, garment_id, image_id)
    if image is None:
        return False

    await db.delete(image)
    await db.flush()
    return True


# ── 공개/내부 이미지 분리 헬퍼 ──────────────────────────────────


async def count_public_garment_images(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> int:
    """공개(source) 이미지 수를 반환한다. internal 타입은 제외한다."""
    stmt = select(func.count()).where(
        GarmentImage.garment_id == garment_id,
        GarmentImage.image_type.notin_(INTERNAL_IMAGE_TYPES),
    )
    result = await db.execute(stmt)
    return result.scalar_one()


async def list_public_garment_images(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> list[GarmentImage]:
    """공개(source) 이미지 목록을 대표 이미지 우선, sort_order 순으로 반환한다."""
    stmt = (
        select(GarmentImage)
        .where(
            GarmentImage.garment_id == garment_id,
            GarmentImage.image_type.notin_(INTERNAL_IMAGE_TYPES),
        )
        .order_by(GarmentImage.is_primary.desc(), GarmentImage.sort_order)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_public_garment_image(
    db: AsyncSession,
    garment_id: uuid.UUID,
    image_id: uuid.UUID,
) -> GarmentImage | None:
    """source 타입인 이미지 단건을 반환한다. internal이면 None."""
    stmt = select(GarmentImage).where(
        GarmentImage.id == image_id,
        GarmentImage.garment_id == garment_id,
        GarmentImage.image_type.notin_(INTERNAL_IMAGE_TYPES),
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_front_image_path(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> Path | None:
    """의류의 front 타입 이미지 파일 경로를 반환한다."""
    stmt = (
        select(GarmentImage)
        .where(
            GarmentImage.garment_id == garment_id,
            GarmentImage.image_type == "front",
        )
        .order_by(GarmentImage.is_primary.desc(), GarmentImage.sort_order)
        .limit(1)
    )
    result = await db.execute(stmt)
    image = result.scalar_one_or_none()
    if image is None:
        return None
    return _resolve_garment_image_path(image.image_url)


async def upsert_internal_tpose_images(
    db: AsyncSession,
    garment_id: uuid.UUID,
    front_path: Path,
    back_path: Path | None = None,
) -> None:
    """내부 tpose_front/tpose_back 이미지를 upsert한다.

    front는 항상 overwrite. back이 None이면 기존 tpose_back row+file을 삭제한다.
    """
    import shutil

    # ── front 처리 ──
    dest_front = UPLOAD_DIR / f"{garment_id}_tpose_front.png"
    dest_front.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(front_path, dest_front)
    front_url = f"/static/uploads/{garment_id}_tpose_front.png"

    stmt = select(GarmentImage).where(
        GarmentImage.garment_id == garment_id,
        GarmentImage.image_type == "tpose_front",
    )
    result = await db.execute(stmt)
    existing_front = result.scalar_one_or_none()

    if existing_front is not None:
        existing_front.image_url = front_url
        existing_front.updated_at = _now()
    else:
        db.add(GarmentImage(
            garment_id=garment_id,
            image_url=front_url,
            image_type="tpose_front",
            sort_order=9000,
            is_primary=False,
        ))

    # ── back 처리 ──
    stmt = select(GarmentImage).where(
        GarmentImage.garment_id == garment_id,
        GarmentImage.image_type == "tpose_back",
    )
    result = await db.execute(stmt)
    existing_back = result.scalar_one_or_none()

    if back_path is not None:
        dest_back = UPLOAD_DIR / f"{garment_id}_tpose_back.png"
        shutil.copy2(back_path, dest_back)
        back_url = f"/static/uploads/{garment_id}_tpose_back.png"

        if existing_back is not None:
            existing_back.image_url = back_url
            existing_back.updated_at = _now()
        else:
            db.add(GarmentImage(
                garment_id=garment_id,
                image_url=back_url,
                image_type="tpose_back",
                sort_order=9001,
                is_primary=False,
            ))
    else:
        # back_path=None → 기존 tpose_back stale cleanup
        if existing_back is not None:
            # file 삭제
            old_path = _resolve_garment_image_path(existing_back.image_url)
            if old_path is not None and old_path.exists():
                old_path.unlink(missing_ok=True)
            await db.delete(existing_back)

    await db.flush()


# ── Variant CRUD ──────────────────────────────────────────────

_MEASUREMENT_FIELDS = frozenset(
    {
        "shoulder_width_cm",
        "chest_cm",
        "total_length_cm",
        "waist_cm",
        "hip_cm",
        "sleeve_length_cm",
        "inseam_cm",
        "rise_cm",
        "thigh_cm",
        "hem_cm",
    }
)


async def list_garment_variants(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> list[GarmentVariant]:
    """특정 의류의 변형 목록을 garment_size와 함께 반환한다."""
    stmt = (
        select(GarmentVariant)
        .where(GarmentVariant.garment_id == garment_id)
        .options(selectinload(GarmentVariant.garment_size))
        .order_by(GarmentVariant.created_at)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def _upsert_garment_size(
    db: AsyncSession,
    garment_id: uuid.UUID,
    size: str,
    fit_type: str,
    measurements: dict[str, float | None],
) -> GarmentSize:
    """garment_sizes를 (garment_id, size, fit_type) 기준으로 upsert한다.

    존재하면 실측 치수를 갱신하고, 없으면 새로 생성한다.
    """
    stmt = select(GarmentSize).where(
        GarmentSize.garment_id == garment_id,
        GarmentSize.size == size,
        GarmentSize.fit_type == fit_type,
    )
    result = await db.execute(stmt)
    garment_size = result.scalar_one_or_none()

    if garment_size is not None:
        # 기존 레코드 — 전달된 치수만 갱신
        updated = False
        for field, value in measurements.items():
            if value is not None and field in _MEASUREMENT_FIELDS:
                from decimal import Decimal

                setattr(garment_size, field, Decimal(str(value)))
                updated = True
        if updated:
            garment_size.updated_at = _now()
            await db.flush()
        return garment_size

    # 새 레코드 생성
    from decimal import Decimal

    size_kwargs: dict[str, Any] = {
        "garment_id": garment_id,
        "size": size,
        "fit_type": fit_type,
    }
    for field, value in measurements.items():
        if field in _MEASUREMENT_FIELDS and value is not None:
            size_kwargs[field] = Decimal(str(value))

    garment_size = GarmentSize(**size_kwargs)
    db.add(garment_size)
    await db.flush()
    return garment_size


async def create_garment_variant(
    db: AsyncSession,
    garment_id: uuid.UUID,
    *,
    color: str,
    pattern: str = "solid",
    is_default: bool = False,
    model_url: str | None = None,
    size: str,
    fit_type: str = "regular",
    measurements: dict[str, float | None] | None = None,
) -> GarmentVariant:
    """변형을 생성한다. garment_sizes를 자동 upsert한다.

    Raises:
        IntegrityError: (garment_size_id, color, pattern) 중복 시
    """
    # garment_sizes upsert
    garment_size = await _upsert_garment_size(
        db,
        garment_id,
        size,
        fit_type,
        measurements or {},
    )

    variant = GarmentVariant(
        garment_id=garment_id,
        garment_size_id=garment_size.id,
        color=color,
        pattern=pattern,
        is_default=is_default,
        model_url=model_url,
    )
    db.add(variant)
    await db.flush()

    # 응답 빌드를 위해 garment_size 관계를 즉시 채운다
    variant.garment_size = garment_size
    return variant


async def get_garment_variant(
    db: AsyncSession,
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
) -> GarmentVariant | None:
    """특정 의류에 속한 변형 단건을 garment_size와 함께 반환한다."""
    stmt = (
        select(GarmentVariant)
        .where(
            GarmentVariant.id == variant_id,
            GarmentVariant.garment_id == garment_id,
        )
        .options(selectinload(GarmentVariant.garment_size))
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


_VARIANT_EDITABLE_FIELDS = frozenset({"color", "pattern", "is_default", "model_url"})


async def update_garment_variant(
    db: AsyncSession,
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
    *,
    size: str | None = None,
    fit_type: str | None = None,
    measurements: dict[str, float | None] | None = None,
    **kwargs: Any,
) -> GarmentVariant | None:
    """변형 메타데이터를 갱신한다.

    size/fit_type 변경 시 garment_sizes를 upsert한다.
    전송된 필드만 업데이트하며, garment_id는 변경하지 않는다.

    Raises:
        IntegrityError: (garment_size_id, color, pattern) 중복 시
    """
    variant = await get_garment_variant(db, garment_id, variant_id)
    if variant is None:
        return None

    updated = False

    # variant 직접 필드 갱신
    for key, value in kwargs.items():
        if key in _VARIANT_EDITABLE_FIELDS and value is not None:
            setattr(variant, key, value)
            updated = True

    # size/fit_type 변경 시 garment_size upsert
    if (
        size is not None
        or fit_type is not None
        or (measurements and any(v is not None for v in measurements.values()))
    ):
        current_size = variant.garment_size
        resolved_size = size if size is not None else current_size.size
        resolved_fit_type = fit_type if fit_type is not None else current_size.fit_type

        garment_size = await _upsert_garment_size(
            db,
            garment_id,
            resolved_size,
            resolved_fit_type,
            measurements or {},
        )
        variant.garment_size_id = garment_size.id
        variant.garment_size = garment_size
        updated = True

    if updated:
        variant.updated_at = _now()
        await db.flush()

    return variant


async def delete_garment_variant(
    db: AsyncSession,
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
) -> bool:
    """변형을 삭제한다. 존재하지 않으면 False를 반환한다."""
    variant = await get_garment_variant(db, garment_id, variant_id)
    if variant is None:
        return False

    await db.delete(variant)
    await db.flush()
    return True


# ── 독립 Sizes CRUD ──────────────────────────────────────────────


async def list_garment_sizes(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> list[GarmentSize]:
    """특정 의류의 사이즈 목록을 반환한다."""
    stmt = (
        select(GarmentSize)
        .where(GarmentSize.garment_id == garment_id)
        .order_by(GarmentSize.size)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_garment_size(
    db: AsyncSession,
    garment_id: uuid.UUID,
    size_id: uuid.UUID,
) -> GarmentSize | None:
    """특정 의류에 속한 사이즈 단건을 반환한다."""
    stmt = select(GarmentSize).where(
        GarmentSize.id == size_id,
        GarmentSize.garment_id == garment_id,
    )
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def create_garment_size(
    db: AsyncSession,
    garment_id: uuid.UUID,
    size: str,
    fit_type: str = "regular",
    measurements: dict[str, float | None] | None = None,
) -> GarmentSize:
    """사이즈를 생성한다. (garment_id, size, fit_type) 기준 upsert."""
    return await _upsert_garment_size(
        db, garment_id, size, fit_type, measurements or {},
    )


async def bulk_upsert_garment_sizes(
    db: AsyncSession,
    garment_id: uuid.UUID,
    size_entries: list[dict],
) -> list[GarmentSize]:
    """여러 사이즈를 일괄 upsert한다."""
    results: list[GarmentSize] = []
    for entry in size_entries:
        size_label = entry.pop("size")
        fit_type = entry.pop("fit_type", "regular")
        gs = await _upsert_garment_size(
            db, garment_id, size_label, fit_type, entry,
        )
        results.append(gs)
    return results


async def update_garment_size(
    db: AsyncSession,
    garment_id: uuid.UUID,
    size_id: uuid.UUID,
    *,
    size: str | None = None,
    fit_type: str | None = None,
    measurements: dict[str, float | None] | None = None,
) -> GarmentSize | None:
    """사이즈 메타데이터와 실측 치수를 갱신한다."""
    from decimal import Decimal

    garment_size = await get_garment_size(db, garment_id, size_id)
    if garment_size is None:
        return None

    updated = False
    if size is not None:
        garment_size.size = size
        updated = True
    if fit_type is not None:
        garment_size.fit_type = fit_type
        updated = True

    if measurements:
        for field, value in measurements.items():
            if value is not None and field in _MEASUREMENT_FIELDS:
                setattr(garment_size, field, Decimal(str(value)))
                updated = True

    if updated:
        garment_size.updated_at = _now()
        await db.flush()

    return garment_size


async def delete_garment_size(
    db: AsyncSession,
    garment_id: uuid.UUID,
    size_id: uuid.UUID,
) -> bool:
    """사이즈를 삭제한다. 존재하지 않으면 False를 반환한다."""
    garment_size = await get_garment_size(db, garment_id, size_id)
    if garment_size is None:
        return False

    await db.delete(garment_size)
    await db.flush()
    return True


# ── 에셋 업로드 ──────────────────────────────────────────────

# GLB 매직 바이트: "glTF" (리틀 엔디언)
_GLB_MAGIC = b"glTF"


def build_garment_asset_path(
    garment_id: uuid.UUID,
    asset_id: uuid.UUID,
) -> tuple[Path, str]:
    """에셋 파일 저장 경로와 공개 URL을 반환한다.

    저장 경로: assets/garments/{garment_id}/{asset_id}.glb
    공개 URL:  /static/garments/{garment_id}/{asset_id}.glb
    """
    garment_dir = GARMENTS_ASSETS_DIR / str(garment_id)
    garment_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{asset_id}.glb"
    return garment_dir / filename, f"/static/garments/{garment_id}/{filename}"


def build_pipeline_input_asset_path(garment_id: uuid.UUID) -> tuple[Path, str]:
    """파이프라인 원본 GLB 저장 경로와 공개 URL을 반환한다."""
    return GLB_DIR / f"{garment_id}.glb", f"/static/glb/{garment_id}.glb"


def validate_glb_magic(data: bytes) -> None:
    """GLB 파일의 매직 바이트를 검증한다.

    Raises:
        ValueError: 매직 바이트가 'glTF'가 아닐 때
    """
    if len(data) < 4 or data[:4] != _GLB_MAGIC:
        raise ValueError("유효한 GLB 파일이 아닙니다. 매직 바이트가 일치하지 않습니다.")


def _is_managed_garment_asset_url(model_url: str | None) -> bool:
    """애플리케이션이 직접 관리하는 garment 에셋 URL인지 확인한다."""
    if model_url is None:
        return False
    return model_url.startswith(
        (
            "/static/garments/",
            "/assets/garments/",
            "/static/glb/",
            "/static/rigged/",
        )
    )


async def _has_other_asset_references(
    db: AsyncSession,
    asset_url: str,
    *,
    garment_id: uuid.UUID | None = None,
    variant_id: uuid.UUID | None = None,
) -> bool:
    """현재 대상 외 다른 garment/variant가 같은 에셋 URL을 참조하는지 확인한다."""
    garment_stmt = (
        select(func.count()).select_from(Garment).where(Garment.model_url == asset_url)
    )
    if garment_id is not None:
        garment_stmt = garment_stmt.where(Garment.id != garment_id)

    variant_stmt = (
        select(func.count())
        .select_from(GarmentVariant)
        .where(GarmentVariant.model_url == asset_url)
    )
    if variant_id is not None:
        variant_stmt = variant_stmt.where(GarmentVariant.id != variant_id)

    garment_count = (await db.execute(garment_stmt)).scalar_one()
    if garment_count > 0:
        return True

    variant_count = (await db.execute(variant_stmt)).scalar_one()
    return variant_count > 0


async def _try_remove_old_asset(
    db: AsyncSession,
    model_url: str | None,
    *,
    garment_id: uuid.UUID | None = None,
    variant_id: uuid.UUID | None = None,
) -> None:
    """참조가 끊긴 garment 에셋 파일만 디스크에서 삭제한다."""
    if not _is_managed_garment_asset_url(model_url):
        return

    assert model_url is not None
    if await _has_other_asset_references(
        db,
        model_url,
        garment_id=garment_id,
        variant_id=variant_id,
    ):
        return

    old_path = resolve_asset_path(model_url)
    if old_path is not None and old_path.exists():
        old_path.unlink(missing_ok=True)


async def upload_garment_asset(
    db: AsyncSession,
    garment_id: uuid.UUID,
    file_data: bytes,
    *,
    variant_id: uuid.UUID | None = None,
) -> tuple[uuid.UUID, str]:
    """GLB 에셋을 저장하고 garment 또는 variant의 model_url을 갱신한다.

    variant_id가 지정되면 variant.model_url을 갱신하고,
    지정하지 않으면 garment.model_url + asset_status를 갱신한다.
    이전 에셋은 다른 참조가 없을 때만 디스크에서 삭제한다.

    Returns:
        (asset_id, asset_url) 튜플
    """
    validate_glb_magic(file_data)

    asset_id = uuid.uuid4()
    file_path, asset_url = build_garment_asset_path(garment_id, asset_id)
    file_path.write_bytes(file_data)

    if variant_id is not None:
        variant = await get_garment_variant(db, garment_id, variant_id)
        if variant is None:
            # 저장된 파일 정리
            file_path.unlink(missing_ok=True)
            raise ValueError("변형을 찾을 수 없습니다.")
        previous_model_url = variant.model_url
        variant.model_url = asset_url
        variant.updated_at = _now()
        await _try_remove_old_asset(
            db,
            previous_model_url,
            garment_id=garment_id,
            variant_id=variant.id,
        )
    else:
        garment = await get_garment(db, garment_id)
        if garment is None:
            file_path.unlink(missing_ok=True)
            raise ValueError("의류를 찾을 수 없습니다.")
        previous_model_url = garment.model_url
        garment.model_url = asset_url
        garment.asset_status = AssetStatus.READY
        garment.updated_at = _now()
        await _try_remove_old_asset(
            db,
            previous_model_url,
            garment_id=garment.id,
        )

    await db.flush()
    return asset_id, asset_url


async def replace_garment_source_asset(
    db: AsyncSession,
    garment_id: uuid.UUID,
    file_data: bytes,
) -> tuple[str, Path]:
    """의류 원본 GLB를 파이프라인 입력 경로로 저장하고 상태를 대기로 전환한다."""
    validate_glb_magic(file_data)

    garment = await get_garment(db, garment_id)
    if garment is None:
        raise ValueError("의류를 찾을 수 없습니다.")

    source_path, asset_url = build_pipeline_input_asset_path(garment_id)
    source_path.parent.mkdir(parents=True, exist_ok=True)
    source_path.write_bytes(file_data)

    previous_model_url = garment.model_url
    garment.model_url = asset_url
    garment.asset_status = AssetStatus.RIGGING_PENDING
    garment.asset_error_message = None
    garment.updated_at = _now()

    rigged_output_path = RIGGED_DIR / f"{garment_id}.glb"
    if rigged_output_path.exists():
        rigged_output_path.unlink(missing_ok=True)

    if previous_model_url != asset_url:
        await _try_remove_old_asset(db, previous_model_url, garment_id=garment.id)
    await db.flush()
    return asset_url, source_path


async def detach_garment_asset(
    db: AsyncSession,
    garment_id: uuid.UUID,
) -> bool:
    """의류에서 에셋 연결을 해제한다.

    model_url을 null로 설정하고 asset_status를 uploaded로 되돌린다.
    이전 에셋은 다른 참조가 없을 때만 디스크에서 삭제한다.

    Returns:
        성공 여부. 의류가 없으면 False.
    """
    garment = await get_garment(db, garment_id)
    if garment is None:
        return False

    previous_model_url = garment.model_url
    garment.model_url = None
    garment.asset_status = AssetStatus.UPLOADED
    garment.asset_error_message = None
    garment.updated_at = _now()
    await _try_remove_old_asset(db, previous_model_url, garment_id=garment.id)
    await db.flush()
    return True


async def detach_variant_asset(
    db: AsyncSession,
    garment_id: uuid.UUID,
    variant_id: uuid.UUID,
) -> bool:
    """변형에서 에셋 연결을 해제한다.

    variant.model_url을 null로 설정한다.
    이전 에셋은 다른 참조가 없을 때만 디스크에서 삭제한다.

    Returns:
        성공 여부. 변형이 없으면 False.
    """
    variant = await get_garment_variant(db, garment_id, variant_id)
    if variant is None:
        return False

    previous_model_url = variant.model_url
    variant.model_url = None
    variant.updated_at = _now()
    await _try_remove_old_asset(
        db,
        previous_model_url,
        garment_id=garment_id,
        variant_id=variant.id,
    )
    await db.flush()
    return True


async def seed_sample_garment(
    db: AsyncSession,
    brand_id: uuid.UUID | None = None,
) -> Garment | None:
    """샘플 의류 메타데이터를 시드한다. 이미 존재하면 기존 레코드를 반환한다."""
    sample_glb = GLB_DIR / "sample_garment.glb"
    rigged_glb = RIGGED_DIR / "sample_garment_rigged.glb"

    if not sample_glb.exists():
        return None

    # 이미 샘플 의류가 있는지 확인
    stmt = select(Garment).where(Garment.name == "Sample T-Shirt").limit(1)
    result = await db.execute(stmt)
    existing = result.scalar_one_or_none()
    if existing is not None:
        return existing

    model_url = (
        "/static/rigged/sample_garment_rigged.glb"
        if rigged_glb.exists()
        else "/static/glb/sample_garment.glb"
    )
    asset_status = (
        AssetStatus.READY if rigged_glb.exists() else AssetStatus.TRELLIS_COMPLETE
    )
    resolved_brand_id = await resolve_brand_id(
        db,
        brand_id,
        allow_default_brand=True,
    )

    garment = Garment(
        name="Sample T-Shirt",
        description="샘플 GLB로 준비된 기본 의류입니다.",
        brand_id=resolved_brand_id,
        category="top",
        occlusion_hint="upper_body",
        asset_status=asset_status,
        model_url=model_url,
    )
    db.add(garment)
    await db.flush()
    return garment
