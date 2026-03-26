"""GLB 구조를 최소 비용으로 검사하는 유틸리티를 제공한다."""

from __future__ import annotations

import json
import struct
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_GLB_MAGIC = b"glTF"
_GLB_HEADER = struct.Struct("<4sII")
_GLB_CHUNK_HEADER = struct.Struct("<I4s")
_JSON_CHUNK_TYPE = b"JSON"


@dataclass(frozen=True)
class GlbRiggingSummary:
    """GLB 내부 스키닝 구조 요약 정보이다."""

    mesh_count: int
    node_count: int
    skin_count: int
    skinned_node_count: int
    skinned_primitive_count: int
    joint_count: int
    extensions_used: tuple[str, ...]

    @property
    def has_embedded_skinning(self) -> bool:
        """런타임에서 그대로 사용할 수 있는 스키닝 정보가 있는지 반환한다."""
        return (
            self.skin_count > 0
            and self.skinned_node_count > 0
            and self.skinned_primitive_count > 0
            and self.joint_count > 0
        )


def _expect_mapping(value: Any, field_name: str) -> dict[str, Any]:
    """JSON 필드가 object인지 검증하고 반환한다."""
    if not isinstance(value, dict):
        raise ValueError(f"GLB JSON의 '{field_name}' 필드 형식이 올바르지 않습니다.")
    return value


def _expect_list(value: Any, field_name: str) -> list[Any]:
    """JSON 필드가 array인지 검증하고 반환한다."""
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError(f"GLB JSON의 '{field_name}' 필드 형식이 올바르지 않습니다.")
    return value


def read_glb_json(data: bytes) -> dict[str, Any]:
    """GLB 바이트에서 JSON chunk만 읽어 반환한다."""
    minimum_size = _GLB_HEADER.size + _GLB_CHUNK_HEADER.size
    if len(data) < minimum_size:
        raise ValueError("GLB 파일이 너무 짧아 JSON chunk를 읽을 수 없습니다.")

    magic, version, total_length = _GLB_HEADER.unpack_from(data, 0)
    if magic != _GLB_MAGIC:
        raise ValueError("GLB 매직 바이트가 올바르지 않습니다.")
    if version != 2:
        raise ValueError(f"지원하지 않는 GLB 버전입니다: {version}")
    if total_length > len(data):
        raise ValueError("GLB 길이 헤더가 실제 파일 크기보다 큽니다.")

    json_length, chunk_type = _GLB_CHUNK_HEADER.unpack_from(data, _GLB_HEADER.size)
    if chunk_type != _JSON_CHUNK_TYPE:
        raise ValueError("GLB 첫 번째 chunk가 JSON이 아닙니다.")

    chunk_start = _GLB_HEADER.size + _GLB_CHUNK_HEADER.size
    chunk_end = chunk_start + json_length
    if chunk_end > len(data):
        raise ValueError("GLB JSON chunk 길이가 파일 크기를 초과합니다.")

    try:
        document = json.loads(data[chunk_start:chunk_end].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError("GLB JSON chunk를 해석할 수 없습니다.") from error

    return _expect_mapping(document, "root")


def summarize_glb_rigging(data: bytes) -> GlbRiggingSummary:
    """GLB 내부 스키닝 구조를 요약한다."""
    document = read_glb_json(data)
    meshes = _expect_list(document.get("meshes"), "meshes")
    nodes = _expect_list(document.get("nodes"), "nodes")
    skins = _expect_list(document.get("skins"), "skins")
    extensions_used = tuple(
        value
        for value in _expect_list(document.get("extensionsUsed"), "extensionsUsed")
        if isinstance(value, str)
    )

    skinned_node_count = 0
    skinned_primitive_count = 0
    joint_count = 0

    for skin in skins:
        skin_mapping = _expect_mapping(skin, "skins[]")
        joints = _expect_list(skin_mapping.get("joints"), "skins[].joints")
        joint_count = max(joint_count, len(joints))

    for node in nodes:
        node_mapping = _expect_mapping(node, "nodes[]")
        mesh_index = node_mapping.get("mesh")
        skin_index = node_mapping.get("skin")
        if not isinstance(mesh_index, int) or not isinstance(skin_index, int):
            continue
        if mesh_index < 0 or mesh_index >= len(meshes):
            continue
        if skin_index < 0 or skin_index >= len(skins):
            continue

        skinned_node_count += 1
        mesh = _expect_mapping(meshes[mesh_index], "meshes[]")
        primitives = _expect_list(mesh.get("primitives"), "meshes[].primitives")
        for primitive in primitives:
            primitive_mapping = _expect_mapping(primitive, "meshes[].primitives[]")
            attributes = _expect_mapping(
                primitive_mapping.get("attributes", {}),
                "meshes[].primitives[].attributes",
            )
            if "JOINTS_0" in attributes and "WEIGHTS_0" in attributes:
                skinned_primitive_count += 1

    return GlbRiggingSummary(
        mesh_count=len(meshes),
        node_count=len(nodes),
        skin_count=len(skins),
        skinned_node_count=skinned_node_count,
        skinned_primitive_count=skinned_primitive_count,
        joint_count=joint_count,
        extensions_used=extensions_used,
    )


def summarize_glb_rigging_from_path(path: Path) -> GlbRiggingSummary:
    """파일 경로에서 GLB를 읽어 스키닝 구조를 요약한다."""
    return summarize_glb_rigging(path.read_bytes())


# ── Validators ────────────────────────────────────────────────


def validate_rigged_glb(path: Path) -> GlbRiggingSummary:
    """리깅된 GLB의 semantic 무결성을 검증한다.

    Raises:
        RuntimeError: skins, JOINTS_0, WEIGHTS_0가 없는 경우.
    """
    summary = summarize_glb_rigging_from_path(path)
    if not summary.has_embedded_skinning:
        raise RuntimeError(
            f"Rigged GLB에 유효한 스키닝이 없습니다: "
            f"skins={summary.skin_count}, joints={summary.joint_count}, "
            f"skinned_prims={summary.skinned_primitive_count} — {path}"
        )
    return summary


def has_vertex_color_alpha(path: Path) -> bool:
    """GLB에 COLOR_0 attribute가 있는지 확인한다."""
    document = read_glb_json(path.read_bytes())
    for mesh in _expect_list(document.get("meshes"), "meshes"):
        mesh_m = _expect_mapping(mesh, "meshes[]")
        for prim in _expect_list(mesh_m.get("primitives"), "meshes[].primitives"):
            prim_m = _expect_mapping(prim, "meshes[].primitives[]")
            attrs = _expect_mapping(
                prim_m.get("attributes", {}), "meshes[].primitives[].attributes"
            )
            if "COLOR_0" in attrs:
                return True
    return False


def validate_masked_rigged_glb(path: Path) -> GlbRiggingSummary:
    """마스킹된 리깅 GLB의 semantic 무결성을 검증한다.

    rigged + COLOR_0 존재를 확인한다.

    Raises:
        RuntimeError: 유효하지 않은 경우.
    """
    summary = validate_rigged_glb(path)
    if not has_vertex_color_alpha(path):
        raise RuntimeError(f"Masked GLB에 COLOR_0 vertex alpha가 없습니다: {path}")
    return summary
