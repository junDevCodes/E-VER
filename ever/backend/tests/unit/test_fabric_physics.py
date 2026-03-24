"""fabric_physics 서비스의 소재 파싱 및 물리 파라미터 산출 테스트이다."""

import math

import pytest

from app.services.fabric_physics import (
    DEFAULT_PRESET,
    FABRIC_PRESETS,
    FabricPhysicsParams,
    _parse_components,
    _blend_params,
    resolve_fabric_physics,
    to_dict,
)


# ── 단일 소재 파싱 ───────────────────────────────────────────


class TestParseComponentsSingle:
    """단일 소재 텍스트 파싱을 검증한다."""

    def test_korean_cotton_100(self):
        result = _parse_components("면 100%")
        assert len(result) == 1
        assert result[0].fabric_key == "cotton_jersey"
        assert result[0].percent == 100.0

    def test_korean_polyester(self):
        result = _parse_components("폴리에스터")
        assert len(result) == 1
        assert result[0].fabric_key == "polyester"
        assert result[0].percent == 100.0

    def test_english_cotton(self):
        result = _parse_components("cotton")
        assert len(result) == 1
        assert result[0].fabric_key == "cotton_jersey"

    def test_english_denim(self):
        result = _parse_components("denim")
        assert len(result) == 1
        assert result[0].fabric_key == "denim_light"

    def test_korean_denim(self):
        result = _parse_components("데님")
        assert len(result) == 1
        assert result[0].fabric_key == "denim_light"

    def test_korean_silk(self):
        result = _parse_components("실크 100%")
        assert len(result) == 1
        assert result[0].fabric_key == "silk"
        assert result[0].percent == 100.0

    def test_korean_leather(self):
        result = _parse_components("가죽")
        assert len(result) == 1
        assert result[0].fabric_key == "leather"

    def test_korean_knit(self):
        result = _parse_components("니트")
        assert len(result) == 1
        assert result[0].fabric_key == "jersey_knit"

    def test_korean_fleece(self):
        result = _parse_components("플리스")
        assert len(result) == 1
        assert result[0].fabric_key == "fleece"

    def test_korean_rayon(self):
        result = _parse_components("레이온")
        assert len(result) == 1
        assert result[0].fabric_key == "rayon"

    def test_korean_ingyeon(self):
        """인견(artificial silk)은 rayon으로 매핑된다."""
        result = _parse_components("인견")
        assert len(result) == 1
        assert result[0].fabric_key == "rayon"

    def test_korean_tencel(self):
        result = _parse_components("텐셀")
        assert len(result) == 1
        assert result[0].fabric_key == "tencel"

    def test_korean_modal(self):
        result = _parse_components("모달")
        assert len(result) == 1
        assert result[0].fabric_key == "tencel"

    def test_korean_acrylic(self):
        result = _parse_components("아크릴")
        assert len(result) == 1
        assert result[0].fabric_key == "acrylic"

    def test_korean_viscose(self):
        result = _parse_components("비스코스")
        assert len(result) == 1
        assert result[0].fabric_key == "rayon"


# ── 혼방 소재 파싱 ───────────────────────────────────────────


class TestParseComponentsBlend:
    """혼방 소재 텍스트 파싱을 검증한다."""

    def test_polyester_cotton_blend(self):
        result = _parse_components("폴리에스터 80%, 면 20%")
        assert len(result) == 2
        assert result[0].fabric_key == "polyester"
        assert result[0].percent == 80.0
        assert result[1].fabric_key == "cotton_jersey"
        assert result[1].percent == 20.0

    def test_cotton_spandex_blend(self):
        """스판덱스는 물리 프리셋에 없으므로 무시되고 면만 남는다."""
        result = _parse_components("면 98%, 스판덱스 2%")
        assert len(result) == 1
        assert result[0].fabric_key == "cotton_jersey"
        assert result[0].percent == 98.0

    def test_english_blend(self):
        result = _parse_components("polyester 60%, cotton 40%")
        assert len(result) == 2
        assert result[0].fabric_key == "polyester"
        assert result[0].percent == 60.0
        assert result[1].fabric_key == "cotton_jersey"
        assert result[1].percent == 40.0

    def test_slash_separator(self):
        result = _parse_components("울 70% / 폴리에스터 30%")
        assert len(result) == 2
        assert result[0].fabric_key == "wool_suiting"
        assert result[1].fabric_key == "polyester"

    def test_plus_separator(self):
        result = _parse_components("면 80% + 폴리 20%")
        assert len(result) == 2
        assert result[0].fabric_key == "cotton_jersey"
        assert result[1].fabric_key == "polyester"

    def test_three_component_blend(self):
        result = _parse_components("폴리에스터 50%, 면 30%, 나일론 20%")
        assert len(result) == 3

    def test_korean_percent_suffix(self):
        """'퍼센트' 접미사를 올바르게 인식한다."""
        result = _parse_components("면 100퍼센트")
        assert len(result) == 1
        assert result[0].percent == 100.0


# ── 엣지 케이스 ──────────────────────────────────────────────


