#!/usr/bin/env python3
"""
GLB 검증 도구 (GA-02)

리깅된 의류 GLB의 품질을 자동 판정한다.

실행:
  python scripts/validate_glb.py <glb-path> [--type upper|lower|full]

검증 항목:
  1. SkinnedMesh >= 1 존재
  2. JOINTS_0 attribute 존재
  3. WEIGHTS_0 attribute 존재
  4. node.skin 연결됨
  5. garment type에 맞는 필수 본 존재 (mhr_bones_dump.json 기준)
  6. NaN/Inf vertex 없음
  7. meter 단위 스케일 (bounding box 0.1~3.0m)

의존성:
  pip install pygltflib numpy
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import pygltflib

# ─── 경로 ───────────────────────────────────────────────────────────
SCRIPT_DIR = Path(__file__).resolve().parent
BONES_JSON = SCRIPT_DIR / "mhr_bones_dump.json"

# ─── 의류 유형별 필수 본 (fallback — JSON 없을 때) ──────────────────
_FALLBACK_GARMENT_BONES: dict[str, list[str]] = {
    "upper": [
        "root", "c_spine0", "c_spine1", "c_spine2", "c_spine3", "c_neck",
        "l_clavicle", "l_uparm", "l_lowarm", "l_wrist_twist", "l_wrist",
        "r_clavicle", "r_uparm", "r_lowarm", "r_wrist_twist", "r_wrist",
    ],
    "lower": [
        "root", "c_spine0",
        "l_upleg", "l_lowleg", "l_foot",
        "r_upleg", "r_lowleg", "r_foot",
    ],
    "full": sorted(set([
        "root", "c_spine0", "c_spine1", "c_spine2", "c_spine3", "c_neck",
        "l_clavicle", "l_uparm", "l_lowarm", "l_wrist_twist", "l_wrist",
        "r_clavicle", "r_uparm", "r_lowarm", "r_wrist_twist", "r_wrist",
        "l_upleg", "l_lowleg", "l_foot",
        "r_upleg", "r_lowleg", "r_foot",
    ])),
}


def load_garment_bones() -> dict[str, list[str]]:
    """mhr_bones_dump.json에서 garment 필수 본 로드. 없으면 fallback."""
    if BONES_JSON.exists():
        data = json.loads(BONES_JSON.read_text(encoding="utf-8"))
        return data.get("garmentBones", _FALLBACK_GARMENT_BONES)
    return _FALLBACK_GARMENT_BONES


# ─── glTF 컴포넌트 타입 → struct 포맷 ──────────────────────────────
_COMPONENT_TYPE_MAP: dict[int, str] = {
    5120: "b",   # BYTE
    5121: "B",   # UNSIGNED_BYTE
    5122: "h",   # SHORT
    5123: "H",   # UNSIGNED_SHORT
    5125: "I",   # UNSIGNED_INT
    5126: "f",   # FLOAT
}

_TYPE_COUNT: dict[str, int] = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}


# ─── 검증 결과 ──────────────────────────────────────────────────────
@dataclass
class CheckResult:
    name: str
    passed: bool
    detail: str


@dataclass
class ValidationReport:
    file_path: str
    file_size_kb: float
    checks: list[CheckResult] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return all(c.passed for c in self.checks)

    @property
    def verdict(self) -> str:
        return "PASS" if self.passed else "REJECTED"

    def add(self, name: str, passed: bool, detail: str) -> None:
        self.checks.append(CheckResult(name=name, passed=passed, detail=detail))

    def print_report(self) -> None:
        w = max(len(c.name) for c in self.checks) + 2
        print(f"\n{'=' * 60}")
        print(f"  GLB Validation Report")
        print(f"{'=' * 60}")
        print(f"  File: {self.file_path}")
        print(f"  Size: {self.file_size_kb:.1f} KB")
        print(f"{'─' * 60}")

        for c in self.checks:
            icon = "PASS" if c.passed else "FAIL"
            print(f"  [{icon}] {c.name:<{w}} {c.detail}")

        print(f"{'─' * 60}")
        verdict_str = self.verdict
        print(f"  Verdict: {verdict_str}")
        if not self.passed:
            fails = [c for c in self.checks if not c.passed]
            print(f"  Failed checks: {len(fails)}")
            for f in fails:
                print(f"    - {f.name}: {f.detail}")
        print(f"{'=' * 60}\n")


# ─── 바이너리 데이터 읽기 ────────────────────────────────────────────

def read_accessor_data(
    gltf: pygltflib.GLTF2,
    accessor_idx: int,
    blob: bytes,
) -> np.ndarray:
    """accessor index로 바이너리 데이터를 numpy 배열로 읽는다."""
    accessor = gltf.accessors[accessor_idx]
    buffer_view = gltf.bufferViews[accessor.bufferView]

    fmt_char = _COMPONENT_TYPE_MAP.get(accessor.componentType, "f")
    count_per_elem = _TYPE_COUNT.get(accessor.type, 1)
    elem_size = struct.calcsize(fmt_char) * count_per_elem

    byte_stride = buffer_view.byteStride or elem_size
    offset = (buffer_view.byteOffset or 0) + (accessor.byteOffset or 0)

    result = []
    for i in range(accessor.count):
        start = offset + i * byte_stride
        values = struct.unpack_from(f"<{count_per_elem}{fmt_char}", blob, start)
        result.append(values)

    return np.array(result, dtype=np.float64 if fmt_char == "f" else np.int32)


# ─── 검증 함수들 ────────────────────────────────────────────────────

def check_skinned_mesh(gltf: pygltflib.GLTF2, report: ValidationReport) -> list[int]:
    """SkinnedMesh >= 1 존재 확인. skinned mesh의 node index 목록 반환."""
    skinned_nodes: list[int] = []
    for i, node in enumerate(gltf.nodes):
        if node.skin is not None and node.mesh is not None:
            skinned_nodes.append(i)

    if skinned_nodes:
        names = [gltf.nodes[n].name or f"node_{n}" for n in skinned_nodes]
        report.add(
            "SkinnedMesh",
            True,
            f"{len(skinned_nodes)}개 — {', '.join(names[:5])}",
        )
    else:
        report.add("SkinnedMesh", False, "SkinnedMesh 없음 (정적 메시)")

    return skinned_nodes


def check_joints_weights(
    gltf: pygltflib.GLTF2,
    skinned_nodes: list[int],
    report: ValidationReport,
) -> None:
    """JOINTS_0 / WEIGHTS_0 attribute 존재 확인."""
    has_joints = False
    has_weights = False
    joints_detail = []
    weights_detail = []

    for ni in skinned_nodes:
        mesh_idx = gltf.nodes[ni].mesh
        mesh = gltf.meshes[mesh_idx]
        node_name = gltf.nodes[ni].name or f"node_{ni}"

        for pi, prim in enumerate(mesh.primitives):
            attrs = prim.attributes
            if hasattr(attrs, "JOINTS_0") and attrs.JOINTS_0 is not None:
                has_joints = True
                joints_detail.append(f"{node_name}/prim{pi}")
            if hasattr(attrs, "WEIGHTS_0") and attrs.WEIGHTS_0 is not None:
                has_weights = True
                weights_detail.append(f"{node_name}/prim{pi}")

    if has_joints:
        report.add("JOINTS_0", True, f"{len(joints_detail)}개 primitive")
    else:
        report.add("JOINTS_0", False, "JOINTS_0 attribute 없음")

    if has_weights:
        report.add("WEIGHTS_0", True, f"{len(weights_detail)}개 primitive")
    else:
        report.add("WEIGHTS_0", False, "WEIGHTS_0 attribute 없음")


def check_node_skin(
    gltf: pygltflib.GLTF2,
    report: ValidationReport,
) -> int | None:
    """node.skin 연결 확인. 첫 번째 skin index 반환."""
    skin_indices: set[int] = set()
    for node in gltf.nodes:
        if node.skin is not None:
            skin_indices.add(node.skin)

    if skin_indices:
        report.add(
            "node.skin",
            True,
            f"skin {sorted(skin_indices)} 연결됨",
        )
        return min(skin_indices)
    else:
        report.add("node.skin", False, "node.skin 연결 없음")
        return None


def check_required_bones(
    gltf: pygltflib.GLTF2,
    skin_idx: int | None,
    garment_type: str,
    report: ValidationReport,
) -> None:
    """garment type에 맞는 필수 본 존재 확인."""
    garment_bones = load_garment_bones()
    required = garment_bones.get(garment_type, [])

    if skin_idx is None:
        report.add(
            "Required Bones",
            False,
            "skin 없어 본 검증 불가",
        )
        return

    skin = gltf.skins[skin_idx]
    joint_names: set[str] = set()
    for ji in skin.joints:
        name = gltf.nodes[ji].name
        if name:
            joint_names.add(name)

    missing = [b for b in required if b not in joint_names]

    if not missing:
        report.add(
            "Required Bones",
            True,
            f"{garment_type} — {len(required)}본 전체 존재 (skin joints {len(skin.joints)}개)",
        )
    else:
        report.add(
            "Required Bones",
            False,
            f"{garment_type} — 누락 {len(missing)}개: {', '.join(missing[:10])}",
        )


def check_nan_inf(
    gltf: pygltflib.GLTF2,
    blob: bytes | None,
    report: ValidationReport,
) -> None:
    """NaN/Inf vertex 없음 확인."""
    if blob is None:
        report.add("NaN/Inf", False, "바이너리 데이터 없음")
        return

    nan_count = 0
    inf_count = 0
    total_verts = 0

    for mesh in gltf.meshes:
        for prim in mesh.primitives:
            pos_idx = prim.attributes.POSITION
            if pos_idx is None:
                continue

            positions = read_accessor_data(gltf, pos_idx, blob)
            total_verts += len(positions)
            nan_count += int(np.isnan(positions).sum())
            inf_count += int(np.isinf(positions).sum())

    if nan_count == 0 and inf_count == 0:
        report.add("NaN/Inf", True, f"{total_verts:,} vertices 정상")
    else:
        report.add(
            "NaN/Inf",
            False,
            f"NaN={nan_count}, Inf={inf_count} (총 {total_verts:,} vertices)",
        )


def check_scale(
    gltf: pygltflib.GLTF2,
    blob: bytes | None,
    report: ValidationReport,
) -> None:
    """meter 단위 스케일 확인 (bounding box 0.1~3.0m)."""
    if blob is None:
        report.add("Scale", False, "바이너리 데이터 없음")
        return

    all_min = np.array([float("inf")] * 3)
    all_max = np.array([float("-inf")] * 3)
    found = False

    for mesh in gltf.meshes:
        for prim in mesh.primitives:
            pos_idx = prim.attributes.POSITION
            if pos_idx is None:
                continue

            accessor = gltf.accessors[pos_idx]

            # accessor min/max가 있으면 바로 사용 (더 빠름)
            if accessor.min is not None and accessor.max is not None:
                pmin = np.array(accessor.min[:3])
                pmax = np.array(accessor.max[:3])
            else:
                positions = read_accessor_data(gltf, pos_idx, blob)
                pmin = positions.min(axis=0)[:3]
                pmax = positions.max(axis=0)[:3]

            all_min = np.minimum(all_min, pmin)
            all_max = np.maximum(all_max, pmax)
            found = True

    if not found:
        report.add("Scale", False, "POSITION 데이터 없음")
        return

    bbox_size = all_max - all_min
    max_dim = float(bbox_size.max())

    # meter 단위: 의류는 보통 0.1m(10cm) ~ 3.0m
    if 0.1 <= max_dim <= 3.0:
        report.add(
            "Scale",
            True,
            f"bbox {bbox_size[0]:.3f} x {bbox_size[1]:.3f} x {bbox_size[2]:.3f}m (max={max_dim:.3f}m)",
        )
    else:
        report.add(
            "Scale",
            False,
            f"bbox max={max_dim:.3f}m — 범위 밖 (0.1~3.0m). "
            f"bbox {bbox_size[0]:.3f} x {bbox_size[1]:.3f} x {bbox_size[2]:.3f}m",
        )


# ─── 메인 검증 ──────────────────────────────────────────────────────

def validate_glb(glb_path: Path, garment_type: str = "upper") -> ValidationReport:
    """GLB 파일을 로드하고 전체 검증을 수행한다."""
    file_size_kb = glb_path.stat().st_size / 1024
    report = ValidationReport(
        file_path=str(glb_path),
        file_size_kb=file_size_kb,
    )

    # GLB 로드
    try:
        gltf = pygltflib.GLTF2().load(str(glb_path))
    except Exception as e:
        report.add("Load", False, f"GLB 로드 실패: {e}")
        return report

    report.add("Load", True, f"meshes={len(gltf.meshes)}, nodes={len(gltf.nodes)}")

    # 바이너리 blob
    blob: bytes | None = None
    if hasattr(gltf, "_glb_data") and gltf._glb_data:
        blob = gltf._glb_data
    elif gltf.buffers and gltf.buffers[0].uri is None:
        # GLB embedded buffer — pygltflib stores it differently
        try:
            blob = gltf.binary_blob()
        except Exception:
            blob = None

    # 1. SkinnedMesh
    skinned_nodes = check_skinned_mesh(gltf, report)

    # 2. JOINTS_0 / WEIGHTS_0
    check_joints_weights(gltf, skinned_nodes, report)

    # 3. node.skin 연결
    skin_idx = check_node_skin(gltf, report)

    # 4. 필수 본
    check_required_bones(gltf, skin_idx, garment_type, report)

    # 5. NaN/Inf
    check_nan_inf(gltf, blob, report)

    # 6. 스케일
    check_scale(gltf, blob, report)

    return report


# ─── CLI ─────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(
        description="GLB 검증 도구 — 리깅된 의류 GLB 품질 자동 판정",
    )
    parser.add_argument("glb_path", help="검증할 GLB 파일 경로")
    parser.add_argument(
        "--type",
        choices=["upper", "lower", "full"],
        default="upper",
        help="의류 유형 (기본: upper)",
    )
    args = parser.parse_args()

    glb_file = Path(args.glb_path)
    if not glb_file.exists():
        print(f"[ERROR] 파일 없음: {glb_file}", file=sys.stderr)
        sys.exit(1)

    report = validate_glb(glb_file, args.type)
    report.print_report()

    sys.exit(0 if report.passed else 1)


if __name__ == "__main__":
    main()
