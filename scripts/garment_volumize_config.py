"""
의류 입체화 계약 (Garment Volumization Contract)

V-00: 단위 정책, 앵커 스키마, 실측 고정값, template ratio, silhouette profile
모든 입체화 Phase(V-01~V-12)의 입력/출력/검증 기준을 이 파일 하나에서 정의한다.

사용법:
  1) Blender 스크립트에서: exec(open("garment_volumize_config.py").read())
  2) CLI 테스트: python scripts/garment_volumize_config.py [--export-anchors <blend-path>]
  3) import:    from garment_volumize_config import CONFIG, cm_to_m, m_to_cm

의존성 (Blender 외):
  pip install numpy   (export 시만)
"""

from __future__ import annotations

import json
import math
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

# ─── 단위 정책 (Unit Policy) ──────────────────────────────────
#
#  Blender 내부  : 1 unit = 1 m (Blender 기본값)
#  config 정의   : cm 단위로 작성 (사람이 읽기 편함)
#  변환 진입점   : cm_to_m() / m_to_cm() **이 두 함수만** 사용
#  리포트 출력   : cm 단위 강제
#  impossibility : cm 기준
#
#  ★ 절대 m/cm 혼용 금지. 변환은 이 파일의 함수에서만 수행한다. ★
# ──────────────────────────────────────────────────────────────


def cm_to_m(cm: float) -> float:
    """cm → m 변환. 모든 스크립트는 이 함수만 사용한다."""
    return cm / 100.0


def m_to_cm(m: float) -> float:
    """m → cm 변환. 리포트 출력 전용."""
    return m * 100.0


# ─── 앵커 스키마 (Anchor Schema) ──────────────────────────────
#
# 앵커 = 실측 기준점. Blender Named Empty (Empty_Arrow)로 저장.
# 명명 규칙: ANC_<name>
# 보조 출력: anchor_positions.json (검증 스크립트용)
# ──────────────────────────────────────────────────────────────

ANCHOR_NAMES: list[str] = [
    "ANC_hps",             # High Point of Shoulder (목-어깨 기준점)
    "ANC_shoulder_L",      # 왼쪽 어깨 seam 끝
    "ANC_shoulder_R",      # 오른쪽 어깨 seam 끝
    "ANC_hem_center",      # 밑단 중심 (front/back 평균)
    "ANC_cuff_L",          # 왼쪽 소매 끝 중심
    "ANC_cuff_R",          # 오른쪽 소매 끝 중심
    "ANC_armhole_L",       # 왼쪽 겨드랑이 하단
    "ANC_armhole_R",       # 오른쪽 겨드랑이 하단
]

# ─── Seam Landmark 정의 ──────────────────────────────────────
#
# arc-length 재배치 시 순서 기준점. ring 위의 고정 참조 위치.
# 명명 규칙: SL_<name>
# ──────────────────────────────────────────────────────────────

SEAM_LANDMARK_NAMES: list[str] = [
    "SL_center_front",     # 앞판 중심선
    "SL_center_back",      # 뒷판 중심선
    "SL_side_seam_L",      # 왼쪽 옆선
    "SL_side_seam_R",      # 오른쪽 옆선
]


# ─── Torso Ring 정의 ─────────────────────────────────────────

@dataclass(frozen=True)
class TorsoRingDef:
    """torso ring 위치 결정 규칙."""
    ring_id: str
    label: str
    z_rule: str          # 높이 결정 규칙 (blender_proxy_cage.py에서 평가)

TORSO_RINGS: list[TorsoRingDef] = [
    TorsoRingDef("R0", "neck_base",      "ANC_hps.z - cm_to_m(2)"),
    TorsoRingDef("R1", "armhole_bottom",  "mean(ANC_armhole_L.z, ANC_armhole_R.z)"),
    TorsoRingDef("R2", "chest",           "R1.z - cm_to_m(5)"),
    TorsoRingDef("R3", "waist",           "(R2.z + R5.z) / 2"),
    TorsoRingDef("R4", "low_torso",       "R5.z + cm_to_m(7)"),
    TorsoRingDef("R5", "hem",             "ANC_hem_center.z + cm_to_m(1)"),
]

# ─── Sleeve Ring 정의 ────────────────────────────────────────