class TestParseEdgeCases:
    """파싱 엣지 케이스를 검증한다."""

    def test_empty_string(self):
        assert _parse_components("") == []

    def test_whitespace_only(self):
        assert _parse_components("   ") == []

    def test_unknown_material(self):
        """알 수 없는 소재명은 빈 리스트를 반환한다."""
        result = _parse_components("알 수 없는 소재")
        assert len(result) == 0

    def test_polyester_long_form(self):
        """'폴리에스터'가 '폴리'보다 우선 매칭된다."""
        result = _parse_components("폴리에스터 100%")
        assert result[0].fabric_key == "polyester"

    def test_pu_leather(self):
        result = _parse_components("PU 가죽")
        # "가죽" 키워드로 leather 매칭
        assert any(c.fabric_key == "leather" for c in result)

    def test_mixed_korean_english(self):
        result = _parse_components("cotton 80%, 스판덱스 20%")
        assert len(result) == 1  # 스판덱스 무시
        assert result[0].fabric_key == "cotton_jersey"

    def test_no_false_positive_ma(self):
        """'마'가 단독 키워드에서 제거되어 '마감처리' 등에서 오탐하지 않는다."""
        result = _parse_components("마감처리")
        assert len(result) == 0  # linen으로 오탐하면 안 됨

    def test_no_false_positive_cheong(self):
        """'청'이 단독 키워드에서 제거되어 '청색' 등에서 오탐하지 않는다."""
        result = _parse_components("청색")
        assert len(result) == 0  # denim으로 오탐하면 안 됨

    def test_cheongbaji_matches_denim(self):
        """'청바지'는 정상적으로 데님 매칭된다."""
        result = _parse_components("청바지")
        assert len(result) == 1
        assert result[0].fabric_key == "denim_light"


# ── 블렌딩 로직 ──────────────────────────────────────────────


class TestBlendParams:
    """혼방 비율에 따른 파라미터 가중 평균을 검증한다."""

    def test_single_component(self):
        from app.services.fabric_physics import _FabricComponent

        comps = [_FabricComponent("silk", 100.0)]
        result = _blend_params(comps)
        assert result.fabric_key == "silk"
        assert result.density_kg_m2 == FABRIC_PRESETS["silk"].density_kg_m2

    def test_blend_density(self):
        """80% 폴리에스터 + 20% 면의 밀도가 가중 평균인지 확인한다."""
        from app.services.fabric_physics import _FabricComponent

        comps = [
            _FabricComponent("polyester", 80.0),
            _FabricComponent("cotton_jersey", 20.0),
        ]
        result = _blend_params(comps)
        expected_density = (
            FABRIC_PRESETS["polyester"].density_kg_m2 * 0.8
            + FABRIC_PRESETS["cotton_jersey"].density_kg_m2 * 0.2
        )
        assert abs(result.density_kg_m2 - round(expected_density, 4)) < 1e-6

    def test_blend_primary_label(self):
        """주 소재(비율 최대)의 라벨이 사용된다."""
        from app.services.fabric_physics import _FabricComponent

        comps = [
            _FabricComponent("polyester", 60.0),
            _FabricComponent("cotton_jersey", 40.0),
        ]
        result = _blend_params(comps)
        assert result.fabric_key == "polyester"

    def test_empty_components(self):
        result = _blend_params([])
        assert result == DEFAULT_PRESET

    def test_compliance_log_space_blending(self):
        """compliance는 로그 공간에서 블렌딩된다.

        bending_compliance 기준:
        denim_heavy=5e-8, chiffon=1e-2 (6자릿수 차이)
        선형 보간: 0.8*5e-8 + 0.2*1e-2 ≈ 0.002 (사실상 시폰)
        로그 보간: exp(0.8*ln(5e-8) + 0.2*ln(1e-2)) ≈ 5.7e-7 (데님 지배적)
        """
        from app.services.fabric_physics import _FabricComponent

        denim_bc = FABRIC_PRESETS["denim_heavy"].bending_compliance  # 5e-8
        chiffon_bc = FABRIC_PRESETS["chiffon"].bending_compliance    # 1e-2

        comps = [
            _FabricComponent("denim_heavy", 80.0),
            _FabricComponent("chiffon", 20.0),
        ]
        result = _blend_params(comps)

        # 로그 공간 기대값
        expected = math.exp(0.8 * math.log(denim_bc) + 0.2 * math.log(chiffon_bc))
        assert abs(result.bending_compliance - expected) / expected < 0.01

        # 핵심 검증: 선형 보간이었다면 ~0.002이지만, 로그 보간은 ~5.7e-7
        linear_result = 0.8 * denim_bc + 0.2 * chiffon_bc  # ~0.002
        assert result.bending_compliance < linear_result * 0.01, (
            f"로그 보간({result.bending_compliance:.2e})이 "
            f"선형 보간({linear_result:.2e})보다 훨씬 작아야 한다"
        )


# ── resolve_fabric_physics 통합 테스트 ──────────────────────


