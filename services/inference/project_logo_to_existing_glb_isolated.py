#!/usr/bin/env python3
"""
Project a front logo onto a textured GLB while isolating the chosen front faces
into their own UV region. This prevents inner-shell / shared-UV contamination.

It keeps the mesh geometry, does not touch rigging code, and rewrites only the
static mesh buffers + textures inside the GLB.
"""

from __future__ import annotations

import argparse
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from project_logo_to_existing_glb import (
    GLB_MAGIC,
    BIN_CHUNK_TYPE,
    JSON_CHUNK_TYPE,
    MeshData,
    box_mask,
    build_support_mask,
    choose_projection_axes,
    connected_face_components,
    detect_logo_seed,
    expand_box,
    feather_mask,
    image_from_buffer_view,
    project_vertices_to_image,
    read_glb,
    render_texture_in_roi,
    segment_garment,
    select_best_front_patch_candidate,
    primary_textured_mesh,
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Project logo with isolated front UVs")
    parser.add_argument("--image", required=True)
    parser.add_argument("--input-glb", required=True)
    parser.add_argument("--output-glb", required=True)
    parser.add_argument("--debug-dir", default=None)
    parser.add_argument("--strength", type=float, default=1.0)
    parser.add_argument("--seed-threshold", type=float, default=30.0)
    parser.add_argument("--bg-threshold", type=float, default=18.0)
    parser.add_argument("--front-sign", type=int, choices=[-1, 1], default=0)
    parser.add_argument("--roi-left", type=float, default=0.33)
    parser.add_argument("--roi-right", type=float, default=0.67)
    parser.add_argument("--roi-top", type=float, default=0.18)
    parser.add_argument("--roi-bottom", type=float, default=0.68)
    parser.add_argument("--pad-x", type=float, default=0.45)
    parser.add_argument("--pad-top", type=float, default=0.18)
    parser.add_argument("--pad-bottom", type=float, default=0.55)
    parser.add_argument("--feather", type=float, default=10.0)
    return parser.parse_args()


def align4(length: int) -> int:
    return (length + 3) & ~3


def pad_bytes(data: bytes, byte: bytes = b"\x00") -> bytes:
    padding = align4(len(data)) - len(data)
    if padding <= 0:
        return data
    return data + byte * padding


def add_chunk(
    blob: bytearray,
    view_defs: list[dict],
    raw: bytes,
    target: int | None = None,
) -> int:
    while len(blob) % 4 != 0:
        blob.extend(b"\x00")
    offset = len(blob)
    blob.extend(raw)
    index = len(view_defs) if target is None else target
    view = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
    if target is None:
        view_defs.append(view)
    else:
        view_defs[target] = view
    return index


def enlarge_texture_with_patch(
    image: Image.Image,
    patch_rgb: np.ndarray,
) -> tuple[Image.Image, tuple[float, float, float, float]]:
    base = image.convert("RGBA")
    base_np = np.array(base)
    h, w = base_np.shape[:2]
    out = np.zeros((h * 2, w, 4), dtype=np.uint8)
    out[:h] = base_np

    patch_img = Image.fromarray(patch_rgb.astype(np.uint8), mode="RGB").convert("RGBA")
    patch_resized = np.array(patch_img.resize((w, h), Image.Resampling.LANCZOS))
    out[h:] = patch_resized

    # glTF UV origin is bottom-left while image rows start at the top.
    # The patch is written into the lower half of the image array, which
    # corresponds to UV V in [0.0, 0.5].
    region = (0.0, 0.0, 1.0, 0.5)
    return Image.fromarray(out, mode="RGBA"), region


def enlarge_mr_texture(image: Image.Image | None) -> Image.Image | None:
    if image is None:
        return None
    rgba = image.convert("RGBA")
    arr = np.array(rgba)
    h, w = arr.shape[:2]
    out = np.zeros((h * 2, w, 4), dtype=np.uint8)
    out[:h] = arr
    out[h:] = arr
    return Image.fromarray(out, mode="RGBA")


def duplicate_selected_faces(
    mesh: MeshData,
    projected_xy: np.ndarray,
    selected_faces: np.ndarray,
    image_box: tuple[int, int, int, int],
    uv_region: tuple[float, float, float, float],
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    positions = mesh.positions.astype(np.float32).copy()
    normals = mesh.normals.astype(np.float32).copy()
    uvs = mesh.uvs.astype(np.float32).copy()
    faces = mesh.faces.astype(np.int32).copy()
    projected = projected_xy.astype(np.float32).copy()

    selected_faces = np.unique(selected_faces.astype(np.int32))
    selected_vertices = np.unique(faces[selected_faces].reshape(-1))
    duplicate_start = len(positions)
    duplicate_indices = np.arange(
        duplicate_start, duplicate_start + len(selected_vertices), dtype=np.int32
    )
    vertex_map = {
        int(old): int(new)
        for old, new in zip(selected_vertices.tolist(), duplicate_indices.tolist())
    }

    positions = np.concatenate([positions, positions[selected_vertices]], axis=0)
    normals = np.concatenate([normals, normals[selected_vertices]], axis=0)
    projected = np.concatenate([projected, projected[selected_vertices]], axis=0)

    x0, y0, x1, y1 = image_box
    width = max(1.0, float(x1 - x0))
    height = max(1.0, float(y1 - y0))
    u0, v0, u1, v1 = uv_region
    uv_width = max(1e-6, u1 - u0)
    uv_height = max(1e-6, v1 - v0)

    selected_proj = projected_xy[selected_vertices]
    new_uvs = np.empty((len(selected_vertices), 2), dtype=np.float32)
    new_uvs[:, 0] = u0 + ((selected_proj[:, 0] - x0) / width) * uv_width
    # glTF UV origin is bottom-left
    new_uvs[:, 1] = v0 + (1.0 - ((selected_proj[:, 1] - y0) / height)) * uv_height
    new_uvs = np.clip(new_uvs, 0.0, 1.0)

    uvs = np.concatenate([uvs, new_uvs], axis=0)
    for face_index in selected_faces.tolist():
        faces[face_index] = np.array(
            [vertex_map[int(v)] for v in faces[face_index]], dtype=np.int32
        )

    return positions, normals, uvs, faces, projected


def face_overlaps_box(
    projected_xy: np.ndarray,
    faces: np.ndarray,
    face_indices: np.ndarray,
    box: tuple[int, int, int, int],
) -> np.ndarray:
    if len(face_indices) == 0:
        return np.empty((0,), dtype=np.int32)

    x0, y0, x1, y1 = box
    tri_xy = projected_xy[faces[face_indices]]
    bb_min_x = np.floor(tri_xy[:, :, 0].min(axis=1)).astype(np.int32)
    bb_max_x = np.ceil(tri_xy[:, :, 0].max(axis=1)).astype(np.int32)
    bb_min_y = np.floor(tri_xy[:, :, 1].min(axis=1)).astype(np.int32)
    bb_max_y = np.ceil(tri_xy[:, :, 1].max(axis=1)).astype(np.int32)
    overlap = (bb_max_x >= x0) & (bb_min_x <= x1) & (bb_max_y >= y0) & (bb_min_y <= y1)
    return face_indices[overlap]


def face_centers_in_box(
    projected_xy: np.ndarray,
    faces: np.ndarray,
    face_indices: np.ndarray,
    box: tuple[int, int, int, int],
) -> np.ndarray:
    if len(face_indices) == 0:
        return np.empty((0,), dtype=np.int32)

    x0, y0, x1, y1 = box
    centers = projected_xy[faces[face_indices]].mean(axis=1)
    inside = (
        (centers[:, 0] >= x0)
        & (centers[:, 0] <= x1)
        & (centers[:, 1] >= y0)
        & (centers[:, 1] <= y1)
    )
    return face_indices[inside]


def polygon_area(points: np.ndarray) -> float:
    if len(points) < 3:
        return 0.0
    x = points[:, 0]
    y = points[:, 1]
    return 0.5 * abs(float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))))


