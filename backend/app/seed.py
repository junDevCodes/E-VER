"""샘플 시드 데이터를 로드한다.

시드 순서: brands → users(admin) → garments → garment_sizes → garment_variants
         → body_presets → tags
모든 시드는 멱등(idempotent)하게 동작한다.
"""

from __future__ import annotations

import asyncio
import logging
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session_factory
from app.core.security import hash_password
from app.models.body_preset import BodyPreset
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.models.tag import Tag
from app.models.user import User
from app.services.body_preset import resolve_preset_model_url

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# 1. 브랜드 시드 데이터
# ---------------------------------------------------------------------------
BRANDS_DATA = [
    {
        "name": "AutoFit 샘플 브랜드",
        "logo_url": "/static/uploads/sample_brand_logo.png",
        "website_url": "https://example.com",
        "contact_email": "sample@example.com",
    },
]


# ---------------------------------------------------------------------------
# 2. 관리자 시드 데이터
# ---------------------------------------------------------------------------
ADMIN_DATA = {
    "email": "admin@autofit.com",
    "password": "admin1234",
    "name": "관리자",
    "role": "admin",
}


# ---------------------------------------------------------------------------
# 3. 의류 시드 데이터 (브랜드 이름으로 참조)
# ---------------------------------------------------------------------------
GARMENTS_DATA = [
    {
        "brand_name": "AutoFit 샘플 브랜드",
        "name": "베이직 크루넥 티셔츠",
        "category": "top",
        "description": "면 100% 베이직 크루넥 반팔 티셔츠입니다.",
        "material": "면 100%",
        "price": Decimal("29900"),
        "asset_status": "ready",
        "model_url": "/static/rigged/sample_garment_rigged.glb",
    },
    {
        "brand_name": "AutoFit 샘플 브랜드",
        "name": "오버핏 후드 집업",
        "category": "outer",
        "description": "오버핏 후드 집업 자켓입니다.",
        "material": "폴리에스터 80%, 면 20%",
        "price": Decimal("59900"),
        "asset_status": "ready",
        "model_url": "/static/glb/628b6c44.glb",
    },
    {
        "brand_name": "AutoFit 샘플 브랜드",
        "name": "슬림핏 데님 팬츠",
        "category": "bottom",
        "description": "스트레치 데님 슬림핏 팬츠입니다.",
        "material": "면 98%, 스판덱스 2%",
        "price": Decimal("49900"),
        "asset_status": "ready",
        "model_url": "/static/glb/8a29bfd5.glb",
    },
]

# 상의 사이즈 치수 (top, outer 공통)
TOP_SIZES = [
    {
        "size": "S",
        "fit_type": "regular",
        "shoulder_width_cm": Decimal("42.0"),
        "chest_cm": Decimal("92.0"),
        "total_length_cm": Decimal("66.0"),
        "sleeve_length_cm": Decimal("22.0"),
        "waist_cm": Decimal("82.0"),
    },
    {
        "size": "M",
        "fit_type": "regular",
        "shoulder_width_cm": Decimal("44.0"),
        "chest_cm": Decimal("98.0"),
        "total_length_cm": Decimal("69.0"),
        "sleeve_length_cm": Decimal("23.0"),
        "waist_cm": Decimal("88.0"),
    },
    {
        "size": "L",
        "fit_type": "regular",
        "shoulder_width_cm": Decimal("46.0"),
        "chest_cm": Decimal("104.0"),
        "total_length_cm": Decimal("72.0"),
        "sleeve_length_cm": Decimal("24.0"),
        "waist_cm": Decimal("94.0"),
    },
    {
        "size": "XL",
        "fit_type": "regular",
        "shoulder_width_cm": Decimal("48.0"),
        "chest_cm": Decimal("110.0"),
        "total_length_cm": Decimal("75.0"),
        "sleeve_length_cm": Decimal("25.0"),
        "waist_cm": Decimal("100.0"),
    },
]

