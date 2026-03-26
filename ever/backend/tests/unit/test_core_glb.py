"""core/glb.py GLB 검증 유틸리티 단위 테스트이다."""

from __future__ import annotations

import json
import struct
from pathlib import Path

import pytest

from app.core.glb import (
    GlbRiggingSummary,
    has_vertex_color_alpha,
    read_glb_json,
    summarize_glb_rigging,
    validate_masked_rigged_glb,
    validate_rigged_glb,
)


def _make_glb(gltf_dict: dict) -> bytes:
    """테스트용 최소 GLB 바이너리를 생성한다."""
    json_bytes = json.dumps(gltf_dict).encode("utf-8")
    # Pad to 4 bytes
    while len(json_bytes) % 4:
        json_bytes += b" "
    json_chunk = struct.pack("<I4s", len(json_bytes), b"JSON") + json_bytes
    header = struct.pack("<4sII", b"glTF", 2, 12 + len(json_chunk))
    return header + json_chunk


def _make_rigged_gltf():
    """스키닝이 있는 최소 glTF JSON을 생성한다."""
    return {
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "JOINTS_0": 1, "WEIGHTS_0": 2}}]}],
        "nodes": [{"mesh": 0, "skin": 0}],
        "skins": [{"joints": [1, 2, 3]}],
        "accessors": [{}, {}, {}],
    }


def _make_masked_rigged_gltf():
    gltf = _make_rigged_gltf()
    gltf["meshes"][0]["primitives"][0]["attributes"]["COLOR_0"] = 3
    gltf["accessors"].append({})
    return gltf


class TestReadGlbJson:

    def test_valid_glb(self):
        data = _make_glb({"asset": {"version": "2.0"}})
        doc = read_glb_json(data)
        assert doc["asset"]["version"] == "2.0"

    def test_invalid_magic(self):
        data = b"NOPE" + b"\x00" * 100
        with pytest.raises(ValueError, match="매직 바이트"):
            read_glb_json(data)

    def test_too_short(self):
        with pytest.raises(ValueError, match="너무 짧"):
            read_glb_json(b"glTF")


class TestSummarizeGlbRigging:

    def test_rigged_glb(self):
        data = _make_glb(_make_rigged_gltf())
        summary = summarize_glb_rigging(data)
        assert summary.has_embedded_skinning is True
        assert summary.joint_count == 3
        assert summary.skin_count == 1

    def test_unrigged_glb(self):
        gltf = {"meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}], "nodes": [{"mesh": 0}]}
        data = _make_glb(gltf)
        summary = summarize_glb_rigging(data)
        assert summary.has_embedded_skinning is False


class TestValidateRiggedGlb:

    def test_valid(self, tmp_path):
        glb_path = tmp_path / "test.glb"
        glb_path.write_bytes(_make_glb(_make_rigged_gltf()))
        summary = validate_rigged_glb(glb_path)
        assert summary.joint_count == 3

    def test_invalid_no_skins(self, tmp_path):
        glb_path = tmp_path / "test.glb"
        glb_path.write_bytes(_make_glb({"meshes": [], "nodes": []}))
        with pytest.raises(RuntimeError, match="스키닝"):
            validate_rigged_glb(glb_path)


class TestHasVertexColorAlpha:

    def test_with_color0(self, tmp_path):
        glb_path = tmp_path / "test.glb"
        glb_path.write_bytes(_make_glb(_make_masked_rigged_gltf()))
        assert has_vertex_color_alpha(glb_path) is True

    def test_without_color0(self, tmp_path):
        glb_path = tmp_path / "test.glb"
        glb_path.write_bytes(_make_glb(_make_rigged_gltf()))
        assert has_vertex_color_alpha(glb_path) is False


class TestValidateMaskedRiggedGlb:

    def test_valid(self, tmp_path):
        glb_path = tmp_path / "test.glb"
        glb_path.write_bytes(_make_glb(_make_masked_rigged_gltf()))
        summary = validate_masked_rigged_glb(glb_path)
        assert summary.joint_count == 3

    def test_missing_color0(self, tmp_path):
        glb_path = tmp_path / "test.glb"
        glb_path.write_bytes(_make_glb(_make_rigged_gltf()))
        with pytest.raises(RuntimeError, match="COLOR_0"):
            validate_masked_rigged_glb(glb_path)