@dataclass(frozen=True)
class SleeveRingDef:
    """sleeve ring 위치 결정 규칙."""
    ring_id: str
    label: str
    position_rule: str   # arm axis 거리 비율 기반

SLEEVE_RINGS: list[SleeveRingDef] = [
    SleeveRingDef("S0", "armhole_seam",  "torso R1 경계 공유"),
    SleeveRingDef("S1", "bicep",         "arm_axis 20%"),
    SleeveRingDef("S2", "elbow",         "arm_axis 50%"),
    SleeveRingDef("S3", "forearm",       "arm_axis 75%"),
    SleeveRingDef("S4", "cuff",          "ANC_cuff 기준"),
]


# ─── Cage Topology 상수 ──────────────────────────────────────

TORSO_VERTS_PER_RING: int = 32   # 8분할 × 4사분면
SLEEVE_VERTS_PER_RING: int = 16  # 원형 균등 분포
TORSO_RING_COUNT: int = 6        # R0~R5
SLEEVE_RING_COUNT: int = 5       # S0~S4


# ─── Template Aspect Ratio ───────────────────────────────────
#
# solver가 P(a,b) = P_target을 풀 때 해를 유일하게 결정하기 위한
# ring별 목표 비율: a = ratio × b (a=반너비, b=반깊이)
# 카테고리: 맨투맨/티셔츠
# ──────────────────────────────────────────────────────────────

TEMPLATE_RATIO: dict[str, float] = {
    "R0_neck_base":      1.8,    # 목 = 좌우 넓고 앞뒤 좁음
    "R1_armhole_bottom": 1.4,    # 겨드랑이 = 약간 넓적
    "R2_chest":          1.3,    # 가슴 = 약간 넓적 (맨투맨)
    "R3_waist":          1.2,    # 허리 = 거의 원형
    "R4_low_torso":      1.15,   # 밑단 위
    "R5_hem":            1.2,    # 밑단 = 약간 넓적
}


# ─── Silhouette Profiles (착용 여유) ─────────────────────────
#
# ★ fit_type이 아닌 silhouette_profile — size-first 원칙 유지 ★
# 단위: mm (config 가독성). 스크립트 내부에서 mm → m 변환.
# ──────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class SilhouetteProfile:
    """body 표면에서 garment까지의 최소 여유."""
    side_mm: float
    front_back_mm: float
    sleeve_mm: float

    def side_m(self) -> float:
        return self.side_mm / 1000.0

    def front_back_m(self) -> float:
        return self.front_back_mm / 1000.0

    def sleeve_m(self) -> float:
        return self.sleeve_mm / 1000.0

SILHOUETTE_PROFILES: dict[str, SilhouetteProfile] = {
    "standard": SilhouetteProfile(side_mm=8,  front_back_mm=10, sleeve_mm=6),
    "fitted":   SilhouetteProfile(side_mm=4,  front_back_mm=6,  sleeve_mm=4),
    "relaxed":  SilhouetteProfile(side_mm=15, front_back_mm=18, sleeve_mm=10),
}

DEFAULT_SILHOUETTE_PROFILE: str = "standard"


# ─── 고정값 (실측 보존 대상) ─────────────────────────────────
#
# 입체화 후에도 이 값들은 오차 범위 이내여야 한다.
# 단위: cm (config). 검증 시 cm 기준.
# ──────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class GarmentSpec:
    """의류 1벌의 실측 규격 (cm 단위)."""
    shoulder_width_cm: float       # ANC_shoulder_L ↔ ANC_shoulder_R 거리
    total_length_cm: float         # ANC_hps → ANC_hem_center path
    sleeve_length_cm: float        # ANC_shoulder → ANC_cuff path
    chest_flat_equiv_cm: float     # R2 slice perimeter / 2
    hem_flat_equiv_cm: float       # R5 slice perimeter / 2

    def to_dict(self) -> dict[str, float]:
        return asdict(self)


# 사이즈 L 맨투맨 기준 (garment_L.glb 실측 예정)
# ★ 아래 값은 Blender에서 실측 후 확정한다.
#   지금은 일반적인 L사이즈 맨투맨 기준으로 초기값 설정.
GARMENT_SPEC_L = GarmentSpec(
    shoulder_width_cm=50.0,
    total_length_cm=70.0,
    sleeve_length_cm=62.0,
    chest_flat_equiv_cm=57.0,
    hem_flat_equiv_cm=53.0,
)