# 하의 사이즈 치수
BOTTOM_SIZES = [
    {
        "size": "S",
        "fit_type": "regular",
        "waist_cm": Decimal("72.0"),
        "hip_cm": Decimal("92.0"),
        "total_length_cm": Decimal("98.0"),
        "inseam_cm": Decimal("76.0"),
        "rise_cm": Decimal("25.0"),
    },
    {
        "size": "M",
        "fit_type": "regular",
        "waist_cm": Decimal("78.0"),
        "hip_cm": Decimal("98.0"),
        "total_length_cm": Decimal("100.0"),
        "inseam_cm": Decimal("77.0"),
        "rise_cm": Decimal("26.0"),
    },
    {
        "size": "L",
        "fit_type": "regular",
        "waist_cm": Decimal("84.0"),
        "hip_cm": Decimal("104.0"),
        "total_length_cm": Decimal("102.0"),
        "inseam_cm": Decimal("78.0"),
        "rise_cm": Decimal("27.0"),
    },
]

# 색상 변형 매핑 (카테고리별)
VARIANT_COLORS = {
    "top": ["블랙", "화이트"],
    "outer": ["블랙", "네이비"],
    "bottom": ["인디고"],
    "dress": ["블랙"],
    "accessory": ["블랙"],
}


# ---------------------------------------------------------------------------
# 4. 바디 프리셋 시드 데이터 (representative anchor 12종)
# ---------------------------------------------------------------------------
BODY_PRESETS_DATA = [
    # 남성 6종
    {
        "preset_id": "male-xs-balanced-tapered",
        "base_gender": "male",
        "size_band": "XS",
        "upper_body_silhouette": "balanced",
        "torso_or_pelvis_profile": "tapered",
        "model_url": "/assets/body-presets/male-xs-balanced-tapered.glb",
        "height_cm": Decimal("165.0"),
        "chest_cm": Decimal("84.0"),
        "waist_cm": Decimal("68.0"),
        "hip_cm": Decimal("86.0"),
        "shoulder_width_cm": Decimal("40.0"),
        "arm_length_cm": Decimal("54.0"),
        "inseam_cm": Decimal("72.0"),
        "torso_length_cm": Decimal("44.0"),
        "neck_to_hip_cm": Decimal("58.0"),
    },
    {
        "preset_id": "male-s-balanced-tapered",
        "base_gender": "male",
        "size_band": "S",
        "upper_body_silhouette": "balanced",
        "torso_or_pelvis_profile": "tapered",
        "model_url": "/assets/body-presets/male-s-balanced-tapered.glb",
        "height_cm": Decimal("170.0"),
        "chest_cm": Decimal("90.0"),
        "waist_cm": Decimal("74.0"),
        "hip_cm": Decimal("90.0"),
        "shoulder_width_cm": Decimal("42.0"),
        "arm_length_cm": Decimal("56.0"),
        "inseam_cm": Decimal("75.0"),
        "torso_length_cm": Decimal("45.0"),
        "neck_to_hip_cm": Decimal("60.0"),
    },
    {
        "preset_id": "male-m-balanced-balanced",
        "base_gender": "male",
        "size_band": "M",
        "upper_body_silhouette": "balanced",
        "torso_or_pelvis_profile": "balanced",
        "model_url": "/assets/body-presets/male-m-balanced-balanced.glb",
        "height_cm": Decimal("175.0"),
        "chest_cm": Decimal("96.0"),
        "waist_cm": Decimal("80.0"),
        "hip_cm": Decimal("96.0"),
        "shoulder_width_cm": Decimal("44.0"),
        "arm_length_cm": Decimal("58.0"),
        "inseam_cm": Decimal("78.0"),
        "torso_length_cm": Decimal("46.0"),
        "neck_to_hip_cm": Decimal("62.0"),
    },
    {
        "preset_id": "male-l-broad-balanced",
        "base_gender": "male",
        "size_band": "L",
        "upper_body_silhouette": "broad",
        "torso_or_pelvis_profile": "balanced",
        "model_url": "/assets/body-presets/male-l-broad-balanced.glb",
        "height_cm": Decimal("178.0"),
        "chest_cm": Decimal("102.0"),
        "waist_cm": Decimal("86.0"),
        "hip_cm": Decimal("100.0"),
        "shoulder_width_cm": Decimal("46.0"),
        "arm_length_cm": Decimal("60.0"),
        "inseam_cm": Decimal("80.0"),
        "torso_length_cm": Decimal("47.0"),
        "neck_to_hip_cm": Decimal("64.0"),
    },
    {
        "preset_id": "male-xl-broad-full",
        "base_gender": "male",
        "size_band": "XL",
        "upper_body_silhouette": "broad",
        "torso_or_pelvis_profile": "full",
        "model_url": "/assets/body-presets/male-xl-broad-full.glb",
        "height_cm": Decimal("180.0"),
        "chest_cm": Decimal("108.0"),
        "waist_cm": Decimal("92.0"),
        "hip_cm": Decimal("104.0"),
        "shoulder_width_cm": Decimal("48.0"),
        "arm_length_cm": Decimal("62.0"),
        "inseam_cm": Decimal("82.0"),
        "torso_length_cm": Decimal("48.0"),
        "neck_to_hip_cm": Decimal("66.0"),
    },
    {
        "preset_id": "male-xxl-broad-full",
        "base_gender": "male",
        "size_band": "XXL",
        "upper_body_silhouette": "broad",
        "torso_or_pelvis_profile": "full",
        "model_url": "/assets/body-presets/male-xxl-broad-full.glb",
        "height_cm": Decimal("183.0"),
        "chest_cm": Decimal("114.0"),
        "waist_cm": Decimal("98.0"),
        "hip_cm": Decimal("108.0"),
        "shoulder_width_cm": Decimal("50.0"),
        "arm_length_cm": Decimal("64.0"),
        "inseam_cm": Decimal("83.0"),
        "torso_length_cm": Decimal("49.0"),
        "neck_to_hip_cm": Decimal("68.0"),
    },
    # 여성 6종
    {
        "preset_id": "female-xs-narrow-tapered",
        "base_gender": "female",
        "size_band": "XS",
        "upper_body_silhouette": "narrow",
        "torso_or_pelvis_profile": "tapered",
        "model_url": "/assets/body-presets/female-xs-narrow-tapered.glb",
        "height_cm": Decimal("155.0"),
        "chest_cm": Decimal("78.0"),
        "waist_cm": Decimal("60.0"),
        "hip_cm": Decimal("84.0"),
        "shoulder_width_cm": Decimal("36.0"),
        "arm_length_cm": Decimal("50.0"),
        "inseam_cm": Decimal("68.0"),
        "torso_length_cm": Decimal("40.0"),
        "neck_to_hip_cm": Decimal("54.0"),
    },
    {
        "preset_id": "female-s-narrow-balanced",
        "base_gender": "female",
        "size_band": "S",
        "upper_body_silhouette": "narrow",
        "torso_or_pelvis_profile": "balanced",
        "model_url": "/assets/body-presets/female-s-narrow-balanced.glb",
        "height_cm": Decimal("160.0"),
        "chest_cm": Decimal("82.0"),
        "waist_cm": Decimal("64.0"),
        "hip_cm": Decimal("88.0"),
        "shoulder_width_cm": Decimal("37.0"),
        "arm_length_cm": Decimal("52.0"),
        "inseam_cm": Decimal("71.0"),
        "torso_length_cm": Decimal("41.0"),
        "neck_to_hip_cm": Decimal("56.0"),
    },
    {
        "preset_id": "female-m-balanced-balanced",
        "base_gender": "female",
        "size_band": "M",
        "upper_body_silhouette": "balanced",
        "torso_or_pelvis_profile": "balanced",
        "model_url": "/assets/body-presets/female-m-balanced-balanced.glb",
        "height_cm": Decimal("163.0"),
        "chest_cm": Decimal("86.0"),
        "waist_cm": Decimal("68.0"),
        "hip_cm": Decimal("92.0"),
        "shoulder_width_cm": Decimal("38.0"),
        "arm_length_cm": Decimal("53.0"),
        "inseam_cm": Decimal("73.0"),
        "torso_length_cm": Decimal("42.0"),
        "neck_to_hip_cm": Decimal("57.0"),
    },
    {
        "preset_id": "female-l-balanced-full",
        "base_gender": "female",
        "size_band": "L",
        "upper_body_silhouette": "balanced",
        "torso_or_pelvis_profile": "full",
        "model_url": "/assets/body-presets/female-l-balanced-full.glb",
        "height_cm": Decimal("165.0"),
        "chest_cm": Decimal("92.0"),
        "waist_cm": Decimal("74.0"),
        "hip_cm": Decimal("98.0"),
        "shoulder_width_cm": Decimal("39.0"),
        "arm_length_cm": Decimal("54.0"),
        "inseam_cm": Decimal("75.0"),
        "torso_length_cm": Decimal("43.0"),
        "neck_to_hip_cm": Decimal("58.0"),
    },
    {
        "preset_id": "female-xl-broad-full",
        "base_gender": "female",
        "size_band": "XL",
        "upper_body_silhouette": "broad",
        "torso_or_pelvis_profile": "full",
        "model_url": "/assets/body-presets/female-xl-broad-full.glb",
        "height_cm": Decimal("167.0"),
        "chest_cm": Decimal("98.0"),
        "waist_cm": Decimal("80.0"),
        "hip_cm": Decimal("104.0"),
        "shoulder_width_cm": Decimal("41.0"),
        "arm_length_cm": Decimal("55.0"),
        "inseam_cm": Decimal("76.0"),
        "torso_length_cm": Decimal("44.0"),
        "neck_to_hip_cm": Decimal("60.0"),
    },
    {
        "preset_id": "female-xxl-broad-full",
        "base_gender": "female",
        "size_band": "XXL",
        "upper_body_silhouette": "broad",
        "torso_or_pelvis_profile": "full",
        "model_url": "/assets/body-presets/female-xxl-broad-full.glb",
        "height_cm": Decimal("168.0"),
        "chest_cm": Decimal("104.0"),
        "waist_cm": Decimal("86.0"),
        "hip_cm": Decimal("110.0"),
        "shoulder_width_cm": Decimal("42.0"),
        "arm_length_cm": Decimal("56.0"),
        "inseam_cm": Decimal("77.0"),
        "torso_length_cm": Decimal("45.0"),
        "neck_to_hip_cm": Decimal("62.0"),
    },
]


