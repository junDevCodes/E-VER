"""샘플 시드 데이터를 로드한다."""

from __future__ import annotations

import asyncio
import logging
from decimal import Decimal

from app.database import async_session_factory, engine, Base
from app.models.brand import Brand
from app.models.garment import Garment
from app.models.garment_size import GarmentSize
from app.models.garment_variant import GarmentVariant
from app.models.schemas import PipelineStage
from app.services.auth import ensure_auth_schema, seed_admin_user

logger = logging.getLogger(__name__)


async def seed() -> None:
    """샘플 브랜드, 의류, 관리자 계정을 시드한다."""

    # 테이블 생성 (개발용)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(ensure_auth_schema)

    async with async_session_factory() as db:
        await seed_admin_user(db)

        # 샘플 브랜드
        brand = Brand(
            name="AutoFit 샘플 브랜드",
            logo_url="/static/uploads/sample_brand_logo.png",
            website_url="https://example.com",
            contact_email="sample@example.com",
        )
        db.add(brand)
        await db.flush()

        # 샘플 의류 3개
        garments_data = [
            {
                "name": "베이직 크루넥 티셔츠",
                "category": "top",
                "description": "면 100% 베이직 크루넥 반팔 티셔츠입니다.",
                "material": "면 100%",
                "price": Decimal("29900"),
                "stage": PipelineStage.READY,
                "glb_url": "/static/glb/sample_garment.glb",
                "rigged_glb_url": "/static/rigged/sample_garment_rigged.glb",
            },
            {
                "name": "오버핏 후드 집업",
                "category": "outer",
                "description": "오버핏 후드 집업 자켓입니다.",
                "material": "폴리에스터 80%, 면 20%",
                "price": Decimal("59900"),
                "stage": PipelineStage.READY,
                "glb_url": "/static/glb/628b6c44.glb",
            },
            {
                "name": "슬림핏 데님 팬츠",
                "category": "bottom",
                "description": "스트레치 데님 슬림핏 팬츠입니다.",
                "material": "면 98%, 스판덱스 2%",
                "price": Decimal("49900"),
                "stage": PipelineStage.READY,
                "glb_url": "/static/glb/8a29bfd5.glb",
            },
        ]

        # 사이즈별 치수 데이터 (상의 기준)
        top_sizes = [
            {
                "size": "S",
                "shoulder_width_cm": Decimal("42"),
                "chest_cm": Decimal("92"),
                "total_length_cm": Decimal("66"),
                "sleeve_length_cm": Decimal("22"),
            },
            {
                "size": "M",
                "shoulder_width_cm": Decimal("44"),
                "chest_cm": Decimal("98"),
                "total_length_cm": Decimal("69"),
                "sleeve_length_cm": Decimal("23"),
            },
            {
                "size": "L",
                "shoulder_width_cm": Decimal("46"),
                "chest_cm": Decimal("104"),
                "total_length_cm": Decimal("72"),
                "sleeve_length_cm": Decimal("24"),
            },
            {
                "size": "XL",
                "shoulder_width_cm": Decimal("48"),
                "chest_cm": Decimal("110"),
                "total_length_cm": Decimal("75"),
                "sleeve_length_cm": Decimal("25"),
            },
        ]

        for garment_data in garments_data:
            garment = Garment(brand_id=brand.id, **garment_data)
            db.add(garment)
            await db.flush()

            # 사이즈 + 변형 데이터 추가
            sizes = (
                top_sizes
                if garment_data["category"] != "bottom"
                else [
                    {
                        "size": "S",
                        "waist_cm": Decimal("72"),
                        "hip_cm": Decimal("92"),
                        "total_length_cm": Decimal("98"),
                        "inseam_cm": Decimal("76"),
                    },
                    {
                        "size": "M",
                        "waist_cm": Decimal("78"),
                        "hip_cm": Decimal("98"),
                        "total_length_cm": Decimal("100"),
                        "inseam_cm": Decimal("77"),
                    },
                    {
                        "size": "L",
                        "waist_cm": Decimal("84"),
                        "hip_cm": Decimal("104"),
                        "total_length_cm": Decimal("102"),
                        "inseam_cm": Decimal("78"),
                    },
                ]
            )

            for size_data in sizes:
                garment_size = GarmentSize(
                    garment_id=garment.id,
                    fit_type="regular",
                    **size_data,
                )
                db.add(garment_size)
                await db.flush()

                # 색상 변형 추가
                colors = (
                    ["블랙", "화이트"]
                    if garment_data["category"] == "top"
                    else ["인디고"]
                )
                for i, color in enumerate(colors):
                    variant = GarmentVariant(
                        garment_id=garment.id,
                        garment_size_id=garment_size.id,
                        color=color,
                        is_default=(i == 0),
                    )
                    db.add(variant)

        await db.commit()
        logger.info("시드 데이터 로드 완료: 관리자 1개, 브랜드 1개, 의류 3개")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(seed())