# ─── 허용 오차 ───────────────────────────────────────────────

@dataclass(frozen=True)
class ToleranceSpec:
    """5-metric 검증 허용 오차 (cm)."""
    shoulder_width_cm: float = 0.5
    total_length_cm: float = 0.5
    sleeve_length_cm: float = 0.5
    chest_flat_equiv_cm: float = 1.0
    hem_flat_equiv_cm: float = 1.0

TOLERANCE = ToleranceSpec()


# ─── Soft Check 기준 ─────────────────────────────────────────

SOFT_ARMHOLE_CONTINUITY_CM: float = 0.5   # torso↔sleeve 경계 vertex 최대 거리
SOFT_NECK_GAP_RATIO: float = 2.0          # 목 ring vertex 간격 편차 < 평균 × 이 배수


# ─── Clearance 기준 ──────────────────────────────────────────

CLEARANCE_MIN_CM: float = 0.3             # body → garment inner surface 최소 거리
CLEARANCE_VERY_TIGHT_CM: float = 0.3      # 이 이하면 very tight
CLEARANCE_VERY_TIGHT_MAX_PCT: float = 5.0 # very tight vertex 비율 상한 (%)


# ─── Solidify 설정 ───────────────────────────────────────────

SOLIDIFY_THICKNESS_MM: float = 1.5        # 의류 두께 (mm)
SOLIDIFY_OFFSET: float = -1.0             # inward offset


# ─── Smoothing 설정 ──────────────────────────────────────────

CORRECTIVE_SMOOTH_FACTOR: float = 0.4     # Corrective Smooth factor (0.3~0.5)
CORRECTIVE_SMOOTH_ITERATIONS: int = 6     # iteration (5~8)


# ─── 앵커 측정 재현성 ────────────────────────────────────────

ANCHOR_REPRODUCIBILITY_CM: float = 0.2    # 동일 파일 재측정 편차 상한


# ─── Ring 탐색 허용 범위 ─────────────────────────────────────

RING_Z_TOLERANCE_CM: float = 1.0          # Z 높이 ± tolerance에서 vertex 샘플링


# ─── Ellipse 유틸리티 ────────────────────────────────────────

def ellipse_perimeter_ramanujan(a: float, b: float) -> float:
    """Ramanujan 근사로 타원 둘레 계산.

    P ≈ π [ 3(a+b) - √((3a+b)(a+3b)) ]

    Args:
        a: 반장축 (m 단위)
        b: 반단축 (m 단위)

    Returns:
        둘레 (m 단위)
    """
    h = ((a - b) / (a + b)) ** 2 if (a + b) > 0 else 0.0
    return math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))


def flat_equiv_from_perimeter(perimeter_m: float) -> float:
    """3D 단면 둘레 → flat equivalent (cm).

    flat_equiv = perimeter / 2 (반으로 접은 것)
    """
    return m_to_cm(perimeter_m / 2.0)


# ─── Anchor Export ───────────────────────────────────────────

def get_anchor_positions_from_blender() -> dict[str, dict[str, float]]:
    """Blender 씬에서 ANC_* Empty 위치를 추출한다.

    Returns:
        {"ANC_hps": {"x": 0.0, "y": 0.0, "z": 1.45}, ...}
        좌표는 m 단위 (Blender 내부 단위 그대로).
    """
    try:
        import bpy  # type: ignore[import-not-found]
    except ImportError:
        raise RuntimeError("이 함수는 Blender 내부에서만 호출할 수 있습니다.")

    result: dict[str, dict[str, float]] = {}
    for name in ANCHOR_NAMES:
        obj = bpy.data.objects.get(name)
        if obj is None:
            print(f"  [WARN] 앵커 '{name}' 없음 — 건너뜀")
            continue
        loc = obj.matrix_world.translation
        result[name] = {"x": round(loc.x, 6), "y": round(loc.y, 6), "z": round(loc.z, 6)}

    return result