# ---------------------------------------------------------------------------
# 5. 태그 시드 데이터
# ---------------------------------------------------------------------------
TAGS_DATA = [
    "캐주얼",
    "포멀",
    "스포츠",
    "데님",
    "니트",
    "베이직",
    "오버핏",
    "슬림핏",
    "시즌: 봄/여름",
    "시즌: 가을/겨울",
]


# ---------------------------------------------------------------------------
# 시드 함수
# ---------------------------------------------------------------------------
async def _seed_brands(db: AsyncSession) -> dict[str, Brand]:
    """브랜드를 시드하고 이름→Brand 매핑을 반환한다."""
    brand_map: dict[str, Brand] = {}
    for data in BRANDS_DATA:
        stmt = select(Brand).where(Brand.name == data["name"]).limit(1)
        result = await db.execute(stmt)
        brand = result.scalar_one_or_none()
        if brand is None:
            brand = Brand(**data)
            db.add(brand)
            await db.flush()
            logger.info("브랜드 시드: %s", data["name"])
        brand_map[brand.name] = brand
    return brand_map


async def _seed_admin(db: AsyncSession) -> User:
    """관리자 계정을 시드한다."""
    email = ADMIN_DATA["email"].strip().lower()
    stmt = select(User).where(User.email == email).limit(1)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if user is not None:
        user.name = ADMIN_DATA["name"]
        user.role = ADMIN_DATA["role"]
        user.is_active = True
        await db.flush()
        return user

    user = User(
        email=email,
        name=ADMIN_DATA["name"],
        password_hash=hash_password(ADMIN_DATA["password"]),
        role=ADMIN_DATA["role"],
        is_active=True,
    )
    db.add(user)
    await db.flush()
    logger.info("관리자 시드: %s", email)
    return user


