"""직물 소재 텍스트를 파싱하여 의류 물리 시뮬레이션 파라미터를 산출한다.

업체가 입력한 material 필드("면 100%", "폴리에스터 80%, 면 20%" 등)를
파싱하여 Spring 보정 및 XPBD 시뮬레이션에 필요한 물리 파라미터를 반환한다.

수치 출처: KES-FB 측정 시스템, CLO3D/Marvelous Designer 프리셋,
Houdini Vellum, NVIDIA Isaac Sim 문서 종합.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass

# ── 직물 타입 정의 ──────────────────────────────────────────────


@dataclass(frozen=True, slots=True)
class FabricPhysicsParams:
    """직물별 물리 시뮬레이션 파라미터이다."""

    fabric_key: str
    fabric_label: str
    density_kg_m2: float
    stretch_stiffness: float      # 정규화 0~1 (늘어남 저항)
    bend_stiffness: float         # 정규화 0~1 (굽힘 저항)
    shear_stiffness: float        # 정규화 0~1 (전단 저항)
    damping: float                # 감쇠 계수
    friction: float               # 마찰 계수
    spring_stiffness: float       # Spring 보정 강성 (0~1)
    spring_damping: float         # Spring 보정 감쇠 (0~1)
    distance_compliance: float    # XPBD distance constraint α
    bending_compliance: float     # XPBD bending constraint α


# ── 직물 프리셋 테이블 ────────────────────────────────────────
#
# KES-FB 실측, CLO3D/Marvelous Designer, Houdini Vellum,
# NVIDIA Isaac Sim, 학술논문 종합 데이터 기반.

FABRIC_PRESETS: dict[str, FabricPhysicsParams] = {
    "chiffon": FabricPhysicsParams(
        fabric_key="chiffon", fabric_label="시폰",
        density_kg_m2=0.04,
        stretch_stiffness=0.30, bend_stiffness=0.02, shear_stiffness=0.15,
        damping=0.005, friction=0.15,
        spring_stiffness=0.15, spring_damping=0.92,
        distance_compliance=1e-6, bending_compliance=1e-2,
    ),
    "silk": FabricPhysicsParams(
        fabric_key="silk", fabric_label="실크",
        density_kg_m2=0.05,
        stretch_stiffness=0.40, bend_stiffness=0.05, shear_stiffness=0.20,
        damping=0.005, friction=0.15,
        spring_stiffness=0.20, spring_damping=0.90,
        distance_compliance=1e-7, bending_compliance=1e-3,
    ),
    "nylon": FabricPhysicsParams(
        fabric_key="nylon", fabric_label="나일론",
        density_kg_m2=0.08,
        stretch_stiffness=0.45, bend_stiffness=0.06, shear_stiffness=0.25,
        damping=0.005, friction=0.20,
        spring_stiffness=0.22, spring_damping=0.88,
        distance_compliance=1e-7, bending_compliance=5e-4,
    ),
    "rayon": FabricPhysicsParams(
        fabric_key="rayon", fabric_label="레이온",
        density_kg_m2=0.10,
        stretch_stiffness=0.42, bend_stiffness=0.06, shear_stiffness=0.22,
        damping=0.006, friction=0.18,
        spring_stiffness=0.21, spring_damping=0.89,
        distance_compliance=1e-7, bending_compliance=8e-4,
    ),
    "tencel": FabricPhysicsParams(
        fabric_key="tencel", fabric_label="텐셀",
        density_kg_m2=0.12,
        stretch_stiffness=0.48, bend_stiffness=0.07, shear_stiffness=0.24,
        damping=0.006, friction=0.20,
        spring_stiffness=0.23, spring_damping=0.89,
        distance_compliance=1e-7, bending_compliance=5e-4,
    ),
    "acrylic": FabricPhysicsParams(
        fabric_key="acrylic", fabric_label="아크릴",
        density_kg_m2=0.22,
        stretch_stiffness=0.55, bend_stiffness=0.18, shear_stiffness=0.35,
        damping=0.012, friction=0.45,
        spring_stiffness=0.28, spring_damping=0.85,
        distance_compliance=1e-7, bending_compliance=5e-5,
    ),
    "polyester": FabricPhysicsParams(
        fabric_key="polyester", fabric_label="폴리에스터",
        density_kg_m2=0.10,
        stretch_stiffness=0.55, bend_stiffness=0.10, shear_stiffness=0.30,
        damping=0.008, friction=0.20,
        spring_stiffness=0.25, spring_damping=0.88,
        distance_compliance=1e-7, bending_compliance=1e-4,
    ),
    "cotton_light": FabricPhysicsParams(
        fabric_key="cotton_light", fabric_label="면 (가벼운)",
        density_kg_m2=0.10,
        stretch_stiffness=0.60, bend_stiffness=0.15, shear_stiffness=0.35,
        damping=0.010, friction=0.40,
        spring_stiffness=0.28, spring_damping=0.86,
        distance_compliance=1e-8, bending_compliance=5e-5,
    ),
    "satin": FabricPhysicsParams(
        fabric_key="satin", fabric_label="사틴",
        density_kg_m2=0.12,
        stretch_stiffness=0.50, bend_stiffness=0.08, shear_stiffness=0.25,
        damping=0.005, friction=0.10,
        spring_stiffness=0.22, spring_damping=0.90,
        distance_compliance=1e-7, bending_compliance=5e-4,
    ),
    "linen": FabricPhysicsParams(
        fabric_key="linen", fabric_label="린넨",
        density_kg_m2=0.14,
        stretch_stiffness=0.70, bend_stiffness=0.25, shear_stiffness=0.40,
        damping=0.008, friction=0.45,
        spring_stiffness=0.30, spring_damping=0.85,
        distance_compliance=1e-8, bending_compliance=1e-5,
    ),
    "cotton_jersey": FabricPhysicsParams(
        fabric_key="cotton_jersey", fabric_label="면 저지 (티셔츠)",
        density_kg_m2=0.16,
        stretch_stiffness=0.70, bend_stiffness=0.25, shear_stiffness=0.40,
        damping=0.010, friction=0.45,
        spring_stiffness=0.30, spring_damping=0.85,
        distance_compliance=1e-8, bending_compliance=1e-5,
    ),
    "jersey_knit": FabricPhysicsParams(
        fabric_key="jersey_knit", fabric_label="저지 니트",
        density_kg_m2=0.18,
        stretch_stiffness=0.35, bend_stiffness=0.08, shear_stiffness=0.20,
        damping=0.015, friction=0.40,
        spring_stiffness=0.20, spring_damping=0.85,
        distance_compliance=1e-6, bending_compliance=1e-4,
    ),
    "flannel": FabricPhysicsParams(
        fabric_key="flannel", fabric_label="플란넬",
        density_kg_m2=0.20,
        stretch_stiffness=0.60, bend_stiffness=0.20, shear_stiffness=0.35,
        damping=0.012, friction=0.50,
        spring_stiffness=0.28, spring_damping=0.85,
        distance_compliance=1e-7, bending_compliance=5e-5,
    ),
    "twill": FabricPhysicsParams(
        fabric_key="twill", fabric_label="트윌",
        density_kg_m2=0.25,
        stretch_stiffness=0.75, bend_stiffness=0.35, shear_stiffness=0.50,
        damping=0.010, friction=0.55,
        spring_stiffness=0.35, spring_damping=0.83,
        distance_compliance=1e-8, bending_compliance=5e-6,
    ),
    "velvet": FabricPhysicsParams(
        fabric_key="velvet", fabric_label="벨벳",
        density_kg_m2=0.28,
        stretch_stiffness=0.65, bend_stiffness=0.30, shear_stiffness=0.45,
        damping=0.015, friction=0.60,
        spring_stiffness=0.30, spring_damping=0.83,
        distance_compliance=1e-7, bending_compliance=5e-5,
    ),
    "wool_suiting": FabricPhysicsParams(
        fabric_key="wool_suiting", fabric_label="울 (수트)",
        density_kg_m2=0.28,
        stretch_stiffness=0.75, bend_stiffness=0.35, shear_stiffness=0.50,
        damping=0.012, friction=0.50,
        spring_stiffness=0.35, spring_damping=0.83,
        distance_compliance=1e-8, bending_compliance=1e-6,
    ),
    "denim_light": FabricPhysicsParams(
        fabric_key="denim_light", fabric_label="데님 (가벼운)",
        density_kg_m2=0.30,
        stretch_stiffness=0.85, bend_stiffness=0.50, shear_stiffness=0.60,
        damping=0.008, friction=0.55,
        spring_stiffness=0.45, spring_damping=0.80,
        distance_compliance=1e-9, bending_compliance=1e-7,
    ),
    "fleece": FabricPhysicsParams(
        fabric_key="fleece", fabric_label="플리스",
        density_kg_m2=0.32,
        stretch_stiffness=0.50, bend_stiffness=0.15, shear_stiffness=0.30,
        damping=0.012, friction=0.50,
        spring_stiffness=0.25, spring_damping=0.87,
        distance_compliance=1e-7, bending_compliance=1e-4,
    ),
    "denim_heavy": FabricPhysicsParams(
        fabric_key="denim_heavy", fabric_label="데님 (무거운)",
        density_kg_m2=0.40,
        stretch_stiffness=0.90, bend_stiffness=0.65, shear_stiffness=0.70,
        damping=0.008, friction=0.60,
        spring_stiffness=0.50, spring_damping=0.78,
        distance_compliance=1e-9, bending_compliance=5e-8,
    ),
    "canvas": FabricPhysicsParams(
        fabric_key="canvas", fabric_label="캔버스",
        density_kg_m2=0.40,
        stretch_stiffness=0.95, bend_stiffness=0.70, shear_stiffness=0.75,
        damping=0.005, friction=0.60,
        spring_stiffness=0.50, spring_damping=0.78,
        distance_compliance=1e-9, bending_compliance=1e-8,
    ),
    "wool_coat": FabricPhysicsParams(
        fabric_key="wool_coat", fabric_label="울 (코트)",
        density_kg_m2=0.45,
        stretch_stiffness=0.85, bend_stiffness=0.60, shear_stiffness=0.65,
        damping=0.012, friction=0.55,
        spring_stiffness=0.45, spring_damping=0.80,
        distance_compliance=1e-9, bending_compliance=5e-7,
    ),
    "leather": FabricPhysicsParams(
        fabric_key="leather", fabric_label="가죽",
        density_kg_m2=0.50,
        stretch_stiffness=0.98, bend_stiffness=0.85, shear_stiffness=0.80,
        damping=0.005, friction=0.80,
        spring_stiffness=0.60, spring_damping=0.78,
        distance_compliance=1e-9, bending_compliance=1e-8,
    ),
}

# 기본 프리셋 (material 정보가 전혀 없을 때)
DEFAULT_PRESET = FABRIC_PRESETS["cotton_jersey"]


# ── 소재 키워드 매핑 ─────────────────────────────────────────
#
# 업체 입력 텍스트("면 100%", "polyester 80%, cotton 20%")에서
# 소재를 식별하기 위한 한국어/영어 키워드 → fabric_key 매핑.
# 키워드 길이 역순 정렬로 "폴리에스터"가 "폴리"보다 먼저 매칭되도록 한다.

_MATERIAL_KEYWORDS: list[tuple[str, str]] = sorted(
    [
        # ── 한국어 ──
        # 시폰
        ("시폰", "chiffon"),
        ("쉬폰", "chiffon"),
        # 실크
        ("실크", "silk"),
        ("비단", "silk"),
        # 나일론
        ("나일론", "nylon"),
        # 레이온/비스코스/인견
        ("레이온", "rayon"),
        ("인견", "rayon"),
        ("비스코스", "rayon"),
        # 텐셀/리오셀
        ("텐셀", "tencel"),
        ("리오셀", "tencel"),
        ("라이오셀", "tencel"),
        # 모달
        ("모달", "tencel"),
        # 아크릴
        ("아크릴", "acrylic"),
        # 큐프라
        ("큐프라", "rayon"),
        # 폴리에스터 (긴 표기 우선)
        ("폴리에스터", "polyester"),
        ("폴리에스테르", "polyester"),
        ("폴리", "polyester"),
        ("극세사", "polyester"),
        # 면/코튼
        ("순면", "cotton_jersey"),
        ("코튼", "cotton_jersey"),
        ("면", "cotton_jersey"),
        # 사틴
        ("사틴", "satin"),
        ("새틴", "satin"),
        # 린넨/리넨/삼베/헴프 ("마" 단독 제외 — 오탐 위험)
        ("린넨", "linen"),
        ("리넨", "linen"),
        ("삼베", "linen"),
        ("헴프", "linen"),
        ("마직", "linen"),
        # 저지/니트
        ("저지", "jersey_knit"),
        ("니트", "jersey_knit"),
        # 플란넬/기모
        ("플란넬", "flannel"),
        ("플라넬", "flannel"),
        ("기모", "flannel"),
        # 트윌/능직
        ("트윌", "twill"),
        ("능직", "twill"),
        # 벨벳
        ("벨벳", "velvet"),
        # 울/양모/캐시미어 ("울" 2글자, 오탐 낮음)
        ("캐시미어", "wool_suiting"),
        ("양모", "wool_suiting"),
        ("모직", "wool_suiting"),
        ("울", "wool_suiting"),
        # 데님/청바지 ("청" 단독 제외 — 오탐 위험)
        ("데님", "denim_light"),
        ("청바지", "denim_light"),
        # 플리스
        ("플리스", "fleece"),
        ("후리스", "fleece"),
        # 캔버스
        ("캔버스", "canvas"),
        # 가죽/레더
        ("합성피혁", "leather"),
        ("인조가죽", "leather"),
        ("스웨이드", "leather"),
        ("가죽", "leather"),
        ("레더", "leather"),
        # ── 영문 ──
        ("chiffon", "chiffon"),
        ("silk", "silk"),
        ("nylon", "nylon"),
        ("rayon", "rayon"),
        ("viscose", "rayon"),
        ("tencel", "tencel"),
        ("lyocell", "tencel"),
        ("modal", "tencel"),
        ("acrylic", "acrylic"),
        ("cupro", "rayon"),
        ("polyester", "polyester"),
        ("cotton", "cotton_jersey"),
        ("satin", "satin"),
        ("linen", "linen"),
        ("hemp", "linen"),
        ("jersey", "jersey_knit"),
        ("knit", "jersey_knit"),
        ("flannel", "flannel"),
        ("twill", "twill"),
        ("velvet", "velvet"),
        ("wool", "wool_suiting"),
        ("cashmere", "wool_suiting"),
        ("denim", "denim_light"),
        ("fleece", "fleece"),
        ("canvas", "canvas"),
        ("leather", "leather"),
        ("suede", "leather"),
        # 스판덱스/엘라스테인/폴리우레탄은 탄성 보조 소재 → 무시
    ],
    key=lambda x: -len(x[0]),  # 긴 키워드 우선 매칭
)

# 사전 소문자화: 반복 시 매번 .lower() 호출 방지
_MATERIAL_KEYWORDS_LOWER: list[tuple[str, str]] = [
    (kw.lower(), fk) for kw, fk in _MATERIAL_KEYWORDS
]

# 퍼센트 추출 정규식: "80%", "80 %", "80퍼센트", "80퍼" 등
_PCT_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:%|퍼센트|퍼)")


# ── 소재 파싱 로직 ───────────────────────────────────────────


@dataclass(frozen=True, slots=True)
class _FabricComponent:
    """혼방 소재의 개별 성분이다."""

    fabric_key: str
    percent: float


def _parse_components(material_text: str) -> list[_FabricComponent]:
    """소재 텍스트를 파싱하여 성분 목록을 반환한다.

    입력 예시:
      - "면 100%"               → [("cotton_jersey", 100)]
      - "폴리에스터 80%, 면 20%"  → [("polyester", 80), ("cotton_jersey", 20)]
      - "cotton"                → [("cotton_jersey", 100)]
      - "면 98%, 스판덱스 2%"    → [("cotton_jersey", 98)]
    """
    text = material_text.strip()
    if not text:
        return []

    # 콤마, 슬래시, '+' 로 분리
    segments = re.split(r"[,/+·]", text)

    components: list[_FabricComponent] = []
    for segment in segments:
        segment = segment.strip()
        if not segment:
            continue

        # 퍼센트 추출
        pct_match = _PCT_RE.search(segment)
        percent = float(pct_match.group(1)) if pct_match else 0.0

        # 키워드 매칭 (긴 키워드 우선)
        segment_lower = segment.lower()
        matched_key: str | None = None
        for keyword, fabric_key in _MATERIAL_KEYWORDS_LOWER:
            if keyword in segment_lower:
                matched_key = fabric_key
                break

        if matched_key is None:
            # 스판덱스, 엘라스테인 등 물리 파라미터에 영향이 없는 소재는 건너뜀
            continue

        if percent <= 0:
            # 퍼센트 없이 소재명만 적은 경우 ("면", "cotton" 등)
            percent = 100.0

        components.append(_FabricComponent(fabric_key=matched_key, percent=percent))

    return components


def _blend_params(components: list[_FabricComponent]) -> FabricPhysicsParams:
    """혼방 비율에 따라 물리 파라미터를 가중 평균한다.

    "폴리에스터 80%, 면 20%" → 폴리에스터 프리셋 × 0.8 + 면 프리셋 × 0.2
    """
    if not components:
        return DEFAULT_PRESET

    if len(components) == 1:
        return FABRIC_PRESETS.get(components[0].fabric_key, DEFAULT_PRESET)

    # 비율 정규화 (합이 100이 아닐 수 있음)
    total_pct = sum(c.percent for c in components)
    if total_pct <= 0:
        return FABRIC_PRESETS.get(components[0].fabric_key, DEFAULT_PRESET)

    weights = [(c, c.percent / total_pct) for c in components]

    # 가중 평균 계산
    # 선형 스케일 파라미터 → 산술 가중 평균
    # compliance (1e-9 ~ 1e-2) → 로그 공간 가중 평균 (기하 평균)
    density = 0.0
    stretch = 0.0
    bend = 0.0
    shear = 0.0
    damp = 0.0
    fric = 0.0
    sp_stiff = 0.0
    sp_damp = 0.0
    log_dist_comp = 0.0
    log_bend_comp = 0.0

    for comp, w in weights:
        preset = FABRIC_PRESETS.get(comp.fabric_key, DEFAULT_PRESET)
        density += preset.density_kg_m2 * w
        stretch += preset.stretch_stiffness * w
        bend += preset.bend_stiffness * w
        shear += preset.shear_stiffness * w
        damp += preset.damping * w
        fric += preset.friction * w
        sp_stiff += preset.spring_stiffness * w
        sp_damp += preset.spring_damping * w
        log_dist_comp += math.log(preset.distance_compliance) * w
        log_bend_comp += math.log(preset.bending_compliance) * w

    dist_comp = math.exp(log_dist_comp)
    bend_comp = math.exp(log_bend_comp)

    # 주 소재의 키와 라벨 사용
    primary = max(components, key=lambda c: c.percent)
    primary_preset = FABRIC_PRESETS.get(primary.fabric_key, DEFAULT_PRESET)

    return FabricPhysicsParams(
        fabric_key=primary_preset.fabric_key,
        fabric_label=primary_preset.fabric_label,
        density_kg_m2=round(density, 4),
        stretch_stiffness=round(stretch, 4),
        bend_stiffness=round(bend, 4),
        shear_stiffness=round(shear, 4),
        damping=round(damp, 6),
        friction=round(fric, 4),
        spring_stiffness=round(sp_stiff, 4),
        spring_damping=round(sp_damp, 4),
        distance_compliance=dist_comp,
        bending_compliance=bend_comp,
    )


# ── 카테고리 기반 폴백 ───────────────────────────────────────

_CATEGORY_FALLBACK: dict[str, str] = {
    "top": "cotton_jersey",
    "outer": "fleece",
    "bottom": "denim_light",
    "dress": "polyester",
    "accessory": "cotton_jersey",
}


# ── 공개 API ─────────────────────────────────────────────────


def resolve_fabric_physics(
    material: str | None,
    category: str = "top",
) -> FabricPhysicsParams:
    """의류의 material 텍스트와 카테고리로부터 물리 파라미터를 산출한다.

    우선순위:
      1. material 텍스트 파싱 → 주 소재/혼방 비율 기반 프리셋
      2. material이 없거나 파싱 실패 → 카테고리 기반 폴백
      3. 카테고리도 없으면 → DEFAULT_PRESET (면 저지)
    """
    if material:
        components = _parse_components(material)
        if components:
            return _blend_params(components)

    # 폴백: 카테고리 기반 기본 소재
    fallback_key = _CATEGORY_FALLBACK.get(category, "cotton_jersey")
    return FABRIC_PRESETS.get(fallback_key, DEFAULT_PRESET)


def to_dict(params: FabricPhysicsParams) -> dict:
    """FabricPhysicsParams를 직렬화 가능한 dict로 변환한다."""
    return {
        "fabric_key": params.fabric_key,
        "fabric_label": params.fabric_label,
        "density_kg_m2": params.density_kg_m2,
        "stretch_stiffness": params.stretch_stiffness,
        "bend_stiffness": params.bend_stiffness,
        "shear_stiffness": params.shear_stiffness,
        "damping": params.damping,
        "friction": params.friction,
        "spring_stiffness": params.spring_stiffness,
        "spring_damping": params.spring_damping,
        "distance_compliance": params.distance_compliance,
        "bending_compliance": params.bending_compliance,
    }