def get_seam_landmark_positions_from_blender() -> dict[str, dict[str, float]]:
    """Blender 씬에서 SL_* Empty 위치를 추출한다."""
    try:
        import bpy  # type: ignore[import-not-found]
    except ImportError:
        raise RuntimeError("이 함수는 Blender 내부에서만 호출할 수 있습니다.")

    result: dict[str, dict[str, float]] = {}
    for name in SEAM_LANDMARK_NAMES:
        obj = bpy.data.objects.get(name)
        if obj is None:
            print(f"  [WARN] 시임랜드마크 '{name}' 없음 — 건너뜀")
            continue
        loc = obj.matrix_world.translation
        result[name] = {"x": round(loc.x, 6), "y": round(loc.y, 6), "z": round(loc.z, 6)}

    return result


def export_anchor_json(output_path: str | Path | None = None) -> Path:
    """앵커 + seam landmark 위치를 JSON으로 export.

    Blender 내부에서 호출. 결과는 anchor_positions.json으로 저장.

    Args:
        output_path: 저장 경로. None이면 scripts/ 디렉터리.

    Returns:
        저장된 파일 경로.
    """
    if output_path is None:
        output_path = Path(__file__).resolve().parent / "anchor_positions.json"
    else:
        output_path = Path(output_path)

    anchors = get_anchor_positions_from_blender()
    seams = get_seam_landmark_positions_from_blender()

    data = {
        "unit": "m",
        "coordinate_system": "blender_world",
        "anchors": anchors,
        "seam_landmarks": seams,
    }

    output_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n  [OK] 앵커 JSON 저장: {output_path}")
    print(f"       앵커 {len(anchors)}개, 시임랜드마크 {len(seams)}개")
    return output_path


# ─── 통합 CONFIG dict ────────────────────────────────────────

CONFIG: dict[str, Any] = {
    # 단위
    "unit_internal": "m",
    "unit_config": "cm",
    "unit_report": "cm",

    # 앵커
    "anchor_names": ANCHOR_NAMES,
    "seam_landmark_names": SEAM_LANDMARK_NAMES,

    # cage topology
    "torso_verts_per_ring": TORSO_VERTS_PER_RING,
    "sleeve_verts_per_ring": SLEEVE_VERTS_PER_RING,
    "torso_ring_count": TORSO_RING_COUNT,
    "sleeve_ring_count": SLEEVE_RING_COUNT,

    # solver
    "template_ratio": TEMPLATE_RATIO,
    "silhouette_profiles": {
        k: asdict(v) for k, v in SILHOUETTE_PROFILES.items()
    },
    "default_silhouette_profile": DEFAULT_SILHOUETTE_PROFILE,

    # 고정값
    "garment_spec_L": GARMENT_SPEC_L.to_dict(),
    "tolerance": asdict(TOLERANCE),

    # soft check
    "soft_armhole_continuity_cm": SOFT_ARMHOLE_CONTINUITY_CM,
    "soft_neck_gap_ratio": SOFT_NECK_GAP_RATIO,

    # clearance
    "clearance_min_cm": CLEARANCE_MIN_CM,
    "clearance_very_tight_cm": CLEARANCE_VERY_TIGHT_CM,
    "clearance_very_tight_max_pct": CLEARANCE_VERY_TIGHT_MAX_PCT,

    # solidify
    "solidify_thickness_mm": SOLIDIFY_THICKNESS_MM,
    "solidify_offset": SOLIDIFY_OFFSET,

    # smoothing
    "corrective_smooth_factor": CORRECTIVE_SMOOTH_FACTOR,
    "corrective_smooth_iterations": CORRECTIVE_SMOOTH_ITERATIONS,

    # 재현성
    "anchor_reproducibility_cm": ANCHOR_REPRODUCIBILITY_CM,

    # ring 탐색
    "ring_z_tolerance_cm": RING_Z_TOLERANCE_CM,
}


# ─── Self-test / CLI ─────────────────────────────────────────