async def _seed_garments(
    db: AsyncSession,
    brand_map: dict[str, Brand],
) -> None:
    """의류, 사이즈, 변형을 시드한다."""
    for garment_data in GARMENTS_DATA:
        brand = brand_map[garment_data["brand_name"]]

        # 의류 중복 검사
        stmt = (
            select(Garment)
            .where(Garment.brand_id == brand.id, Garment.name == garment_data["name"])
            .limit(1)
        )
        result = await db.execute(stmt)
        if result.scalar_one_or_none() is not None:
            continue

        garment = Garment(
            brand_id=brand.id,
            name=garment_data["name"],
            category=garment_data["category"],
            description=garment_data["description"],
            material=garment_data["material"],
            price=garment_data["price"],
            asset_status=garment_data["asset_status"],
            model_url=garment_data.get("model_url"),
        )
        db.add(garment)
        await db.flush()

        # 사이즈 데이터 선택
        sizes = (
            BOTTOM_SIZES
            if garment_data["category"] == "bottom"
            else TOP_SIZES
        )

        # 색상 목록
        colors = VARIANT_COLORS.get(garment_data["category"], ["블랙"])

        for size_data in sizes:
            garment_size = GarmentSize(
                garment_id=garment.id,
                **size_data,
            )
            db.add(garment_size)
            await db.flush()

            for i, color in enumerate(colors):
                variant = GarmentVariant(
                    garment_id=garment.id,
                    garment_size_id=garment_size.id,
                    color=color,
                    is_default=(i == 0),
                )
                db.add(variant)

        logger.info("의류 시드: %s (사이즈 %d개, 변형 %d개)",
                     garment_data["name"], len(sizes), len(sizes) * len(colors))


