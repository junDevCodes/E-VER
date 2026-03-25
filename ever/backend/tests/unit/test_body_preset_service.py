"""바디 프리셋 서비스 단위 테스트이다."""

from __future__ import annotations

import json
import uuid
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.body_preset import BodyPreset
from app.services.body_preset import (
    check_presets_generated,
    find_best_match,
    get_preset,
    get_preset_by_name,
    list_presets,
    resolve_preset_model_url,
    trigger_preset_generation,
    update_preset_model_urls,
)


def _make_preset(
    *,
    preset_id: str = "test_preset",
    gender: str = "male",
    size_band: str = "M",
    height_cm: float = 175.0,
    chest_cm: float = 95.0,
    waist_cm: float = 80.0,
    hip_cm: float = 95.0,
    shoulder_width_cm: float = 42.0,
) -> BodyPreset:
    """테스트용 BodyPreset 인스턴스를 생성한다."""
    return BodyPreset(
        preset_id=preset_id,
        base_gender=gender,
        size_band=size_band,
        upper_body_silhouette="balanced",
        torso_or_pelvis_profile="balanced",
        model_url=f"/assets/body-presets/{preset_id}.glb",
        height_cm=Decimal(str(height_cm)),
        chest_cm=Decimal(str(chest_cm)),
        waist_cm=Decimal(str(waist_cm)),
        hip_cm=Decimal(str(hip_cm)),
        shoulder_width_cm=Decimal(str(shoulder_width_cm)),
        arm_length_cm=Decimal("60.0"),
        inseam_cm=Decimal("80.0"),
        torso_length_cm=Decimal("50.0"),
        neck_to_hip_cm=Decimal("55.0"),
    )


class TestResolvePresetModelUrl:
    """프리셋 모델 URL 해석 테스트."""

    def test_루트_에셋이_존재하면_해당_URL을_반환한다(self) -> None:
        with patch("app.services.body_preset.resolve_asset_path") as mock_resolve:
            real_path = MagicMock()
            real_path.exists.return_value = True
            mock_resolve.return_value = real_path

            url = resolve_preset_model_url("preset_1")
            assert url == "/assets/body-presets/preset_1.glb"

    def test_루트에_없으면_archive를_시도한다(self) -> None:
        call_count = 0

        def side_effect(url: str) -> MagicMock | None:
            nonlocal call_count
            call_count += 1
            mock_path = MagicMock()
            if call_count == 1:
                mock_path.exists.return_value = False
            else:
                mock_path.exists.return_value = True
            return mock_path

        with patch("app.services.body_preset.resolve_asset_path", side_effect=side_effect):
            url = resolve_preset_model_url("preset_2")
            assert url == "/assets/body-presets/archive/preset_2.glb"

    def test_모두_없으면_fallback_아바타를_반환한다(self) -> None:
        call_count = 0

        def side_effect(url: str) -> MagicMock:
            nonlocal call_count
            call_count += 1
            mock_path = MagicMock()
            if call_count <= 2:
                mock_path.exists.return_value = False
            else:
                mock_path.exists.return_value = True
            return mock_path

        with patch("app.services.body_preset.resolve_asset_path", side_effect=side_effect):
            url = resolve_preset_model_url("preset_3")
            assert url == "/assets/body-presets/rigged_avatar.glb"

    def test_fallback도_없으면_첫번째_후보_URL을_반환한다(self) -> None:
        mock_path = MagicMock()
        mock_path.exists.return_value = False
        with patch("app.services.body_preset.resolve_asset_path", return_value=mock_path):
            url = resolve_preset_model_url("preset_4")
            assert url == "/assets/body-presets/preset_4.glb"


class TestListPresets:
    """프리셋 목록 조회 테스트."""

    @pytest.mark.asyncio
    async def test_전체_프리셋을_반환한다(self, async_session: AsyncSession) -> None:
        p1 = _make_preset(preset_id=f"list_{uuid.uuid4().hex[:6]}", gender="male")
        p2 = _make_preset(preset_id=f"list_{uuid.uuid4().hex[:6]}", gender="female")
        async_session.add_all([p1, p2])
        await async_session.flush()

        presets = await list_presets(async_session)
        assert len(presets) >= 2

    @pytest.mark.asyncio
    async def test_성별_필터링(self, async_session: AsyncSession) -> None:
        uid = uuid.uuid4().hex[:6]
        p = _make_preset(preset_id=f"filter_{uid}", gender="female")
        async_session.add(p)
        await async_session.flush()

        female_presets = await list_presets(async_session, gender="female")
        assert all(p.base_gender == "female" for p in female_presets)


