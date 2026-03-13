#!/usr/bin/env python3
"""
Patch an already textured GLB by projecting a logo/photo patch from the source
garment image onto the existing baseColor texture using the mesh's current UVs.

This is designed for Trellis / other textured GLBs where re-unwrapping would
destroy texture quality. It does not touch rigging data.

Usage:
    python project_logo_to_existing_glb.py \
        --image "C:\\Users\\SSAFY\\Pictures\\sutusi.png" \
        --input-glb "C:\\Users\\SSAFY\\Downloads\\trellis2_output (7).glb" \
        --output-glb "services\\inference\\test_output\\render\\trellis2_output (7)_logo.glb"
"""

from __future__ import annotations

import argparse
import io
import json
import math
import struct
from collections import defaultdict, deque
from dataclasses import dataclass
from pathlib import Path
from typing import Any, cast

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage


GLB_MAGIC = 0x46546C67
JSON_CHUNK_TYPE = 0x4E4F534A
BIN_CHUNK_TYPE = 0x004E4942

COMPONENT_DTYPES = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}

TYPE_COMPONENTS = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}


@dataclass
class MeshData:
    positions: np.ndarray
    normals: np.ndarray
    uvs: np.ndarray
    faces: np.ndarray
    material_index: int
    base_color_texture_index: int
    base_color_image_index: int
    base_color_buffer_view_index: int


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Project a source garment logo patch onto an existing textured GLB."
    )
    parser.add_argument("--image", required=True, help="Source garment image path")
    parser.add_argument("--input-glb", required=True, help="Input textured GLB path")
    parser.add_argument("--output-glb", required=True, help="Output patched GLB path")
    parser.add_argument(
        "--debug-dir",
        default=None,
        help="Optional debug output directory (defaults next to output GLB)",
    )
    parser.add_argument(
        "--mode",
        choices=["replace", "delta"],
        default="replace",
        help="replace = exact source patch, delta = source-clean delta over existing texture",
    )
    parser.add_argument(
        "--strength",
        type=float,
        default=1.0,
        help="Blend strength for the projected patch",
    )
    parser.add_argument(
        "--seed-threshold",
        type=float,
        default=30.0,
        help="Legacy-like Lab outlier threshold for the initial logo seed",
    )
    parser.add_argument(
        "--bg-threshold",
        type=float,
        default=18.0,
        help="RGB distance threshold for background segmentation",
    )
    parser.add_argument(
        "--front-sign",
        type=int,
        choices=[-1, 1],
        default=0,
        help="Override front depth sign (-1 or 1). Default: auto",
    )
    parser.add_argument(
        "--feather",
        type=float,
        default=10.0,
        help="Gaussian feather radius in source-image pixels for the projected patch box",
    )
    parser.add_argument(
        "--pad-x",
        type=float,
        default=0.45,
        help="Horizontal box expansion relative to detected seed width",
    )
    parser.add_argument(
        "--pad-top",
        type=float,
        default=0.18,
        help="Top box expansion relative to detected seed height",
    )
    parser.add_argument(
        "--pad-bottom",
        type=float,
        default=0.55,
        help="Bottom box expansion relative to detected seed height",
    )
    parser.add_argument(
        "--roi-left",
        type=float,
        default=0.33,
        help="Central chest ROI start X as fraction of garment bbox",
    )
    parser.add_argument(
        "--roi-right",
        type=float,
        default=0.67,
        help="Central chest ROI end X as fraction of garment bbox",
    )
    parser.add_argument(
        "--roi-top",
        type=float,
        default=0.18,
        help="Central chest ROI start Y as fraction of garment bbox",
    )
    parser.add_argument(
        "--roi-bottom",
        type=float,
        default=0.68,
        help="Central chest ROI end Y as fraction of garment bbox",
    )
    return parser.parse_args()


def align4(value: int) -> int:
    return (value + 3) & ~3


def pad_bytes(data: bytes, pad_byte: bytes = b"\x00") -> bytes:
    padding = align4(len(data)) - len(data)
    if padding <= 0:
        return data
    return data + pad_byte * padding


def read_glb(path: Path) -> tuple[dict, bytes]:
    raw = path.read_bytes()
    if len(raw) < 20:
        raise ValueError(f"GLB too small: {path}")

    magic, version, total_length = struct.unpack_from("<III", raw, 0)
    if magic != GLB_MAGIC:
        raise ValueError(f"Not a GLB file: {path}")
    if version != 2:
        raise ValueError(f"Unsupported GLB version {version}: {path}")
    if total_length != len(raw):
        raise ValueError("GLB length header does not match file size")

    offset = 12
    gltf = None
    bin_chunk = b""
    while offset < len(raw):
        chunk_length, chunk_type = struct.unpack_from("<II", raw, offset)
        offset += 8
        chunk = raw[offset : offset + chunk_length]
        offset += chunk_length
        if chunk_type == JSON_CHUNK_TYPE:
            gltf = json.loads(chunk.decode("utf-8").rstrip(" \t\r\n\x00"))
        elif chunk_type == BIN_CHUNK_TYPE:
            bin_chunk = chunk

    if gltf is None:
        raise ValueError("GLB JSON chunk missing")
    return gltf, bin_chunk


def accessor_array(gltf: dict, bin_chunk: bytes, accessor_index: int) -> np.ndarray:
    accessor = gltf["accessors"][accessor_index]
    buffer_view = gltf["bufferViews"][accessor["bufferView"]]
    dtype = np.dtype(COMPONENT_DTYPES[accessor["componentType"]])
    component_count = TYPE_COMPONENTS[accessor["type"]]
    count = accessor["count"]
    byte_offset = buffer_view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    stride = buffer_view.get("byteStride", dtype.itemsize * component_count)

    if stride == dtype.itemsize * component_count:
        flat = np.frombuffer(
            bin_chunk,
            dtype=dtype,
            count=count * component_count,
            offset=byte_offset,
        )
        return flat.reshape(count, component_count).copy()

    raw = np.frombuffer(
        bin_chunk,
        dtype=np.uint8,
        count=stride * count,
        offset=byte_offset,
    ).reshape(count, stride)
    trimmed = raw[:, : dtype.itemsize * component_count]
    return trimmed.view(dtype).reshape(count, component_count).copy()


def primary_textured_mesh(gltf: dict, bin_chunk: bytes) -> MeshData:
    if not gltf.get("meshes"):
        raise ValueError("GLB has no meshes")

    mesh = gltf["meshes"][0]
    primitive = mesh["primitives"][0]
    attributes = primitive["attributes"]

    positions = accessor_array(gltf, bin_chunk, attributes["POSITION"]).astype(
        np.float32
    )
    normals = accessor_array(gltf, bin_chunk, attributes["NORMAL"]).astype(np.float32)
    uvs = accessor_array(gltf, bin_chunk, attributes["TEXCOORD_0"]).astype(np.float32)
    faces = (
        accessor_array(gltf, bin_chunk, primitive["indices"])
        .reshape(-1, 3)
        .astype(np.int32)
    )

    material_index = primitive.get("material", 0)
    material = gltf["materials"][material_index]
    base_color_texture_index = material["pbrMetallicRoughness"]["baseColorTexture"][
        "index"
    ]
    base_color_image_index = gltf["textures"][base_color_texture_index]["source"]
    base_color_buffer_view_index = gltf["images"][base_color_image_index]["bufferView"]

    return MeshData(
        positions=positions,
        normals=normals,
        uvs=uvs,
        faces=faces,
        material_index=material_index,
        base_color_texture_index=base_color_texture_index,
        base_color_image_index=base_color_image_index,
        base_color_buffer_view_index=base_color_buffer_view_index,
    )


def image_from_buffer_view(
    gltf: dict, bin_chunk: bytes, image_index: int
) -> Image.Image:
    image_def = gltf["images"][image_index]
    view = gltf["bufferViews"][image_def["bufferView"]]
    offset = view.get("byteOffset", 0)
    data = bin_chunk[offset : offset + view["byteLength"]]
    return Image.open(io.BytesIO(data)).copy()