def _print_config_summary() -> None:
    """config 요약 출력 (검증용)."""
    print("\n" + "=" * 60)
    print("  Garment Volumize Config — V-00 계약 확정")
    print("=" * 60)

    print("\n[단위 정책]")
    print(f"  내부: {CONFIG['unit_internal']}")
    print(f"  설정: {CONFIG['unit_config']}")
    print(f"  리포트: {CONFIG['unit_report']}")
    print(f"  cm_to_m(100) = {cm_to_m(100):.4f}")
    print(f"  m_to_cm(1.5) = {m_to_cm(1.5):.2f}")

    print("\n[앵커 스키마]")
    for name in ANCHOR_NAMES:
        print(f"  {name}")
    print(f"  총 {len(ANCHOR_NAMES)}개")

    print("\n[Seam Landmarks]")
    for name in SEAM_LANDMARK_NAMES:
        print(f"  {name}")
    print(f"  총 {len(SEAM_LANDMARK_NAMES)}개")

    print("\n[Torso Rings]")
    for r in TORSO_RINGS:
        print(f"  {r.ring_id} ({r.label}): {r.z_rule}")

    print("\n[Sleeve Rings]")
    for r in SLEEVE_RINGS:
        print(f"  {r.ring_id} ({r.label}): {r.position_rule}")

    print("\n[Cage Topology]")
    print(f"  Torso: {TORSO_RING_COUNT} rings × {TORSO_VERTS_PER_RING} verts = {TORSO_RING_COUNT * TORSO_VERTS_PER_RING} verts")
    print(f"  Sleeve: {SLEEVE_RING_COUNT} rings × {SLEEVE_VERTS_PER_RING} verts = {SLEEVE_RING_COUNT * SLEEVE_VERTS_PER_RING} verts (×2 좌우)")
    total = TORSO_RING_COUNT * TORSO_VERTS_PER_RING + 2 * SLEEVE_RING_COUNT * SLEEVE_VERTS_PER_RING
    print(f"  Total cage verts: {total}")

    print("\n[Template Ratio]")
    for ring_id, ratio in TEMPLATE_RATIO.items():
        print(f"  {ring_id}: a/b = {ratio:.2f}")

    print("\n[Silhouette Profiles]")
    for name, prof in SILHOUETTE_PROFILES.items():
        marker = " (default)" if name == DEFAULT_SILHOUETTE_PROFILE else ""
        print(f"  {name}{marker}: side={prof.side_mm}mm, f/b={prof.front_back_mm}mm, sleeve={prof.sleeve_mm}mm")

    print("\n[고정값 — Size L 맨투맨]")
    spec = GARMENT_SPEC_L
    tol = TOLERANCE
    print(f"  shoulder_width:     {spec.shoulder_width_cm:6.1f} cm  (±{tol.shoulder_width_cm})")
    print(f"  total_length:       {spec.total_length_cm:6.1f} cm  (±{tol.total_length_cm})")
    print(f"  sleeve_length:      {spec.sleeve_length_cm:6.1f} cm  (±{tol.sleeve_length_cm})")
    print(f"  chest_flat_equiv:   {spec.chest_flat_equiv_cm:6.1f} cm  (±{tol.chest_flat_equiv_cm})")
    print(f"  hem_flat_equiv:     {spec.hem_flat_equiv_cm:6.1f} cm  (±{tol.hem_flat_equiv_cm})")

    print("\n[Ellipse 검증]")
    a, b = cm_to_m(28.5), cm_to_m(21.9)  # 가슴 반너비/반깊이 예시
    p = ellipse_perimeter_ramanujan(a, b)
    fe = flat_equiv_from_perimeter(p)
    print(f"  예시: a={m_to_cm(a):.1f}cm, b={m_to_cm(b):.1f}cm")
    print(f"  Ramanujan 둘레: {m_to_cm(p):.2f}cm")
    print(f"  flat_equiv: {fe:.2f}cm")

    print("\n[Clearance]")
    print(f"  min: {CLEARANCE_MIN_CM}cm, very_tight: <{CLEARANCE_VERY_TIGHT_CM}cm (<{CLEARANCE_VERY_TIGHT_MAX_PCT}%)")

    print("\n" + "=" * 60)
    print("  V-00 계약 검증 완료 ✓")
    print("=" * 60)