def clip_polygon_axis(
    points: np.ndarray,
    axis: int,
    bound: float,
    keep_greater: bool,
) -> np.ndarray:
    if len(points) == 0:
        return points

    output: list[np.ndarray] = []
    prev = points[-1]
    prev_inside = (prev[axis] >= bound) if keep_greater else (prev[axis] <= bound)
    for curr in points:
        curr_inside = (curr[axis] >= bound) if keep_greater else (curr[axis] <= bound)
        if curr_inside != prev_inside:
            delta = curr - prev
            denom = delta[axis]
            if abs(float(denom)) > 1e-8:
                t = (bound - prev[axis]) / denom
                output.append(prev + t * delta)
        if curr_inside:
            output.append(curr)
        prev = curr
        prev_inside = curr_inside
    return np.array(output, dtype=np.float32)


def triangle_box_overlap_ratio(
    triangle: np.ndarray,
    box: tuple[int, int, int, int],
) -> float:
    tri = np.array(triangle, dtype=np.float32)
    tri_area = polygon_area(tri)
    if tri_area <= 1e-8:
        return 0.0

    x0, y0, x1, y1 = box
    poly = clip_polygon_axis(tri, axis=0, bound=float(x0), keep_greater=True)
    poly = clip_polygon_axis(poly, axis=0, bound=float(x1), keep_greater=False)
    poly = clip_polygon_axis(poly, axis=1, bound=float(y0), keep_greater=True)
    poly = clip_polygon_axis(poly, axis=1, bound=float(y1), keep_greater=False)
    clipped_area = polygon_area(poly)
    return clipped_area / tri_area