async def _seed_body_presets(db: AsyncSession) -> None:
    """바디 프리셋 12종을 시드한다."""
    for data in BODY_PRESETS_DATA:
        resolved_model_url = resolve_preset_model_url(data["preset_id"])
        stmt = (
            select(BodyPreset)
            .where(BodyPreset.preset_id == data["preset_id"])
            .limit(1)
        )
        result = await db.execute(stmt)
        existing = result.scalar_one_or_none()
        if existing is not None:
            if existing.model_url != resolved_model_url:
                existing.model_url = resolved_model_url
            continue

        preset = BodyPreset(
            **{
                **data,
                "model_url": resolved_model_url,
            }
        )
        db.add(preset)

    await db.flush()
    logger.info("바디 프리셋 시드: %d종", len(BODY_PRESETS_DATA))


async def seed_body_presets(db: AsyncSession) -> None:
    """바디 프리셋만 별도로 시드한다."""
    await _seed_body_presets(db)


async def _seed_tags(db: AsyncSession) -> None:
    """태그를 시드한다."""
    for name in TAGS_DATA:
        stmt = select(Tag).where(Tag.name == name).limit(1)
        result = await db.execute(stmt)
        if result.scalar_one_or_none() is not None:
            continue

        tag = Tag(name=name)
        db.add(tag)

    await db.flush()
    logger.info("태그 시드: %d개", len(TAGS_DATA))


async def seed() -> None:
    """전체 시드를 실행한다.

    순서: brands → admin → garments(+sizes+variants) → body_presets → tags
    """
    async with async_session_factory() as db:
        brand_map = await _seed_brands(db)
        await _seed_admin(db)
        await _seed_garments(db, brand_map)
        await _seed_body_presets(db)
        await _seed_tags(db)
        await db.commit()
        logger.info(
            "시드 완료: 브랜드 %d개, 의류 %d개, 프리셋 %d종, 태그 %d개",
            len(BRANDS_DATA),
            len(GARMENTS_DATA),
            len(BODY_PRESETS_DATA),
            len(TAGS_DATA),
        )


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(seed())