def _run_self_test() -> bool:
    """계약 내부 일관성 self-test."""
    errors: list[str] = []

    # 앵커 8개 확인
    if len(ANCHOR_NAMES) != 8:
        errors.append(f"앵커 개수 {len(ANCHOR_NAMES)} ≠ 8")

    # seam landmark 4개 확인
    if len(SEAM_LANDMARK_NAMES) != 4:
        errors.append(f"시임랜드마크 개수 {len(SEAM_LANDMARK_NAMES)} ≠ 4")

    # torso ring 6개 확인
    if len(TORSO_RINGS) != TORSO_RING_COUNT:
        errors.append(f"torso ring {len(TORSO_RINGS)} ≠ {TORSO_RING_COUNT}")

    # sleeve ring 5개 확인
    if len(SLEEVE_RINGS) != SLEEVE_RING_COUNT:
        errors.append(f"sleeve ring {len(SLEEVE_RINGS)} ≠ {SLEEVE_RING_COUNT}")

    # template ratio key와 torso ring 매칭 확인
    expected_ratio_keys = {f"{r.ring_id}_{r.label}" for r in TORSO_RINGS}
    actual_ratio_keys = set(TEMPLATE_RATIO.keys())
    if expected_ratio_keys != actual_ratio_keys:
        errors.append(f"ratio key 불일치: 기대={expected_ratio_keys}, 실제={actual_ratio_keys}")

    # ratio 값 범위 확인 (1.0 ~ 3.0)
    for k, v in TEMPLATE_RATIO.items():
        if not (1.0 <= v <= 3.0):
            errors.append(f"ratio {k}={v} 범위 초과 (1.0~3.0)")

    # silhouette profile 값 양수 확인
    for pname, prof in SILHOUETTE_PROFILES.items():
        for attr in ("side_mm", "front_back_mm", "sleeve_mm"):
            val = getattr(prof, attr)
            if val <= 0:
                errors.append(f"profile {pname}.{attr}={val} <= 0")

    # 단위 변환 왕복 확인
    test_cm = 65.0
    if abs(m_to_cm(cm_to_m(test_cm)) - test_cm) > 1e-10:
        errors.append("단위 변환 왕복 오차")

    # Ramanujan: 원(a==b)이면 둘레 = 2πr
    r = 0.1  # 10cm 반지름
    p_circle = ellipse_perimeter_ramanujan(r, r)
    p_expected = 2 * math.pi * r
    if abs(p_circle - p_expected) / p_expected > 0.001:
        errors.append(f"Ramanujan 원 검증 실패: {p_circle:.6f} vs {p_expected:.6f}")

    # 고정값 양수 확인
    spec = GARMENT_SPEC_L
    for fname in ("shoulder_width_cm", "total_length_cm", "sleeve_length_cm",
                   "chest_flat_equiv_cm", "hem_flat_equiv_cm"):
        if getattr(spec, fname) <= 0:
            errors.append(f"spec.{fname} <= 0")

    if errors:
        print("\n[FAIL] self-test 실패:")
        for e in errors:
            print(f"  ✗ {e}")
        return False
    else:
        print("\n[PASS] self-test 전항 통과")
        return True


# ─── Blender 앵커 생성 헬퍼 ──────────────────────────────────

def create_anchors_in_blender() -> None:
    """Blender 씬에 ANC_* + SL_* Empty를 생성한다.

    이미 존재하면 건너뜀. 위치는 (0,0,0) — 수동 배치 필요.
    """
    try:
        import bpy  # type: ignore[import-not-found]
    except ImportError:
        raise RuntimeError("이 함수는 Blender 내부에서만 호출할 수 있습니다.")

    all_names = ANCHOR_NAMES + SEAM_LANDMARK_NAMES
    created = 0
    for name in all_names:
        if bpy.data.objects.get(name):
            print(f"  [SKIP] '{name}' 이미 존재")
            continue
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = 'SINGLE_ARROW'
        empty.empty_display_size = 0.02  # 2cm 화살표
        bpy.context.collection.objects.link(empty)
        created += 1
        print(f"  [OK] '{name}' 생성")

    print(f"\n  앵커/시임랜드마크 생성 완료: {created}개 신규, {len(all_names) - created}개 기존")


# ─── CLI entrypoint ──────────────────────────────────────────

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="V-00 Garment Volumize Config — 계약 확정")
    parser.add_argument("--self-test", action="store_true", help="내부 일관성 self-test 실행")
    parser.add_argument("--summary", action="store_true", help="config 요약 출력")
    parser.add_argument("--export-json", type=str, default=None,
                        help="CONFIG dict를 JSON으로 export (경로 지정)")

    args = parser.parse_args()

    if args.self_test or (not args.summary and not args.export_json):
        ok = _run_self_test()
        if not ok:
            sys.exit(1)

    if args.summary or (not args.self_test and not args.export_json):
        _print_config_summary()

    if args.export_json:
        out = Path(args.export_json)
        out.write_text(json.dumps(CONFIG, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\n  CONFIG JSON 저장: {out}")