def write_glb_with_replaced_views(
    gltf: dict,
    bin_chunk: bytes,
    replacements: dict[int, bytes],
    output_path: Path,
) -> None:
    new_gltf = json.loads(json.dumps(gltf))
    new_views: list[bytes | None] = [None] * len(new_gltf["bufferViews"])

    for index, view in enumerate(new_gltf["bufferViews"]):
        offset = view.get("byteOffset", 0)
        length = view["byteLength"]
        new_views[index] = replacements.get(index, bin_chunk[offset : offset + length])

    new_bin_parts: list[bytes] = []
    current_offset = 0
    for index, data in enumerate(new_views):
        assert data is not None
        current_offset = align4(current_offset)
        if current_offset > sum(len(part) for part in new_bin_parts):
            new_bin_parts.append(
                b"\x00" * (current_offset - sum(len(part) for part in new_bin_parts))
            )
        new_gltf["bufferViews"][index]["byteOffset"] = current_offset
        new_gltf["bufferViews"][index]["byteLength"] = len(data)
        new_bin_parts.append(data)
        current_offset += len(data)

    new_bin = b"".join(new_bin_parts)
    new_bin = pad_bytes(new_bin, b"\x00")
    if new_gltf.get("buffers"):
        new_gltf["buffers"][0]["byteLength"] = len(new_bin)

    json_bytes = json.dumps(new_gltf, separators=(",", ":")).encode("utf-8")
    json_bytes = pad_bytes(json_bytes, b" ")

    total_length = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as f:
        f.write(struct.pack("<III", GLB_MAGIC, 2, total_length))
        f.write(struct.pack("<II", len(json_bytes), JSON_CHUNK_TYPE))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(new_bin), BIN_CHUNK_TYPE))
        f.write(new_bin)


def rgb_to_lab(image_rgb: np.ndarray) -> np.ndarray:
    rgb = image_rgb.astype(np.float32) / 255.0
    rgb_lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    xyz = np.empty_like(rgb_lin)
    xyz[..., 0] = (
        0.4124564 * rgb_lin[..., 0]
        + 0.3575761 * rgb_lin[..., 1]
        + 0.1804375 * rgb_lin[..., 2]
    )
    xyz[..., 1] = (
        0.2126729 * rgb_lin[..., 0]
        + 0.7151522 * rgb_lin[..., 1]
        + 0.0721750 * rgb_lin[..., 2]
    )
    xyz[..., 2] = (
        0.0193339 * rgb_lin[..., 0]
        + 0.1191920 * rgb_lin[..., 1]
        + 0.9503041 * rgb_lin[..., 2]
    )

    xyz[..., 0] /= 0.95047
    xyz[..., 2] /= 1.08883
    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    f = np.where(xyz > eps, np.cbrt(xyz), (kappa * xyz + 16.0) / 116.0)

    lab = np.empty_like(xyz)
    lab[..., 0] = 116.0 * f[..., 1] - 16.0
    lab[..., 1] = 500.0 * (f[..., 0] - f[..., 1])
    lab[..., 2] = 200.0 * (f[..., 1] - f[..., 2])
    return lab


def largest_component(mask: np.ndarray) -> np.ndarray:
    label_result = cast(Any, ndimage.label(mask))
    labels = np.asarray(label_result[0])
    count = int(label_result[1])
    if count <= 0:
        return mask
    sizes = ndimage.sum(mask, labels, range(1, count + 1))
    largest = 1 + int(np.argmax(sizes))
    return labels == largest


def segment_garment(image_rgb: np.ndarray, bg_threshold: float) -> np.ndarray:
    border = np.concatenate(
        [
            image_rgb[:40].reshape(-1, 3),
            image_rgb[-40:].reshape(-1, 3),
            image_rgb[:, :40].reshape(-1, 3),
            image_rgb[:, -40:].reshape(-1, 3),
        ],
        axis=0,
    )
    bg = np.median(border, axis=0)
    diff = np.linalg.norm(image_rgb.astype(np.float32) - bg.astype(np.float32), axis=2)
    garment = diff > bg_threshold
    garment = ndimage.binary_closing(
        garment, structure=np.ones((7, 7), dtype=bool), iterations=2
    )
    garment = np.asarray(ndimage.binary_fill_holes(garment), dtype=bool)
    garment = largest_component(garment)
    return garment


def bounding_box(mask: np.ndarray) -> tuple[int, int, int, int]:
    ys, xs = np.where(mask)
    if len(xs) == 0:
        raise ValueError("Mask is empty")
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def detect_logo_seed(
    image_rgb: np.ndarray,
    garment_mask: np.ndarray,
    args: argparse.Namespace,
) -> tuple[
    np.ndarray, np.ndarray, tuple[int, int, int, int], tuple[int, int, int, int]
]:
    lab = rgb_to_lab(image_rgb)
    garment_box = bounding_box(garment_mask)
    g_left, g_top, g_right, g_bottom = garment_box
    g_w = g_right - g_left + 1
    g_h = g_bottom - g_top + 1

    roi_left = max(0, int(g_left + args.roi_left * g_w))
    roi_right = min(image_rgb.shape[1] - 1, int(g_left + args.roi_right * g_w))
    roi_top = max(0, int(g_top + args.roi_top * g_h))
    roi_bottom = min(image_rgb.shape[0] - 1, int(g_top + args.roi_bottom * g_h))
    chest_roi = np.zeros_like(garment_mask)
    chest_roi[roi_top : roi_bottom + 1, roi_left : roi_right + 1] = True

    interior = ndimage.binary_erosion(
        garment_mask,
        structure=np.ones((61, 61), dtype=bool),
        iterations=1,
    )
    effective_mask = garment_mask & chest_roi
    if not np.any(effective_mask):
        raise ValueError("Central chest ROI is empty after garment segmentation")

    median_lab = np.median(lab[effective_mask], axis=0)
    diff = np.zeros(image_rgb.shape[:2], dtype=np.float32)
    diff[garment_mask] = np.sqrt(np.sum((lab[garment_mask] - median_lab) ** 2, axis=1))

    seed = (diff > args.seed_threshold) & interior & chest_roi
    seed = ndimage.binary_closing(
        seed, structure=np.ones((15, 15), dtype=bool), iterations=2
    )
    seed = ndimage.binary_dilation(
        seed, structure=np.ones((5, 5), dtype=bool), iterations=1
    )

    label_result = cast(Any, ndimage.label(seed))
    labels = np.asarray(label_result[0])
    count = int(label_result[1])
    keep = np.zeros_like(seed)
    min_area = max(120, int(garment_mask.sum() * 0.0004))
    for idx in range(1, count + 1):
        component = labels == idx
        if int(component.sum()) >= min_area:
            keep |= component

    if not np.any(keep):
        raise ValueError("Failed to detect a central logo seed; inspect debug outputs")
    return keep, interior, garment_box, (roi_left, roi_top, roi_right, roi_bottom)


def build_support_mask(
    seed_mask: np.ndarray,
    garment_interior: np.ndarray,
    args: argparse.Namespace,
) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    left, top, right, bottom = bounding_box(seed_mask)
    width = right - left + 1
    height = bottom - top + 1

    x0 = max(0, left - int(width * args.pad_x))
    x1 = min(seed_mask.shape[1] - 1, right + int(width * args.pad_x))
    y0 = max(0, top - int(height * args.pad_top))
    y1 = min(seed_mask.shape[0] - 1, bottom + int(height * args.pad_bottom))

    support = np.zeros_like(seed_mask)
    support[y0 : y1 + 1, x0 : x1 + 1] = True
    support &= garment_interior
    if not np.any(support):
        raise ValueError(
            "Support mask became empty after intersecting garment interior"
        )
    return support, (x0, y0, x1, y1)


