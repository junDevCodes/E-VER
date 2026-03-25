"""SDK 서비스 단위 테스트이다."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.brand import Brand
from app.models.sdk_config import SdkConfig
from app.services.sdk import (
    SDK_KEY_PREFIX,
    check_origin_allowed,
    create_sdk_config,
    deactivate_sdk_config,
    extract_prefix,
    generate_api_key,
    get_allowed_origins,
    get_permissions,
    get_sdk_config,
    hash_api_key,
    list_sdk_configs,
    regenerate_api_key,
    update_sdk_config,
    validate_api_key,
)


class TestPureFunctions:
    """순수 함수(DB 불필요) 테스트."""

    def test_generate_api_key_프리픽스가_올바르다(self) -> None:
        key = generate_api_key()
        assert key.startswith(SDK_KEY_PREFIX)

    def test_generate_api_key_매번_다른_값을_생성한다(self) -> None:
        key1 = generate_api_key()
        key2 = generate_api_key()
        assert key1 != key2

    def test_hash_api_key_동일_입력은_동일_해시를_반환한다(self) -> None:
        key = "ever_live_test_key_123"
        assert hash_api_key(key) == hash_api_key(key)

    def test_hash_api_key_다른_입력은_다른_해시를_반환한다(self) -> None:
        assert hash_api_key("key_a") != hash_api_key("key_b")

    def test_hash_api_key_길이가_64자이다(self) -> None:
        # SHA-256 hex digest = 64 chars
        assert len(hash_api_key("test")) == 64

    def test_extract_prefix_16자를_반환한다(self) -> None:
        key = generate_api_key()
        prefix = extract_prefix(key)
        assert len(prefix) == 16
        assert key.startswith(prefix)

    def test_check_origin_allowed_와일드카드는_모두_허용한다(self) -> None:
        config = SdkConfig.__new__(SdkConfig)
        config.allowed_origins = '["*"]'
        assert check_origin_allowed(config, "https://example.com") is True

    def test_check_origin_allowed_None_origin은_와일드카드_없으면_거부한다(self) -> None:
        config = SdkConfig.__new__(SdkConfig)
        config.allowed_origins = '["https://example.com"]'
        assert check_origin_allowed(config, None) is False

    def test_check_origin_allowed_목록에_있는_origin은_허용한다(self) -> None:
        config = SdkConfig.__new__(SdkConfig)
        config.allowed_origins = '["https://a.com", "https://b.com"]'
        assert check_origin_allowed(config, "https://a.com") is True
        assert check_origin_allowed(config, "https://c.com") is False

    def test_get_permissions_JSON_문자열을_리스트로_반환한다(self) -> None:
        config = SdkConfig.__new__(SdkConfig)
        config.permissions = '["fit_evaluation", "body_measurement"]'
        result = get_permissions(config)
        assert result == ["fit_evaluation", "body_measurement"]

    def test_get_allowed_origins_이미_리스트이면_그대로_반환한다(self) -> None:
        config = SdkConfig.__new__(SdkConfig)
        config.allowed_origins = ["*"]
        result = get_allowed_origins(config)
        assert result == ["*"]


class TestCreateSdkConfig:
    """SDK 설정 생성 테스트."""

    @pytest.mark.asyncio
    async def test_설정_생성_성공(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, api_key = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="테스트 클라이언트",
            permissions=["fit_evaluation"],
            rate_limit=500,
        )
        assert config.id is not None
        assert config.client_name == "테스트 클라이언트"
        assert config.brand_id == test_brand.id
        assert api_key.startswith(SDK_KEY_PREFIX)
        assert config.api_key_hash == hash_api_key(api_key)

    @pytest.mark.asyncio
    async def test_존재하지_않는_브랜드_시_ValueError(
        self,
        async_session: AsyncSession,
    ) -> None:
        with pytest.raises(ValueError):
            await create_sdk_config(
                async_session,
                brand_id=uuid.uuid4(),
                client_name="테스트",
                permissions=["fit_evaluation"],
            )


class TestListAndGetSdkConfig:
    """SDK 설정 목록/단건 조회 테스트."""

    @pytest.mark.asyncio
    async def test_브랜드별_필터링(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
        other_brand: Brand,
    ) -> None:
        await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="Config A",
            permissions=["fit_evaluation"],
        )
        await create_sdk_config(
            async_session,
            brand_id=other_brand.id,
            client_name="Config B",
            permissions=["fit_evaluation"],
        )

        configs = await list_sdk_configs(async_session, brand_id=test_brand.id)
        assert all(c.brand_id == test_brand.id for c in configs)

    @pytest.mark.asyncio
    async def test_단건_조회(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, _ = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="단건",
            permissions=["fit_evaluation"],
        )
        fetched = await get_sdk_config(async_session, config.id)
        assert fetched is not None
        assert fetched.client_name == "단건"

    @pytest.mark.asyncio
    async def test_없는_설정_조회_시_None(self, async_session: AsyncSession) -> None:
        result = await get_sdk_config(async_session, uuid.uuid4())
        assert result is None


class TestUpdateSdkConfig:
    """SDK 설정 갱신 테스트."""

    @pytest.mark.asyncio
    async def test_허용된_필드만_업데이트된다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, _ = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="원본",
            permissions=["fit_evaluation"],
        )
        updated = await update_sdk_config(
            async_session,
            config.id,
            client_name="수정됨",
            rate_limit=999,
        )
        assert updated is not None
        assert updated.client_name == "수정됨"
        assert updated.rate_limit == 999

    @pytest.mark.asyncio
    async def test_허용되지_않은_필드는_무시된다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, _ = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="원본",
            permissions=["fit_evaluation"],
        )
        original_hash = config.api_key_hash
        updated = await update_sdk_config(
            async_session,
            config.id,
            api_key_hash="hacked",  # 허용되지 않은 필드
        )
        assert updated is not None
        assert updated.api_key_hash == original_hash

    @pytest.mark.asyncio
    async def test_없는_설정_업데이트_시_None(self, async_session: AsyncSession) -> None:
        result = await update_sdk_config(async_session, uuid.uuid4(), client_name="x")
        assert result is None


class TestDeactivateAndRegenerate:
    """SDK 설정 비활성화 및 키 재생성 테스트."""

    @pytest.mark.asyncio
    async def test_비활성화_성공(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, _ = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="비활성화 대상",
            permissions=["fit_evaluation"],
        )
        result = await deactivate_sdk_config(async_session, config.id)
        assert result is True
        await async_session.refresh(config)
        assert config.is_active is False

    @pytest.mark.asyncio
    async def test_없는_설정_비활성화_시_False(self, async_session: AsyncSession) -> None:
        result = await deactivate_sdk_config(async_session, uuid.uuid4())
        assert result is False

    @pytest.mark.asyncio
    async def test_키_재생성_시_해시가_변경된다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, old_key = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="키 재생성",
            permissions=["fit_evaluation"],
        )
        old_hash = config.api_key_hash

        result = await regenerate_api_key(async_session, config.id)
        assert result is not None
        new_config, new_key = result
        assert new_key != old_key
        assert new_config.api_key_hash != old_hash

    @pytest.mark.asyncio
    async def test_없는_설정_키_재생성_시_None(self, async_session: AsyncSession) -> None:
        result = await regenerate_api_key(async_session, uuid.uuid4())
        assert result is None


class TestValidateApiKey:
    """API 키 검증 테스트."""

    @pytest.mark.asyncio
    async def test_유효한_키는_설정을_반환한다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, api_key = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="검증용",
            permissions=["fit_evaluation"],
        )
        result = await validate_api_key(async_session, api_key)
        assert result is not None
        assert result.id == config.id

    @pytest.mark.asyncio
    async def test_비활성_설정의_키는_None을_반환한다(
        self,
        async_session: AsyncSession,
        test_brand: Brand,
    ) -> None:
        config, api_key = await create_sdk_config(
            async_session,
            brand_id=test_brand.id,
            client_name="비활성",
            permissions=["fit_evaluation"],
        )
        await deactivate_sdk_config(async_session, config.id)

        result = await validate_api_key(async_session, api_key)
        assert result is None

    @pytest.mark.asyncio
    async def test_잘못된_키는_None을_반환한다(self, async_session: AsyncSession) -> None:
        result = await validate_api_key(async_session, "invalid_key")
        assert result is None