def face_overlap_ratio_filter(
    projected_xy: np.ndarray,
    faces: np.ndarray,
    face_indices: np.ndarray,
    box: tuple[int, int, int, int],
    threshold: float,
) -> np.ndarray:
    kept: list[int] = []
    for face_index in face_indices.astype(np.int32).tolist():
        ratio = triangle_box_overlap_ratio(projected_xy[faces[face_index]], box)
        if ratio >= threshold:
            kept.append(face_index)
    return np.array(kept, dtype=np.int32)


def build_static_glb(
    gltf: dict,
    positions: np.ndarray,
    normals: np.ndarray,
    uvs: np.ndarray,
    faces: np.ndarray,
    base_image: Image.Image,
    mr_image: Image.Image | None,
    output_path: Path,
) -> None:
    new_gltf = json.loads(json.dumps(gltf))
    primitive = new_gltf["meshes"][0]["primitives"][0]

    buffer_blob = bytearray()
    buffer_views: list[dict] = []
    accessors: list[dict] = []

    index_bytes = faces.astype(np.uint32).reshape(-1).tobytes()
    index_view = add_chunk(buffer_blob, buffer_views, index_bytes)
    accessors.append(
        {
            "bufferView": index_view,
            "componentType": 5125,
            "count": int(faces.size),
            "type": "SCALAR",
            "min": [int(faces.min())],
            "max": [int(faces.max())],
        }
    )

    pos_view = add_chunk(
        buffer_blob, buffer_views, positions.astype(np.float32).tobytes()
    )
    accessors.append(
        {
            "bufferView": pos_view,
            "componentType": 5126,
            "count": int(len(positions)),
            "type": "VEC3",
            "min": positions.min(axis=0).astype(float).tolist(),
            "max": positions.max(axis=0).astype(float).tolist(),
        }
    )

    norm_view = add_chunk(
        buffer_blob, buffer_views, normals.astype(np.float32).tobytes()
    )
    accessors.append(
        {
            "bufferView": norm_view,
            "componentType": 5126,
            "count": int(len(normals)),
            "type": "VEC3",
            "min": normals.min(axis=0).astype(float).tolist(),
            "max": normals.max(axis=0).astype(float).tolist(),
        }
    )

    uv_view = add_chunk(buffer_blob, buffer_views, uvs.astype(np.float32).tobytes())
    accessors.append(
        {
            "bufferView": uv_view,
            "componentType": 5126,
            "count": int(len(uvs)),
            "type": "VEC2",
            "min": uvs.min(axis=0).astype(float).tolist(),
            "max": uvs.max(axis=0).astype(float).tolist(),
        }
    )

    primitive["indices"] = 0
    primitive["attributes"] = {"POSITION": 1, "NORMAL": 2, "TEXCOORD_0": 3}
    new_gltf["accessors"] = accessors

    images = new_gltf.get("images", [])
    if len(images) < 1:
        images = [{"mimeType": "image/png"}]
    while len(images) < 2:
        images.append({"mimeType": "image/png"})
    new_gltf["images"] = images

    base_bytes = io.BytesIO()
    base_image.save(base_bytes, format="PNG")
    base_view = add_chunk(buffer_blob, buffer_views, base_bytes.getvalue())
    new_gltf["images"][0] = {"bufferView": base_view, "mimeType": "image/png"}

    if mr_image is not None and len(new_gltf.get("textures", [])) > 1:
        mr_bytes = io.BytesIO()
        mr_image.save(mr_bytes, format="PNG")
        mr_view = add_chunk(buffer_blob, buffer_views, mr_bytes.getvalue())
        new_gltf["images"][1] = {"bufferView": mr_view, "mimeType": "image/png"}

    new_gltf["bufferViews"] = buffer_views
    new_gltf["buffers"] = [{"byteLength": len(buffer_blob)}]

    bin_chunk = pad_bytes(bytes(buffer_blob), b"\x00")
    new_gltf["buffers"][0]["byteLength"] = len(bin_chunk)
    json_bytes = pad_bytes(
        json.dumps(new_gltf, separators=(",", ":")).encode("utf-8"), b" "
    )
    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_chunk)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as f:
        f.write(struct.pack("<III", GLB_MAGIC, 2, total_length))
        f.write(struct.pack("<II", len(json_bytes), JSON_CHUNK_TYPE))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_chunk), BIN_CHUNK_TYPE))
        f.write(bin_chunk)