def feather_mask(mask: np.ndarray, sigma: float) -> np.ndarray:
    if sigma <= 0:
        return mask.astype(np.float32)
    blurred = ndimage.gaussian_filter(mask.astype(np.float32), sigma=sigma)
    max_value = float(blurred.max())
    if max_value <= 1e-6:
        return blurred
    return np.clip(blurred / max_value, 0.0, 1.0)


def nearest_fill(image_rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    mask = mask.astype(bool)
    if not np.any(mask):
        return image_rgb.copy()
    distance_result = cast(
        Any, ndimage.distance_transform_edt(mask, return_indices=True)
    )
    indices = np.asarray(distance_result[1])
    filled = image_rgb.copy()
    filled[mask] = image_rgb[tuple(indices[:, mask])]
    smooth = ndimage.gaussian_filter(filled.astype(np.float32), sigma=(5, 5, 0))
    output = filled.astype(np.float32)
    output[mask] = smooth[mask]
    return np.clip(output, 0, 255).astype(np.uint8)


def choose_projection_axes(
    positions: np.ndarray, front_sign_override: int
) -> tuple[int, int, int, int]:
    mins = positions.min(axis=0)
    maxs = positions.max(axis=0)
    extents = maxs - mins
    depth_axis = int(np.argmin(extents))
    planar_axes = [axis for axis in range(3) if axis != depth_axis]
    if extents[planar_axes[0]] >= extents[planar_axes[1]]:
        width_axis, height_axis = planar_axes[0], planar_axes[1]
    else:
        width_axis, height_axis = planar_axes[1], planar_axes[0]

    if front_sign_override in (-1, 1):
        front_sign = int(front_sign_override)
    else:
        front_sign = 1 if maxs[depth_axis] >= abs(mins[depth_axis]) else -1
    return width_axis, height_axis, depth_axis, front_sign


def project_vertices_to_image(
    positions: np.ndarray,
    garment_box: tuple[int, int, int, int],
    width_axis: int,
    height_axis: int,
) -> np.ndarray:
    left, top, right, bottom = garment_box
    box_width = max(1.0, float(right - left))
    box_height = max(1.0, float(bottom - top))

    x = positions[:, width_axis]
    y = positions[:, height_axis]
    x_span = max(1e-6, float(x.max() - x.min()))
    y_span = max(1e-6, float(y.max() - y.min()))

    px = left + ((x - x.min()) / x_span) * box_width
    py = top + (1.0 - (y - y.min()) / y_span) * box_height
    return np.stack([px, py], axis=1).astype(np.float32)


def visible_faces_in_roi(
    mesh: MeshData,
    projected_xy: np.ndarray,
    depth_axis: int,
    front_sign: int,
    roi_mask: np.ndarray,
) -> np.ndarray:
    x0, y0, x1, y1 = bounding_box(roi_mask)
    roi_width = x1 - x0 + 1
    roi_height = y1 - y0 + 1
    z_buffer = np.full((roi_height, roi_width), -np.inf, dtype=np.float32)
    face_buffer = np.full((roi_height, roi_width), -1, dtype=np.int32)

    face_normals = np.cross(
        mesh.positions[mesh.faces[:, 1]] - mesh.positions[mesh.faces[:, 0]],
        mesh.positions[mesh.faces[:, 2]] - mesh.positions[mesh.faces[:, 0]],
    )
    front_mask = face_normals[:, depth_axis] * front_sign > 1e-8
    tri_xy = projected_xy[mesh.faces]
    tri_depth = mesh.positions[mesh.faces, depth_axis] * front_sign

    bb_min_x = np.floor(tri_xy[:, :, 0].min(axis=1)).astype(np.int32)
    bb_max_x = np.ceil(tri_xy[:, :, 0].max(axis=1)).astype(np.int32)
    bb_min_y = np.floor(tri_xy[:, :, 1].min(axis=1)).astype(np.int32)
    bb_max_y = np.ceil(tri_xy[:, :, 1].max(axis=1)).astype(np.int32)
    overlaps = (bb_max_x >= x0) & (bb_min_x <= x1) & (bb_max_y >= y0) & (bb_min_y <= y1)
    candidate_faces = np.where(front_mask & overlaps)[0]

    for face_index in candidate_faces.tolist():
        pts = tri_xy[face_index]
        depths = tri_depth[face_index]
        bx0 = max(x0, int(math.floor(float(pts[:, 0].min()))))
        bx1 = min(x1, int(math.ceil(float(pts[:, 0].max()))))
        by0 = max(y0, int(math.floor(float(pts[:, 1].min()))))
        by1 = min(y1, int(math.ceil(float(pts[:, 1].max()))))
        if bx0 > bx1 or by0 > by1:
            continue

        p0, p1, p2 = pts
        denom = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
        if abs(float(denom)) < 1e-8:
            continue

        xs = np.arange(bx0, bx1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(by0, by1 + 1, dtype=np.float32) + 0.5
        grid_x, grid_y = np.meshgrid(xs, ys)
        w0 = (
            (p1[1] - p2[1]) * (grid_x - p2[0]) + (p2[0] - p1[0]) * (grid_y - p2[1])
        ) / denom
        w1 = (
            (p2[1] - p0[1]) * (grid_x - p2[0]) + (p0[0] - p2[0]) * (grid_y - p2[1])
        ) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not np.any(inside):
            continue

        depth = w0 * depths[0] + w1 * depths[1] + w2 * depths[2]
        local_y = slice(by0 - y0, by1 - y0 + 1)
        local_x = slice(bx0 - x0, bx1 - x0 + 1)
        current = z_buffer[local_y, local_x]
        wins = inside & (depth > current)
        if not np.any(wins):
            continue

        z_buffer_region = z_buffer[local_y, local_x]
        face_buffer_region = face_buffer[local_y, local_x]
        z_buffer_region[wins] = depth[wins]
        face_buffer_region[wins] = face_index
        z_buffer[local_y, local_x] = z_buffer_region
        face_buffer[local_y, local_x] = face_buffer_region

    roi_local = roi_mask[y0 : y1 + 1, x0 : x1 + 1]
    visible = np.unique(face_buffer[(face_buffer >= 0) & roi_local])
    return visible.astype(np.int32)


def render_texture_in_roi(
    mesh: MeshData,
    projected_xy: np.ndarray,
    depth_axis: int,
    front_sign: int,
    roi_mask: np.ndarray,
    base_texture: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    x0, y0, x1, y1 = bounding_box(roi_mask)
    roi_width = x1 - x0 + 1
    roi_height = y1 - y0 + 1
    z_buffer = np.full((roi_height, roi_width), -np.inf, dtype=np.float32)
    color_buffer = np.zeros((roi_height, roi_width, 3), dtype=np.float32)
    face_buffer = np.full((roi_height, roi_width), -1, dtype=np.int32)

    avg_normals = mesh.normals[mesh.faces].mean(axis=1)
    avg_normals /= np.maximum(
        np.linalg.norm(avg_normals, axis=1, keepdims=True),
        1e-12,
    )
    front_mask = avg_normals[:, depth_axis] * front_sign > 0.2

    tri_xy = projected_xy[mesh.faces]
    tri_depth = mesh.positions[mesh.faces, depth_axis] * front_sign
    tex_h, tex_w = base_texture.shape[:2]
    uv_px = np.empty_like(mesh.uvs, dtype=np.float32)
    uv_px[:, 0] = mesh.uvs[:, 0] * (tex_w - 1)
    uv_px[:, 1] = (1.0 - mesh.uvs[:, 1]) * (tex_h - 1)
    tri_uv = uv_px[mesh.faces]

    candidate_faces = np.where(front_mask)[0]
    for face_index in candidate_faces.tolist():
        pts = tri_xy[face_index]
        depths = tri_depth[face_index]
        tex_pts = tri_uv[face_index]
        bx0 = max(x0, int(math.floor(float(pts[:, 0].min()))))
        bx1 = min(x1, int(math.ceil(float(pts[:, 0].max()))))
        by0 = max(y0, int(math.floor(float(pts[:, 1].min()))))
        by1 = min(y1, int(math.ceil(float(pts[:, 1].max()))))
        if bx0 > bx1 or by0 > by1:
            continue

        p0, p1, p2 = pts
        denom = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
        if abs(float(denom)) < 1e-8:
            continue

        xs = np.arange(bx0, bx1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(by0, by1 + 1, dtype=np.float32) + 0.5
        grid_x, grid_y = np.meshgrid(xs, ys)
        w0 = (
            (p1[1] - p2[1]) * (grid_x - p2[0]) + (p2[0] - p1[0]) * (grid_y - p2[1])
        ) / denom
        w1 = (
            (p2[1] - p0[1]) * (grid_x - p2[0]) + (p0[0] - p2[0]) * (grid_y - p2[1])
        ) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not np.any(inside):
            continue

        depth = w0 * depths[0] + w1 * depths[1] + w2 * depths[2]
        tex_x = w0 * tex_pts[0, 0] + w1 * tex_pts[1, 0] + w2 * tex_pts[2, 0]
        tex_y = w0 * tex_pts[0, 1] + w1 * tex_pts[1, 1] + w2 * tex_pts[2, 1]
        sample_x = np.clip(np.round(tex_x).astype(np.int32), 0, tex_w - 1)
        sample_y = np.clip(np.round(tex_y).astype(np.int32), 0, tex_h - 1)
        colors = base_texture[sample_y, sample_x, :3]

        local_y = slice(by0 - y0, by1 - y0 + 1)
        local_x = slice(bx0 - x0, bx1 - x0 + 1)
        current = z_buffer[local_y, local_x]
        wins = inside & (depth > current)
        if not np.any(wins):
            continue

        z_region = z_buffer[local_y, local_x]
        color_region = color_buffer[local_y, local_x]
        face_region = face_buffer[local_y, local_x]
        z_region[wins] = depth[wins]
        color_region[wins] = colors[wins]
        face_region[wins] = face_index
        z_buffer[local_y, local_x] = z_region
        color_buffer[local_y, local_x] = color_region
        face_buffer[local_y, local_x] = face_region

    return np.clip(color_buffer, 0, 255).astype(np.uint8), face_buffer


def detect_existing_logo_mask(render_rgb: np.ndarray) -> np.ndarray:
    if render_rgb.size == 0:
        return np.zeros(render_rgb.shape[:2], dtype=bool)

    brightness = render_rgb.mean(axis=2)
    visible = brightness > 1.5
    if not np.any(visible):
        return np.zeros(render_rgb.shape[:2], dtype=bool)

    lab = rgb_to_lab(render_rgb)
    median_lab = np.median(lab[visible], axis=0)
    diff = np.zeros(render_rgb.shape[:2], dtype=np.float32)
    diff[visible] = np.sqrt(np.sum((lab[visible] - median_lab) ** 2, axis=1))
    mask = visible & (
        (diff > 10.0) | (brightness > np.percentile(brightness[visible], 96))
    )
    mask = ndimage.binary_closing(
        mask, structure=np.ones((5, 5), dtype=bool), iterations=1
    )
    mask = ndimage.binary_opening(
        mask, structure=np.ones((3, 3), dtype=bool), iterations=1
    )

    labels, count = cast(Any, ndimage.label(mask))
    labels = np.asarray(labels)
    keep = np.zeros_like(mask)
    for idx in range(1, int(count) + 1):
        component = labels == idx
        if int(component.sum()) >= 24:
            keep |= component
    return keep


def detect_rendered_dirty_logo_component(
    render_rgb: np.ndarray,
) -> tuple[np.ndarray, tuple[int, int, int, int], dict]:
    brightness = render_rgb.mean(axis=2)
    visible = brightness > 1.5
    if not np.any(visible):
        empty = np.zeros(render_rgb.shape[:2], dtype=bool)
        return empty, (0, 0, 0, 0), {"score": -1e9, "area": 0}

    visible_box = bounding_box(visible)
    left, top, right, bottom = visible_box
    width = right - left + 1
    height = bottom - top + 1

    chest_roi = np.zeros_like(visible)
    chest_roi[
        top + int(0.18 * height) : top + int(0.82 * height),
        left + int(0.24 * width) : left + int(0.76 * width),
    ] = True

    median_rgb = np.median(render_rgb[visible], axis=0)
    color_dev = np.linalg.norm(
        render_rgb.astype(np.float32) - median_rgb.astype(np.float32), axis=2
    )
    mask = visible & chest_roi & ((brightness > 20.0) | (color_dev > 22.0))
    mask = ndimage.binary_closing(
        mask, structure=np.ones((5, 5), dtype=bool), iterations=1
    )
    labels, count = cast(Any, ndimage.label(mask))
    labels = np.asarray(labels)

    best_mask = np.zeros_like(mask)
    best_box = (0, 0, 0, 0)
    best_score = -1e9
    best_meta: dict[str, object] = {"score": best_score, "area": 0}
    center_x = (left + right) * 0.5
    center_y = (top + bottom) * 0.5
    for idx in range(1, int(count) + 1):
        component = labels == idx
        area = int(component.sum())
        if area < 20:
            continue
        ys, xs = np.where(component)
        comp_center_x = float(xs.mean())
        comp_center_y = float(ys.mean())
        dist = ((comp_center_x - center_x) / width) ** 2 + (
            (comp_center_y - center_y) / height
        ) ** 2
        score = area / (1.0 + 50.0 * dist)
        if score > best_score:
            best_score = float(score)
            best_mask = component
            best_box = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
            best_meta = {
                "score": float(score),
                "area": area,
                "component_center": [comp_center_x, comp_center_y],
                "visible_box": list(visible_box),
                "dirty_box": list(best_box),
            }

    return best_mask, best_box, best_meta


def select_faces_from_rendered_dirty_logo(
    mesh: MeshData,
    projected_xy: np.ndarray,
    garment_mask: np.ndarray,
    depth_axis: int,
    front_sign: int,
    base_texture: np.ndarray,
) -> tuple[np.ndarray, tuple[int, int, int, int], dict, np.ndarray, np.ndarray]:
    render_rgb, face_buffer = render_texture_in_roi(
        mesh=mesh,
        projected_xy=projected_xy,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=garment_mask,
        base_texture=base_texture,
    )
    dirty_mask_local, dirty_box_local, dirty_meta = (
        detect_rendered_dirty_logo_component(render_rgb)
    )
    if not np.any(dirty_mask_local):
        return (
            np.empty((0,), dtype=np.int32),
            (0, 0, 0, 0),
            {"front_sign": int(front_sign), "score": -1e9},
            render_rgb,
            dirty_mask_local,
        )

    garment_left, garment_top, _, _ = bounding_box(garment_mask)
    candidate_faces = np.unique(face_buffer[(face_buffer >= 0) & dirty_mask_local])
    components = connected_face_components(mesh, candidate_faces)
    dirty_center = np.array(
        [
            (dirty_box_local[0] + dirty_box_local[2]) * 0.5 + garment_left,
            (dirty_box_local[1] + dirty_box_local[3]) * 0.5 + garment_top,
        ],
        dtype=np.float32,
    )
    dirty_diag = max(
        1.0,
        float(
            math.hypot(
                dirty_box_local[2] - dirty_box_local[0],
                dirty_box_local[3] - dirty_box_local[1],
            )
        ),
    )
    depth_values = mesh.positions[:, depth_axis]
    depth_extent = max(1e-6, float(depth_values.max() - depth_values.min()))

    best_component = components[0]
    best_score = -1e9
    best_meta: dict[str, object] = {
        "front_sign": int(front_sign),
        "score": best_score,
        "dirty_logo": dirty_meta,
    }
    for component in components:
        projected_centroid = projected_xy[mesh.faces[component]].mean(axis=(0, 1))
        component_centroids = mesh.positions[mesh.faces[component]].mean(axis=1)
        depth_metric = float(
            np.percentile(component_centroids[:, depth_axis] * front_sign, 75)
        )
        depth_norm = depth_metric / depth_extent
        dist = float(np.linalg.norm(projected_centroid - dirty_center))
        dist_norm = dist / dirty_diag
        size_norm = len(component) / max(1, len(candidate_faces))
        score = 1.4 * depth_norm + 0.3 * size_norm - 0.2 * dist_norm
        if score > best_score:
            best_component = component
            best_score = score
            best_meta = {
                "front_sign": int(front_sign),
                "candidate_faces": int(len(candidate_faces)),
                "component_faces": int(len(component)),
                "projected_centroid": [
                    float(projected_centroid[0]),
                    float(projected_centroid[1]),
                ],
                "depth_metric": depth_metric,
                "score": score,
                "dirty_logo": dirty_meta,
            }

    global_dirty_box = (
        dirty_box_local[0] + garment_left,
        dirty_box_local[1] + garment_top,
        dirty_box_local[2] + garment_left,
        dirty_box_local[3] + garment_top,
    )
    return (
        best_component.astype(np.int32),
        global_dirty_box,
        best_meta,
        render_rgb,
        dirty_mask_local,
    )


def select_faces_from_existing_logo(
    mesh: MeshData,
    projected_xy: np.ndarray,
    support_mask: np.ndarray,
    depth_axis: int,
    front_sign: int,
    base_texture: np.ndarray,
) -> tuple[np.ndarray, dict]:
    render_rgb, face_buffer = render_texture_in_roi(
        mesh=mesh,
        projected_xy=projected_xy,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=support_mask,
        base_texture=base_texture,
    )
    existing_logo_mask = detect_existing_logo_mask(render_rgb)
    candidate_faces = np.unique(face_buffer[(face_buffer >= 0) & existing_logo_mask])
    if len(candidate_faces) == 0:
        return np.empty((0,), dtype=np.int32), {
            "front_sign": int(front_sign),
            "existing_logo_pixels": 0,
            "score": -1e9,
        }

    components = connected_face_components(mesh, candidate_faces)
    support_left, support_top, support_right, support_bottom = bounding_box(
        support_mask
    )
    support_center = np.array(
        [(support_left + support_right) * 0.5, (support_top + support_bottom) * 0.5],
        dtype=np.float32,
    )
    support_diag = max(
        1.0,
        float(math.hypot(support_right - support_left, support_bottom - support_top)),
    )
    depth_values = mesh.positions[:, depth_axis]
    depth_extent = max(1e-6, float(depth_values.max() - depth_values.min()))

    best_component = components[0]
    best_score = -1e9
    best_meta: dict[str, object] = {
        "front_sign": int(front_sign),
        "existing_logo_pixels": int(existing_logo_mask.sum()),
        "score": best_score,
    }

    for component in components:
        projected_centroid = projected_xy[mesh.faces[component]].mean(axis=(0, 1))
        component_centroids = mesh.positions[mesh.faces[component]].mean(axis=1)
        depth_metric = float(
            np.percentile(component_centroids[:, depth_axis] * front_sign, 75)
        )
        depth_norm = depth_metric / depth_extent
        dist = float(np.linalg.norm(projected_centroid - support_center))
        dist_norm = dist / support_diag
        size_norm = len(component) / max(1, len(candidate_faces))
        score = 1.25 * depth_norm + 0.40 * size_norm - 0.25 * dist_norm

        if score > best_score:
            best_component = component
            best_score = score
            best_meta = {
                "front_sign": int(front_sign),
                "existing_logo_pixels": int(existing_logo_mask.sum()),
                "candidate_faces": int(len(candidate_faces)),
                "component_count": int(len(components)),
                "component_faces": int(len(component)),
                "projected_centroid": [
                    float(projected_centroid[0]),
                    float(projected_centroid[1]),
                ],
                "depth_metric": depth_metric,
                "depth_norm": depth_norm,
                "distance_to_support": dist,
                "distance_norm": dist_norm,
                "size_norm": size_norm,
                "score": score,
            }

    return best_component.astype(np.int32), best_meta


def connected_face_components(
    mesh: MeshData, face_indices: np.ndarray
) -> list[np.ndarray]:
    if len(face_indices) == 0:
        return []

    face_indices = np.unique(face_indices.astype(np.int32))
    vertex_to_faces: dict[int, list[int]] = defaultdict(list)
    for face_index in face_indices.tolist():
        for vertex_index in mesh.faces[face_index]:
            vertex_to_faces[int(vertex_index)].append(int(face_index))

    components: list[np.ndarray] = []
    seen: set[int] = set()
    for face_index in face_indices.tolist():
        if face_index in seen:
            continue

        queue: deque[int] = deque([face_index])
        seen.add(face_index)
        component: list[int] = []
        while queue:
            current = queue.popleft()
            component.append(current)
            for vertex_index in mesh.faces[current]:
                for neighbor in vertex_to_faces[int(vertex_index)]:
                    if neighbor not in seen:
                        seen.add(neighbor)
                        queue.append(neighbor)

        components.append(np.array(component, dtype=np.int32))

    components.sort(key=len, reverse=True)
    return components


def select_best_visible_component(
    mesh: MeshData,
    projected_xy: np.ndarray,
    support_mask: np.ndarray,
    depth_axis: int,
    front_sign: int,
) -> tuple[np.ndarray, dict]:
    visible_faces = visible_faces_in_roi(
        mesh=mesh,
        projected_xy=projected_xy,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=support_mask,
    )
    if len(visible_faces) == 0:
        return np.empty((0,), dtype=np.int32), {
            "front_sign": int(front_sign),
            "visible_faces": 0,
            "component_count": 0,
            "score": -1e9,
        }

    components = connected_face_components(mesh, visible_faces)
    support_left, support_top, support_right, support_bottom = bounding_box(
        support_mask
    )
    support_center = np.array(
        [(support_left + support_right) * 0.5, (support_top + support_bottom) * 0.5],
        dtype=np.float32,
    )
    support_diag = max(
        1.0,
        float(math.hypot(support_right - support_left, support_bottom - support_top)),
    )
    depth_values = mesh.positions[:, depth_axis]
    depth_extent = max(1e-6, float(depth_values.max() - depth_values.min()))
    total_visible = max(1, len(visible_faces))

    best_component = components[0]
    best_score = -1e9
    best_meta: dict[str, object] = {
        "front_sign": int(front_sign),
        "visible_faces": int(len(visible_faces)),
        "component_count": int(len(components)),
        "score": best_score,
    }

    for component in components:
        component_projected = projected_xy[mesh.faces[component]].mean(axis=(0, 1))
        component_centroids = mesh.positions[mesh.faces[component]].mean(axis=1)
        depth_metric = float(
            np.percentile(component_centroids[:, depth_axis] * front_sign, 75)
        )
        depth_norm = depth_metric / depth_extent
        dist = float(np.linalg.norm(component_projected - support_center))
        dist_norm = dist / support_diag
        size_norm = len(component) / total_visible
        score = 1.20 * depth_norm + 0.15 * math.sqrt(size_norm) - 0.30 * dist_norm

        if score > best_score:
            best_component = component
            best_score = score
            best_meta = {
                "front_sign": int(front_sign),
                "visible_faces": int(len(visible_faces)),
                "component_count": int(len(components)),
                "component_faces": int(len(component)),
                "projected_centroid": [
                    float(component_projected[0]),
                    float(component_projected[1]),
                ],
                "depth_metric": depth_metric,
                "depth_norm": depth_norm,
                "distance_to_support": dist,
                "distance_norm": dist_norm,
                "size_norm": size_norm,
                "score": score,
            }

    return best_component.astype(np.int32), best_meta


def clamp_int(value: float, low: int, high: int) -> int:
    return max(low, min(high, int(round(value))))


def bake_patch_to_texture(
    mesh: MeshData,
    projected_xy: np.ndarray,
    visible_faces: np.ndarray,
    source_rgb: np.ndarray,
    clean_rgb: np.ndarray,
    support_alpha: np.ndarray,
    base_texture: np.ndarray,
    mode: str,
    strength: float,
) -> tuple[np.ndarray, np.ndarray]:
    tex_h, tex_w = base_texture.shape[:2]
    output = base_texture.astype(np.float32).copy()
    coverage = np.zeros((tex_h, tex_w), dtype=np.float32)

    source_float = source_rgb.astype(np.float32)
    clean_float = clean_rgb.astype(np.float32)
    support = support_alpha.astype(np.float32)
    support_h, support_w = support.shape

    uv_px = np.empty_like(mesh.uvs, dtype=np.float32)
    uv_px[:, 0] = mesh.uvs[:, 0] * (tex_w - 1)
    uv_px[:, 1] = (1.0 - mesh.uvs[:, 1]) * (tex_h - 1)

    for face_index in visible_faces.tolist():
        face = mesh.faces[face_index]
        tex_pts = uv_px[face]
        img_pts = projected_xy[face]

        tx0 = max(0, int(math.floor(float(tex_pts[:, 0].min()))))
        tx1 = min(tex_w - 1, int(math.ceil(float(tex_pts[:, 0].max()))))
        ty0 = max(0, int(math.floor(float(tex_pts[:, 1].min()))))
        ty1 = min(tex_h - 1, int(math.ceil(float(tex_pts[:, 1].max()))))
        if tx0 > tx1 or ty0 > ty1:
            continue

        p0, p1, p2 = tex_pts
        denom = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
        if abs(float(denom)) < 1e-8:
            continue

        xs = np.arange(tx0, tx1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(ty0, ty1 + 1, dtype=np.float32) + 0.5
        grid_x, grid_y = np.meshgrid(xs, ys)
        w0 = (
            (p1[1] - p2[1]) * (grid_x - p2[0]) + (p2[0] - p1[0]) * (grid_y - p2[1])
        ) / denom
        w1 = (
            (p2[1] - p0[1]) * (grid_x - p2[0]) + (p0[0] - p2[0]) * (grid_y - p2[1])
        ) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not np.any(inside):
            continue

        img_x = w0 * img_pts[0, 0] + w1 * img_pts[1, 0] + w2 * img_pts[2, 0]
        img_y = w0 * img_pts[0, 1] + w1 * img_pts[1, 1] + w2 * img_pts[2, 1]

        local_output = output[ty0 : ty1 + 1, tx0 : tx1 + 1]
        local_coverage = coverage[ty0 : ty1 + 1, tx0 : tx1 + 1]

        ys_idx, xs_idx = np.where(inside)
        for row, col in zip(ys_idx.tolist(), xs_idx.tolist()):
            sx = clamp_int(float(img_x[row, col]), 0, support_w - 1)
            sy = clamp_int(float(img_y[row, col]), 0, support_h - 1)
            alpha = float(support[sy, sx]) * strength
            if alpha <= 1e-4:
                continue

            base_rgb = local_output[row, col, :3]
            source_rgb_value = source_float[sy, sx, :3]
            if mode == "delta":
                clean_rgb_value = clean_float[sy, sx, :3]
                patch_rgb = np.clip(
                    base_rgb + (source_rgb_value - clean_rgb_value), 0.0, 255.0
                )
            else:
                patch_rgb = source_rgb_value

            local_output[row, col, :3] = base_rgb * (1.0 - alpha) + patch_rgb * alpha
            if local_output.shape[2] > 3:
                local_output[row, col, 3] = output[ty0 + row, tx0 + col, 3]
            local_coverage[row, col] = max(local_coverage[row, col], alpha)

        output[ty0 : ty1 + 1, tx0 : tx1 + 1] = local_output
        coverage[ty0 : ty1 + 1, tx0 : tx1 + 1] = local_coverage

    return np.clip(output, 0, 255).astype(np.uint8), coverage


def bake_patch_to_texture_box_mapped(
    mesh: MeshData,
    projected_xy: np.ndarray,
    visible_faces: np.ndarray,
    source_rgb: np.ndarray,
    support_alpha: np.ndarray,
    source_box: tuple[int, int, int, int],
    target_box: tuple[int, int, int, int],
    base_texture: np.ndarray,
    strength: float,
) -> tuple[np.ndarray, np.ndarray]:
    tex_h, tex_w = base_texture.shape[:2]
    output = base_texture.astype(np.float32).copy()
    coverage = np.zeros((tex_h, tex_w), dtype=np.float32)

    source_float = source_rgb.astype(np.float32)
    source_h, source_w = source_rgb.shape[:2]
    support = support_alpha.astype(np.float32)

    uv_px = np.empty_like(mesh.uvs, dtype=np.float32)
    uv_px[:, 0] = mesh.uvs[:, 0] * (tex_w - 1)
    uv_px[:, 1] = (1.0 - mesh.uvs[:, 1]) * (tex_h - 1)

    sx0, sy0, sx1, sy1 = source_box
    tx0, ty0, tx1, ty1 = target_box
    target_w = max(1.0, float(tx1 - tx0))
    target_h = max(1.0, float(ty1 - ty0))
    source_w_box = max(1.0, float(sx1 - sx0))
    source_h_box = max(1.0, float(sy1 - sy0))

    for face_index in visible_faces.tolist():
        face = mesh.faces[face_index]
        tex_pts = uv_px[face]
        img_pts = projected_xy[face]

        tx_min = max(0, int(math.floor(float(tex_pts[:, 0].min()))))
        tx_max = min(tex_w - 1, int(math.ceil(float(tex_pts[:, 0].max()))))
        ty_min = max(0, int(math.floor(float(tex_pts[:, 1].min()))))
        ty_max = min(tex_h - 1, int(math.ceil(float(tex_pts[:, 1].max()))))
        if tx_min > tx_max or ty_min > ty_max:
            continue

        p0, p1, p2 = tex_pts
        denom = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
        if abs(float(denom)) < 1e-8:
            continue

        xs = np.arange(tx_min, tx_max + 1, dtype=np.float32) + 0.5
        ys = np.arange(ty_min, ty_max + 1, dtype=np.float32) + 0.5
        grid_x, grid_y = np.meshgrid(xs, ys)
        w0 = (
            (p1[1] - p2[1]) * (grid_x - p2[0]) + (p2[0] - p1[0]) * (grid_y - p2[1])
        ) / denom
        w1 = (
            (p2[1] - p0[1]) * (grid_x - p2[0]) + (p0[0] - p2[0]) * (grid_y - p2[1])
        ) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not np.any(inside):
            continue

        proj_x = w0 * img_pts[0, 0] + w1 * img_pts[1, 0] + w2 * img_pts[2, 0]
        proj_y = w0 * img_pts[0, 1] + w1 * img_pts[1, 1] + w2 * img_pts[2, 1]

        local_output = output[ty_min : ty_max + 1, tx_min : tx_max + 1]
        local_coverage = coverage[ty_min : ty_max + 1, tx_min : tx_max + 1]

        ys_idx, xs_idx = np.where(inside)
        for row, col in zip(ys_idx.tolist(), xs_idx.tolist()):
            px = float(proj_x[row, col])
            py = float(proj_y[row, col])
            if px < tx0 or px > tx1 or py < ty0 or py > ty1:
                continue
            u = (px - tx0) / target_w
            v = (py - ty0) / target_h
            sx = clamp_int(sx0 + u * source_w_box, 0, source_w - 1)
            sy = clamp_int(sy0 + v * source_h_box, 0, source_h - 1)
            alpha = float(support[sy, sx]) * strength
            if alpha <= 1e-4:
                continue

            base_rgb = local_output[row, col, :3]
            patch_rgb = source_float[sy, sx, :3]
            local_output[row, col, :3] = base_rgb * (1.0 - alpha) + patch_rgb * alpha
            local_coverage[row, col] = max(local_coverage[row, col], alpha)

        output[ty_min : ty_max + 1, tx_min : tx_max + 1] = local_output
        coverage[ty_min : ty_max + 1, tx_min : tx_max + 1] = local_coverage

    return np.clip(output, 0, 255).astype(np.uint8), coverage


def expand_box(
    box: tuple[int, int, int, int],
    shape: tuple[int, int],
    scale_x: float,
    scale_y: float,
) -> tuple[int, int, int, int]:
    x0, y0, x1, y1 = box
    width = x1 - x0 + 1
    height = y1 - y0 + 1
    cx = 0.5 * (x0 + x1)
    cy = 0.5 * (y0 + y1)
    new_w = max(1.0, width * scale_x)
    new_h = max(1.0, height * scale_y)
    out_x0 = max(0, int(round(cx - 0.5 * new_w)))
    out_y0 = max(0, int(round(cy - 0.5 * new_h)))
    out_x1 = min(shape[1] - 1, int(round(cx + 0.5 * new_w)))
    out_y1 = min(shape[0] - 1, int(round(cy + 0.5 * new_h)))
    return out_x0, out_y0, out_x1, out_y1


def box_mask(
    shape: tuple[int, int],
    box: tuple[int, int, int, int],
) -> np.ndarray:
    mask = np.zeros(shape, dtype=bool)
    x0, y0, x1, y1 = box
    mask[y0 : y1 + 1, x0 : x1 + 1] = True
    return mask


def evaluate_patch_candidate(
    mesh: MeshData,
    projected_xy: np.ndarray,
    depth_axis: int,
    front_sign: int,
    candidate_faces: np.ndarray,
    eval_mask: np.ndarray,
    expected_mask: np.ndarray,
    source_rgb: np.ndarray,
    support_alpha: np.ndarray,
    support_box: tuple[int, int, int, int],
    base_texture: np.ndarray,
    strength: float,
) -> tuple[float, np.ndarray, np.ndarray]:
    if len(candidate_faces) == 0:
        empty_shape = expected_mask.shape
        return (
            -1e9,
            np.zeros(empty_shape, dtype=np.uint8),
            np.zeros(empty_shape, dtype=bool),
        )

    before_render, _ = render_texture_in_roi(
        mesh=mesh,
        projected_xy=projected_xy,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=eval_mask,
        base_texture=base_texture,
    )
    patched_texture, _ = bake_patch_to_texture_box_mapped(
        mesh=mesh,
        projected_xy=projected_xy,
        visible_faces=candidate_faces,
        source_rgb=source_rgb,
        support_alpha=support_alpha,
        source_box=support_box,
        target_box=support_box,
        base_texture=base_texture,
        strength=strength,
    )
    after_render, _ = render_texture_in_roi(
        mesh=mesh,
        projected_xy=projected_xy,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=eval_mask,
        base_texture=patched_texture,
    )

    diff = np.linalg.norm(
        after_render.astype(np.float32) - before_render.astype(np.float32),
        axis=2,
    )
    diff_mask = diff > 6.0
    diff_mask = ndimage.binary_closing(
        diff_mask,
        structure=np.ones((5, 5), dtype=bool),
        iterations=1,
    )
    diff_mask = ndimage.binary_opening(
        diff_mask,
        structure=np.ones((3, 3), dtype=bool),
        iterations=1,
    )

    expected_area = int(expected_mask.sum())
    if expected_area <= 0 or not np.any(diff_mask):
        return -1e9, after_render, diff_mask

    intersection = int((diff_mask & expected_mask).sum())
    union = int((diff_mask | expected_mask).sum())
    overlap_ratio = intersection / expected_area
    iou = intersection / max(1, union)
    spill = max(0, int(diff_mask.sum()) - intersection) / max(1, int(diff_mask.sum()))

    exp_y, exp_x = np.where(expected_mask)
    diff_y, diff_x = np.where(diff_mask)
    exp_center = np.array([float(exp_x.mean()), float(exp_y.mean())], dtype=np.float32)
    diff_center = np.array(
        [float(diff_x.mean()), float(diff_y.mean())], dtype=np.float32
    )
    diag = max(1.0, float(math.hypot(expected_mask.shape[1], expected_mask.shape[0])))
    center_penalty = float(np.linalg.norm(diff_center - exp_center)) / diag

    score = 2.2 * iou + 1.0 * overlap_ratio - 0.8 * spill - 1.2 * center_penalty
    return score, after_render, diff_mask


def select_best_front_patch_candidate(
    mesh: MeshData,
    projected_xy: np.ndarray,
    support_box: tuple[int, int, int, int],
    support_mask: np.ndarray,
    source_rgb: np.ndarray,
    support_alpha: np.ndarray,
    base_texture: np.ndarray,
    depth_axis: int,
    candidate_signs: list[int],
    strength: float,
) -> tuple[np.ndarray, int, dict, np.ndarray, np.ndarray, tuple[int, int, int, int]]:
    mask_shape = (int(support_mask.shape[0]), int(support_mask.shape[1]))
    eval_box = expand_box(support_box, mask_shape, scale_x=1.55, scale_y=1.55)
    eval_mask = box_mask(mask_shape, eval_box)
    expected_local = support_mask[
        eval_box[1] : eval_box[3] + 1, eval_box[0] : eval_box[2] + 1
    ]

    best_faces = np.empty((0,), dtype=np.int32)
    best_sign = candidate_signs[0]
    best_score = -1e9
    best_meta: dict[str, object] = {"score": best_score}
    best_render = np.zeros(
        (expected_local.shape[0], expected_local.shape[1], 3), dtype=np.uint8
    )
    best_diff = np.zeros(expected_local.shape, dtype=bool)

    for sign in candidate_signs:
        visible_faces = visible_faces_in_roi(
            mesh=mesh,
            projected_xy=projected_xy,
            depth_axis=depth_axis,
            front_sign=sign,
            roi_mask=support_mask,
        )
        components = connected_face_components(mesh, visible_faces)
        if not components:
            continue

        support_center = np.array(
            [
                (support_box[0] + support_box[2]) * 0.5,
                (support_box[1] + support_box[3]) * 0.5,
            ],
            dtype=np.float32,
        )
        ranked_components: list[tuple[float, np.ndarray]] = []
        for component in components:
            projected_center = projected_xy[mesh.faces[component]].mean(axis=(0, 1))
            dist = float(np.linalg.norm(projected_center - support_center))
            rank_score = len(component) - 0.8 * dist
            ranked_components.append((rank_score, component))
        ranked_components.sort(key=lambda item: item[0], reverse=True)

        for _, component in ranked_components[:6]:
            score, render_after, diff_mask = evaluate_patch_candidate(
                mesh=mesh,
                projected_xy=projected_xy,
                depth_axis=depth_axis,
                front_sign=sign,
                candidate_faces=component,
                eval_mask=eval_mask,
                expected_mask=expected_local,
                source_rgb=source_rgb,
                support_alpha=support_alpha,
                support_box=support_box,
                base_texture=base_texture,
                strength=strength,
            )
            if score > best_score:
                best_score = float(score)
                best_faces = component.astype(np.int32)
                best_sign = int(sign)
                best_render = render_after
                best_diff = diff_mask
                projected_center = projected_xy[mesh.faces[component]].mean(axis=(0, 1))
                best_meta = {
                    "score": float(score),
                    "front_sign": int(sign),
                    "component_faces": int(len(component)),
                    "visible_faces": int(len(visible_faces)),
                    "eval_box": list(eval_box),
                    "support_box": list(support_box),
                    "projected_centroid": [
                        float(projected_center[0]),
                        float(projected_center[1]),
                    ],
                }

    return best_faces, best_sign, best_meta, best_render, best_diff, eval_box


def debug_overlay(
    image: Image.Image,
    garment_box: tuple[int, int, int, int],
    chest_roi: tuple[int, int, int, int],
    seed_box: tuple[int, int, int, int],
    support_box: tuple[int, int, int, int],
) -> Image.Image:
    canvas = image.convert("RGB").copy()
    draw = ImageDraw.Draw(canvas)
    draw.rectangle(garment_box, outline=(0, 255, 0), width=3)
    draw.rectangle(chest_roi, outline=(0, 128, 255), width=3)
    draw.rectangle(seed_box, outline=(255, 128, 0), width=3)
    draw.rectangle(support_box, outline=(255, 0, 0), width=3)
    return canvas


def save_debug_images(
    debug_dir: Path,
    image_rgb: np.ndarray,
    garment_mask: np.ndarray,
    seed_mask: np.ndarray,
    support_mask: np.ndarray,
    support_alpha: np.ndarray,
    clean_rgb: np.ndarray,
    coverage: np.ndarray,
    overlay: Image.Image,
    original_base: np.ndarray,
    patched_base: np.ndarray,
    rendered_logo_view: np.ndarray | None = None,
    rendered_logo_mask: np.ndarray | None = None,
) -> None:
    debug_dir.mkdir(parents=True, exist_ok=True)
    Image.fromarray(image_rgb).save(debug_dir / "source_image.png")
    Image.fromarray((garment_mask.astype(np.uint8) * 255)).save(
        debug_dir / "garment_mask.png"
    )
    Image.fromarray((seed_mask.astype(np.uint8) * 255)).save(
        debug_dir / "logo_seed_mask.png"
    )
    Image.fromarray((support_mask.astype(np.uint8) * 255)).save(
        debug_dir / "logo_support_mask.png"
    )
    Image.fromarray(np.clip(support_alpha * 255.0, 0, 255).astype(np.uint8)).save(
        debug_dir / "logo_support_alpha.png"
    )
    Image.fromarray(clean_rgb).save(debug_dir / "clean_patch_fill.png")
    Image.fromarray(np.clip(coverage * 255.0, 0, 255).astype(np.uint8)).save(
        debug_dir / "texture_coverage.png"
    )
    overlay.save(debug_dir / "projection_boxes.png")
    Image.fromarray(original_base).save(debug_dir / "basecolor_original.png")
    Image.fromarray(patched_base).save(debug_dir / "basecolor_patched.png")
    if rendered_logo_view is not None:
        Image.fromarray(rendered_logo_view).save(
            debug_dir / "rendered_existing_logo.png"
        )
    if rendered_logo_mask is not None:
        Image.fromarray((rendered_logo_mask.astype(np.uint8) * 255)).save(
            debug_dir / "rendered_existing_logo_mask.png"
        )


def main() -> None:
    args = parse_args()

    image_path = Path(args.image)
    input_glb = Path(args.input_glb)
    output_glb = Path(args.output_glb)
    debug_dir = Path(args.debug_dir) if args.debug_dir else output_glb.with_suffix("")

    source_image = Image.open(image_path).convert("RGB")
    image_rgb = np.array(source_image)

    garment_mask = segment_garment(image_rgb, args.bg_threshold)
    seed_mask, garment_interior, garment_box, chest_roi = detect_logo_seed(
        image_rgb, garment_mask, args
    )
    support_mask, support_box = build_support_mask(seed_mask, garment_interior, args)
    support_alpha = feather_mask(support_mask, args.feather)
    clean_rgb = nearest_fill(image_rgb, support_mask)

    gltf, bin_chunk = read_glb(input_glb)
    mesh = primary_textured_mesh(gltf, bin_chunk)
    base_image = image_from_buffer_view(gltf, bin_chunk, mesh.base_color_image_index)
    base_array = np.array(
        base_image.convert("RGBA" if base_image.mode == "RGBA" else "RGB")
    )

    width_axis, height_axis, depth_axis, _ = choose_projection_axes(mesh.positions, 1)
    projected_xy = project_vertices_to_image(
        mesh.positions, garment_box, width_axis, height_axis
    )

    if args.front_sign in (-1, 1):
        candidate_signs = [int(args.front_sign)]
    else:
        candidate_signs = [-1, 1]

    (
        visible_faces,
        front_sign,
        selection_meta,
        selected_render_view,
        selected_render_mask,
        eval_box,
    ) = select_best_front_patch_candidate(
        mesh=mesh,
        projected_xy=projected_xy,
        support_box=support_box,
        support_mask=support_mask,
        source_rgb=image_rgb,
        support_alpha=support_alpha,
        base_texture=base_array,
        depth_axis=depth_axis,
        candidate_signs=candidate_signs,
        strength=args.strength,
    )
    if len(visible_faces) == 0:
        raise ValueError("Automatic front patch placement failed")

    patch_box = eval_box
    patch_mask = box_mask((support_mask.shape[0], support_mask.shape[1]), patch_box)
    patch_mask &= garment_interior
    patch_alpha = feather_mask(patch_mask, args.feather * 1.5)

    render_before, _ = render_texture_in_roi(
        mesh=mesh,
        projected_xy=projected_xy,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=patch_mask,
        base_texture=base_array,
    )

    patched_base, coverage = bake_patch_to_texture_box_mapped(
        mesh=mesh,
        projected_xy=projected_xy,
        visible_faces=visible_faces,
        source_rgb=image_rgb,
        support_alpha=patch_alpha,
        source_box=patch_box,
        target_box=patch_box,
        base_texture=base_array,
        strength=args.strength,
    )

    render_after, _ = render_texture_in_roi(
        mesh=mesh,
        projected_xy=projected_xy,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=patch_mask,
        base_texture=patched_base,
    )
    render_diff = (
        np.linalg.norm(
            render_after.astype(np.float32) - render_before.astype(np.float32),
            axis=2,
        )
        > 6.0
    )
    render_diff = ndimage.binary_closing(
        render_diff,
        structure=np.ones((5, 5), dtype=bool),
        iterations=1,
    )

    if base_image.mode == "RGBA":
        patched_image = Image.fromarray(patched_base, mode="RGBA")
    else:
        patched_image = Image.fromarray(patched_base[:, :, :3], mode="RGB")

    image_bytes = io.BytesIO()
    patched_image.save(image_bytes, format="PNG")
    write_glb_with_replaced_views(
        gltf,
        bin_chunk,
        {mesh.base_color_buffer_view_index: image_bytes.getvalue()},
        output_glb,
    )

    seed_box = bounding_box(seed_mask)
    overlay = debug_overlay(source_image, garment_box, chest_roi, seed_box, support_box)
    save_debug_images(
        debug_dir=debug_dir,
        image_rgb=image_rgb,
        garment_mask=garment_mask,
        seed_mask=seed_mask,
        support_mask=support_mask,
        support_alpha=support_alpha,
        clean_rgb=clean_rgb,
        coverage=coverage,
        overlay=overlay,
        original_base=base_array,
        patched_base=patched_base,
        rendered_logo_view=render_after,
        rendered_logo_mask=render_diff,
    )

    meta = {
        "image": str(image_path),
        "input_glb": str(input_glb),
        "output_glb": str(output_glb),
        "mode": args.mode,
        "strength": args.strength,
        "front_sign": front_sign,
        "axes": {
            "width": width_axis,
            "height": height_axis,
            "depth": depth_axis,
        },
        "visible_faces": int(len(visible_faces)),
        "selection": selection_meta,
        "garment_box": list(garment_box),
        "seed_box": list(seed_box),
        "support_box": list(support_box),
        "target_box": list(patch_box),
        "eval_box": list(eval_box),
    }
    debug_dir.mkdir(parents=True, exist_ok=True)
    (debug_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print(f"Patched GLB written to: {output_glb}")
    print(f"Debug outputs written to: {debug_dir}")
    print(f"Visible faces used: {len(visible_faces)}")
    print(
        f"Front sign: {front_sign}  axes(width,height,depth)=({width_axis},{height_axis},{depth_axis})"
    )
    print(f"Selected component score: {selection_meta.get('score'):.4f}")


if __name__ == "__main__":
    main()