class TestResolveFabricPhysics:
    """최종 resolve 함수의 통합 동작을 검증한다."""

    def test_with_material_text(self):
        result = resolve_fabric_physics("면 100%", "top")
        assert result.fabric_key == "cotton_jersey"
        assert result.spring_stiffness == FABRIC_PRESETS["cotton_jersey"].spring_stiffness

    def test_with_blend_material(self):
        result = resolve_fabric_physics("폴리에스터 80%, 면 20%", "top")
        assert result.fabric_key == "polyester"  # 주 소재
        # 밀도는 순수 폴리에스터와 순수 면 사이여야 함
        poly_density = FABRIC_PRESETS["polyester"].density_kg_m2
        cotton_density = FABRIC_PRESETS["cotton_jersey"].density_kg_m2
        assert poly_density <= result.density_kg_m2 <= cotton_density

    def test_no_material_fallback_top(self):
        result = resolve_fabric_physics(None, "top")
        assert result.fabric_key == "cotton_jersey"

    def test_no_material_fallback_bottom(self):
        result = resolve_fabric_physics(None, "bottom")
        assert result.fabric_key == "denim_light"

    def test_no_material_fallback_outer(self):
        result = resolve_fabric_physics(None, "outer")
        assert result.fabric_key == "fleece"

    def test_no_material_fallback_dress(self):
        result = resolve_fabric_physics(None, "dress")
        assert result.fabric_key == "polyester"

    def test_unknown_material_text(self):
        """파싱 실패 시 카테고리 폴백을 사용한다."""
        result = resolve_fabric_physics("알수없는소재", "bottom")
        assert result.fabric_key == "denim_light"

    def test_denim_material(self):
        result = resolve_fabric_physics("데님", "bottom")
        assert result.fabric_key == "denim_light"
        assert result.spring_stiffness > 0.4  # 데님은 뻣뻣함

    def test_silk_material(self):
        result = resolve_fabric_physics("실크", "dress")
        assert result.fabric_key == "silk"
        assert result.spring_stiffness < 0.25  # 실크는 유연함

    def test_leather_material(self):
        result = resolve_fabric_physics("가죽", "outer")
        assert result.fabric_key == "leather"
        assert result.density_kg_m2 >= 0.5

    def test_rayon_blend(self):
        """레이온 60% + 폴리에스터 40% 혼방."""
        result = resolve_fabric_physics("레이온 60%, 폴리에스터 40%", "dress")
        assert result.fabric_key == "rayon"
        # 밀도: rayon(0.10)*0.6 + poly(0.10)*0.4 = 0.10
        assert 0.08 <= result.density_kg_m2 <= 0.12

    def test_tencel_material(self):
        result = resolve_fabric_physics("텐셀", "top")
        assert result.fabric_key == "tencel"

    def test_acrylic_material(self):
        result = resolve_fabric_physics("아크릴", "outer")
        assert result.fabric_key == "acrylic"


# ── to_dict 직렬화 ──────────────────────────────────────────


class TestToDict:
    """dict 직렬화 결과를 검증한다."""

    def test_all_keys_present(self):
        params = resolve_fabric_physics("면 100%", "top")
        d = to_dict(params)
        expected_keys = {
            "fabric_key", "fabric_label", "density_kg_m2",
            "stretch_stiffness", "bend_stiffness", "shear_stiffness",
            "damping", "friction", "spring_stiffness", "spring_damping",
            "distance_compliance", "bending_compliance",
        }
        assert set(d.keys()) == expected_keys

    def test_values_are_serializable(self):
        """모든 값이 JSON 직렬화 가능한 기본 타입이다."""
        import json

        params = resolve_fabric_physics("폴리에스터 80%, 면 20%", "top")
        d = to_dict(params)
        json.dumps(d)  # 예외 없이 직렬화 가능해야 함


# ── 프리셋 무결성 ────────────────────────────────────────────


class TestPresetIntegrity:
    """모든 프리셋의 값 범위가 유효한지 검증한다."""

    @pytest.mark.parametrize("key", list(FABRIC_PRESETS.keys()))
    def test_density_positive(self, key):
        assert FABRIC_PRESETS[key].density_kg_m2 > 0

    @pytest.mark.parametrize("key", list(FABRIC_PRESETS.keys()))
    def test_stiffness_range(self, key):
        p = FABRIC_PRESETS[key]
        assert 0.0 <= p.stretch_stiffness <= 1.0
        assert 0.0 <= p.bend_stiffness <= 1.0
        assert 0.0 <= p.shear_stiffness <= 1.0

    @pytest.mark.parametrize("key", list(FABRIC_PRESETS.keys()))
    def test_spring_range(self, key):
        p = FABRIC_PRESETS[key]
        assert 0.0 < p.spring_stiffness <= 1.0
        assert 0.0 < p.spring_damping <= 1.0

    @pytest.mark.parametrize("key", list(FABRIC_PRESETS.keys()))
    def test_compliance_positive(self, key):
        p = FABRIC_PRESETS[key]
        assert p.distance_compliance > 0
        assert p.bending_compliance > 0