def main() -> None:
    args = parse_args()
    image_path = Path(args.image)
    input_glb = Path(args.input_glb)
    output_glb = Path(args.output_glb)
    debug_dir = Path(args.debug_dir) if args.debug_dir else output_glb.with_suffix("")
    debug_dir.mkdir(parents=True, exist_ok=True)

    source_image = Image.open(image_path).convert("RGB")
    source_rgb = np.array(source_image)

    garment_mask = segment_garment(source_rgb, args.bg_threshold)
    seed_mask, garment_interior, garment_box, chest_roi = detect_logo_seed(
        source_rgb, garment_mask, args
    )
    support_mask, support_box = build_support_mask(seed_mask, garment_interior, args)
    support_alpha = feather_mask(support_mask, args.feather)

    gltf, bin_chunk = read_glb(input_glb)
    mesh = primary_textured_mesh(gltf, bin_chunk)
    base_image = image_from_buffer_view(gltf, bin_chunk, mesh.base_color_image_index)
    mr_image = None
    material = gltf["materials"][mesh.material_index]
    pmr = material.get("pbrMetallicRoughness", {})
    if pmr.get("metallicRoughnessTexture") is not None:
        mr_tex_idx = pmr["metallicRoughnessTexture"]["index"]
        mr_image_idx = gltf["textures"][mr_tex_idx]["source"]
        mr_image = image_from_buffer_view(gltf, bin_chunk, mr_image_idx)

    width_axis, height_axis, depth_axis, _ = choose_projection_axes(mesh.positions, 1)
    projected_xy = project_vertices_to_image(
        mesh.positions, garment_box, width_axis, height_axis
    )
    candidate_signs = [int(args.front_sign)] if args.front_sign in (-1, 1) else [-1, 1]
    selected_faces, front_sign, selection_meta, render_after, diff_mask, eval_box = (
        select_best_front_patch_candidate(
            mesh=mesh,
            projected_xy=projected_xy,
            support_box=support_box,
            support_mask=support_mask,
            source_rgb=source_rgb,
            support_alpha=support_alpha,
            base_texture=np.array(base_image.convert("RGBA")),
            depth_axis=depth_axis,
            candidate_signs=candidate_signs,
            strength=args.strength,
        )
    )
    if len(selected_faces) == 0:
        raise ValueError("Failed to select front-facing faces")

    patch_box = expand_box(
        support_box,
        (int(support_mask.shape[0]), int(support_mask.shape[1])),
        scale_x=1.05,
        scale_y=1.08,
    )
    local_faces = face_centers_in_box(
        projected_xy, mesh.faces, selected_faces, patch_box
    )
    if len(local_faces) > 0:
        local_faces = face_overlap_ratio_filter(
            projected_xy,
            mesh.faces,
            local_faces,
            patch_box,
            threshold=0.60,
        )
    if len(local_faces) == 0:
        local_faces = face_overlaps_box(
            projected_xy, mesh.faces, selected_faces, patch_box
        )
    local_components = connected_face_components(mesh, local_faces)
    if local_components:
        patch_center = np.array(
            [(patch_box[0] + patch_box[2]) * 0.5, (patch_box[1] + patch_box[3]) * 0.5],
            dtype=np.float32,
        )
        best_local = local_components[0]
        best_score = -1e9
        for component in local_components:
            projected_center = projected_xy[mesh.faces[component]].mean(axis=(0, 1))
            dist = float(np.linalg.norm(projected_center - patch_center))
            score = len(component) - 0.2 * dist
            if score > best_score:
                best_score = score
                best_local = component
        selected_faces = best_local.astype(np.int32)

    patch_mask = box_mask((support_mask.shape[0], support_mask.shape[1]), patch_box)
    patch_mask &= garment_interior
    patch_rgb = source_rgb.copy()
    patch_rgb[~patch_mask] = 0
    patch_region = patch_rgb[
        patch_box[1] : patch_box[3] + 1, patch_box[0] : patch_box[2] + 1
    ]
    isolated_base, uv_region = enlarge_texture_with_patch(base_image, patch_region)
    isolated_mr = enlarge_mr_texture(mr_image)

    positions, normals, uvs, faces, projected_xy_isolated = duplicate_selected_faces(
        mesh=mesh,
        projected_xy=projected_xy,
        selected_faces=selected_faces,
        image_box=patch_box,
        uv_region=uv_region,
    )

    build_static_glb(
        gltf=gltf,
        positions=positions,
        normals=normals,
        uvs=uvs,
        faces=faces,
        base_image=isolated_base,
        mr_image=isolated_mr,
        output_path=output_glb,
    )

    isolated_mesh = MeshData(
        positions=positions,
        normals=normals,
        uvs=uvs,
        faces=faces,
        material_index=mesh.material_index,
        base_color_texture_index=mesh.base_color_texture_index,
        base_color_image_index=mesh.base_color_image_index,
        base_color_buffer_view_index=mesh.base_color_buffer_view_index,
    )
    render_eval, _ = render_texture_in_roi(
        mesh=isolated_mesh,
        projected_xy=projected_xy_isolated,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_mask=patch_mask,
        base_texture=np.array(isolated_base.convert("RGBA")),
    )

    Image.fromarray(render_eval).save(debug_dir / "render_after.png")
    Image.fromarray((diff_mask.astype(np.uint8) * 255)).save(
        debug_dir / "selected_diff_mask.png"
    )
    Image.fromarray(np.array(isolated_base.convert("RGBA"))).save(
        debug_dir / "isolated_base.png"
    )

    meta = {
        "image": str(image_path),
        "input_glb": str(input_glb),
        "output_glb": str(output_glb),
        "front_sign": int(front_sign),
        "selected_faces": int(len(selected_faces)),
        "selection": selection_meta,
        "support_box": list(support_box),
        "eval_box": list(eval_box),
        "patch_box": list(patch_box),
        "uv_region": list(uv_region),
        "duplicated_vertices": int(
            len(np.unique(mesh.faces[selected_faces].reshape(-1)))
        ),
        "base_texture_size": list(isolated_base.size),
    }
    (debug_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print(f"Patched GLB written to: {output_glb}")
    print(f"Debug outputs written to: {debug_dir}")
    print(f"Selected faces: {len(selected_faces)}")
    print(f"Front sign: {front_sign}")


if __name__ == "__main__":
    main()