class TestGetPreset:
    """프리셋 단건 조회 테스트."""

    @pytest.mark.asyncio
    async def test_UUID로_조회(self, async_session: AsyncSession) -> None:
        p = _make_preset(preset_id=f"get_{uuid.uuid4().hex[:6]}")
        async_session.add(p)
        await async_session.flush()

        result = await get_preset(async_session, p.id)
        assert result is not None
        assert result.id == p.id

    @pytest.mark.asyncio
    async def test_없는_UUID는_None(self, async_session: AsyncSession) -> None:
        result = await get_preset(async_session, uuid.uuid4())
        assert result is None

    @pytest.mark.asyncio
    async def test_이름으로_조회(self, async_session: AsyncSession) -> None:
        name = f"name_{uuid.uuid4().hex[:6]}"
        p = _make_preset(preset_id=name)
        async_session.add(p)
        await async_session.flush()

        result = await get_preset_by_name(async_session, name)
        assert result is not None
        assert result.preset_id == name


class TestFindBestMatch:
    """가중 유클리드 매칭 알고리즘 테스트."""

    @pytest.mark.asyncio
    async def test_측정값_없으면_M_사이즈를_반환한다(self, async_session: AsyncSession) -> None:
        uid = uuid.uuid4().hex[:4]
        s = _make_preset(preset_id=f"S_{uid}", size_band="S", height_cm=165.0)
        m = _make_preset(preset_id=f"M_{uid}", size_band="M", height_cm=175.0)
        l = _make_preset(preset_id=f"L_{uid}", size_band="L", height_cm=185.0)
        async_session.add_all([s, m, l])
        await async_session.flush()

        result = await find_best_match(async_session, gender="male")
        assert result is not None
        assert result.size_band == "M"

    @pytest.mark.asyncio
    async def test_가장_가까운_프리셋을_반환한다(self, async_session: AsyncSession) -> None:
        uid = uuid.uuid4().hex[:4]
        small = _make_preset(
            preset_id=f"sm_{uid}",
            size_band="S",
            chest_cm=88.0,
            waist_cm=72.0,
            hip_cm=88.0,
        )
        large = _make_preset(
            preset_id=f"lg_{uid}",
            size_band="L",
            chest_cm=105.0,
            waist_cm=92.0,
            hip_cm=105.0,
        )
        async_session.add_all([small, large])
        await async_session.flush()

        # 작은 사이즈에 가까운 측정값
        result = await find_best_match(
            async_session,
            gender="male",
            chest_cm=90.0,
            waist_cm=74.0,
            hip_cm=90.0,
        )
        assert result is not None
        assert result.size_band == "S"

    @pytest.mark.asyncio
    async def test_프리셋이_없으면_None을_반환한다(self, async_session: AsyncSession) -> None:
        result = await find_best_match(
            async_session,
            gender="nonexistent",
            height_cm=175.0,
        )
        assert result is None


class TestCheckPresetsGenerated:
    """프리셋 생성 상태 확인 테스트."""

    def test_매니페스트가_없으면_not_generated(self, tmp_path: Path) -> None:
        with patch("app.services.body_preset.BODY_PRESET_ASSETS_DIR", tmp_path):
            result = check_presets_generated()
            assert result["status"] == "not_generated"
            assert result["total"] == 0

    def test_모두_존재하면_ready(self, tmp_path: Path) -> None:
        manifest = [
            {"preset_id": "a", "glb_exists": True},
            {"preset_id": "b", "glb_exists": True},
        ]
        (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

        with patch("app.services.body_preset.BODY_PRESET_ASSETS_DIR", tmp_path):
            result = check_presets_generated()
            assert result["status"] == "ready"
            assert result["generated"] == 2
            assert result["missing"] == []

    def test_일부_누락이면_partial(self, tmp_path: Path) -> None:
        manifest = [
            {"preset_id": "a", "glb_exists": True},
            {"preset_id": "b", "glb_exists": False},
        ]
        (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

        with patch("app.services.body_preset.BODY_PRESET_ASSETS_DIR", tmp_path):
            result = check_presets_generated()
            assert result["status"] == "partial"
            assert result["missing"] == ["b"]


class TestTriggerPresetGeneration:
    """프리셋 생성 트리거 테스트."""

    @pytest.mark.asyncio
    async def test_스크립트가_없으면_error(self) -> None:
        with patch("app.services.body_preset._GENERATE_SCRIPT") as mock_script:
            mock_script.exists.return_value = False
            result = await trigger_preset_generation()
            assert result["status"] == "error"
            assert "스크립트" in result["message"]

    @pytest.mark.asyncio
    async def test_타임아웃_발생_시_error(self) -> None:
        import asyncio

        with (
            patch("app.services.body_preset._GENERATE_SCRIPT") as mock_script,
            patch(
                "app.services.body_preset.asyncio.create_subprocess_exec",
            ) as mock_exec,
            patch(
                "app.services.body_preset.asyncio.wait_for",
                side_effect=asyncio.TimeoutError,
            ),
        ):
            mock_script.exists.return_value = True
            mock_exec.return_value = MagicMock()

            result = await trigger_preset_generation()
            assert result["status"] == "error"
            assert "10분" in result["message"]
