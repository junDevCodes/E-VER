#!/usr/bin/env python3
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

from project_logo_to_existing_glb import (  # noqa: E402
    BIN_CHUNK_TYPE,
    GLB_MAGIC,
    JSON_CHUNK_TYPE,
    box_mask,
    build_support_mask,
    choose_projection_axes,
    detect_logo_seed,
    feather_mask,
    image_from_buffer_view,
    project_vertices_to_image,
    read_glb,
    segment_garment,
    select_best_front_patch_candidate,
    primary_textured_mesh,
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Add logo as isolated overlay primitive"
    )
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
    parser.add_argument("--grid-step", type=int, default=8)
    parser.add_argument("--offset", type=float, default=0.0015)
    return parser.parse_args()


def align4(value: int) -> int:
    return (value + 3) & ~3


def pad_bytes(data: bytes, pad_byte: bytes = b"\x00") -> bytes:
    padding = align4(len(data)) - len(data)
    return data + pad_byte * padding if padding > 0 else data


def render_surface_map(
    positions: np.ndarray,
    normals: np.ndarray,
    faces: np.ndarray,
    projected_xy: np.ndarray,
    face_indices: np.ndarray,
    depth_axis: int,
    front_sign: int,
    roi_box: tuple[int, int, int, int],
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    x0, y0, x1, y1 = roi_box
    h = y1 - y0 + 1
    w = x1 - x0 + 1
    zbuf = np.full((h, w), -np.inf, dtype=np.float32)
    face_buf = np.full((h, w), -1, dtype=np.int32)
    bary = np.zeros((h, w, 3), dtype=np.float32)

    face_normals = normals[faces[face_indices]].mean(axis=1)
    face_normals /= np.maximum(
        np.linalg.norm(face_normals, axis=1, keepdims=True), 1e-12
    )
    front_mask = face_normals[:, depth_axis] * front_sign > 0.2
    local_faces = face_indices[front_mask]

    for face_index in local_faces.astype(np.int32).tolist():
        tri = projected_xy[faces[face_index]]
        depths = positions[faces[face_index], depth_axis] * front_sign
        bx0 = max(x0, int(np.floor(float(tri[:, 0].min()))))
        bx1 = min(x1, int(np.ceil(float(tri[:, 0].max()))))
        by0 = max(y0, int(np.floor(float(tri[:, 1].min()))))
        by1 = min(y1, int(np.ceil(float(tri[:, 1].max()))))
        if bx0 > bx1 or by0 > by1:
            continue

        p0, p1, p2 = tri
        denom = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1])
        if abs(float(denom)) < 1e-8:
            continue

        xs = np.arange(bx0, bx1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(by0, by1 + 1, dtype=np.float32) + 0.5
        gx, gy = np.meshgrid(xs, ys)
        w0 = ((p1[1] - p2[1]) * (gx - p2[0]) + (p2[0] - p1[0]) * (gy - p2[1])) / denom
        w1 = ((p2[1] - p0[1]) * (gx - p2[0]) + (p0[0] - p2[0]) * (gy - p2[1])) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not np.any(inside):
            continue

        depth = w0 * depths[0] + w1 * depths[1] + w2 * depths[2]
        sl_y = slice(by0 - y0, by1 - y0 + 1)
        sl_x = slice(bx0 - x0, bx1 - x0 + 1)
        cur = zbuf[sl_y, sl_x]
        win = inside & (depth > cur)
        if not np.any(win):
            continue

        z_reg = zbuf[sl_y, sl_x]
        f_reg = face_buf[sl_y, sl_x]
        b_reg = bary[sl_y, sl_x]
        z_reg[win] = depth[win]
        f_reg[win] = face_index
        b_reg[..., 0][win] = w0[win]
        b_reg[..., 1][win] = w1[win]
        b_reg[..., 2][win] = w2[win]
        zbuf[sl_y, sl_x] = z_reg
        face_buf[sl_y, sl_x] = f_reg
        bary[sl_y, sl_x] = b_reg

    return face_buf, bary, zbuf


def build_overlay_grid(
    positions: np.ndarray,
    normals: np.ndarray,
    faces: np.ndarray,
    face_buf: np.ndarray,
    bary: np.ndarray,
    roi_box: tuple[int, int, int, int],
    patch_mask: np.ndarray,
    grid_step: int,
    offset: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    x0, y0, x1, y1 = roi_box
    local_mask = patch_mask[y0 : y1 + 1, x0 : x1 + 1]
    h, w = face_buf.shape
    xs = list(range(0, w, grid_step))
    ys = list(range(0, h, grid_step))
    if xs[-1] != w - 1:
        xs.append(w - 1)
    if ys[-1] != h - 1:
        ys.append(h - 1)

    vertex_map: dict[tuple[int, int], int] = {}
    verts: list[np.ndarray] = []
    norms: list[np.ndarray] = []
    uvs: list[np.ndarray] = []

    def add_sample(ix: int, iy: int) -> int | None:
        key = (ix, iy)
        if key in vertex_map:
            return vertex_map[key]
        if not local_mask[iy, ix]:
            return None
        face_index = int(face_buf[iy, ix])
        if face_index < 0:
            return None
        weights = bary[iy, ix]
        tri = faces[face_index]
        pos = (
            weights[0] * positions[tri[0]]
            + weights[1] * positions[tri[1]]
            + weights[2] * positions[tri[2]]
        )
        normal = (
            weights[0] * normals[tri[0]]
            + weights[1] * normals[tri[1]]
            + weights[2] * normals[tri[2]]
        )
        normal = normal / max(np.linalg.norm(normal), 1e-12)
        pos = pos + normal * offset
        u = ix / max(1, w - 1)
        v = 1.0 - (iy / max(1, h - 1))
        vertex_map[key] = len(verts)
        verts.append(pos.astype(np.float32))
        norms.append(normal.astype(np.float32))
        uvs.append(np.array([u, v], dtype=np.float32))
        return vertex_map[key]

    triangles: list[list[int]] = []
    for y_idx in range(len(ys) - 1):
        for x_idx in range(len(xs) - 1):
            a = add_sample(xs[x_idx], ys[y_idx])
            b = add_sample(xs[x_idx + 1], ys[y_idx])
            c = add_sample(xs[x_idx], ys[y_idx + 1])
            d = add_sample(xs[x_idx + 1], ys[y_idx + 1])
            if a is not None and b is not None and c is not None:
                triangles.append([a, c, b])
            if b is not None and c is not None and d is not None:
                triangles.append([b, c, d])

    return (
        np.array(verts, dtype=np.float32),
        np.array(norms, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(triangles, dtype=np.uint32),
    )


def append_glb_overlay(
    gltf: dict,
    bin_chunk: bytes,
    overlay_positions: np.ndarray,
    overlay_normals: np.ndarray,
    overlay_uvs: np.ndarray,
    overlay_faces: np.ndarray,
    overlay_texture: Image.Image,
    output_path: Path,
) -> None:
    new_gltf = json.loads(json.dumps(gltf))
    new_bin = bytearray(bin_chunk)
    buffer_views = new_gltf["bufferViews"]
    accessors = new_gltf["accessors"]
    materials = new_gltf.setdefault("materials", [])
    textures = new_gltf.setdefault("textures", [])
    images = new_gltf.setdefault("images", [])

    def append_view(raw: bytes) -> int:
        while len(new_bin) % 4 != 0:
            new_bin.extend(b"\x00")
        offset = len(new_bin)
        new_bin.extend(raw)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(raw)})
        return len(buffer_views) - 1

    idx_view = append_view(overlay_faces.reshape(-1).astype(np.uint32).tobytes())
    accessors.append(
        {
            "bufferView": idx_view,
            "componentType": 5125,
            "count": int(overlay_faces.size),
            "type": "SCALAR",
            "min": [int(overlay_faces.min())],
            "max": [int(overlay_faces.max())],
        }
    )
    idx_acc = len(accessors) - 1

    pos_view = append_view(overlay_positions.astype(np.float32).tobytes())
    accessors.append(
        {
            "bufferView": pos_view,
            "componentType": 5126,
            "count": int(len(overlay_positions)),
            "type": "VEC3",
            "min": overlay_positions.min(axis=0).astype(float).tolist(),
            "max": overlay_positions.max(axis=0).astype(float).tolist(),
        }
    )
    pos_acc = len(accessors) - 1

    norm_view = append_view(overlay_normals.astype(np.float32).tobytes())
    accessors.append(
        {
            "bufferView": norm_view,
            "componentType": 5126,
            "count": int(len(overlay_normals)),
            "type": "VEC3",
            "min": overlay_normals.min(axis=0).astype(float).tolist(),
            "max": overlay_normals.max(axis=0).astype(float).tolist(),
        }
    )
    norm_acc = len(accessors) - 1

    uv_view = append_view(overlay_uvs.astype(np.float32).tobytes())
    accessors.append(
        {
            "bufferView": uv_view,
            "componentType": 5126,
            "count": int(len(overlay_uvs)),
            "type": "VEC2",
            "min": overlay_uvs.min(axis=0).astype(float).tolist(),
            "max": overlay_uvs.max(axis=0).astype(float).tolist(),
        }
    )
    uv_acc = len(accessors) - 1

    tex_bytes = io.BytesIO()
    overlay_texture.save(tex_bytes, format="PNG")
    tex_view = append_view(tex_bytes.getvalue())
    images.append({"bufferView": tex_view, "mimeType": "image/png"})
    image_idx = len(images) - 1
    textures.append({"source": image_idx})
    tex_idx = len(textures) - 1
    materials.append(
        {
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": tex_idx},
                "metallicFactor": 0.0,
                "roughnessFactor": 1.0,
            },
            "alphaMode": "BLEND",
            "doubleSided": False,
        }
    )
    mat_idx = len(materials) - 1

    overlay_primitive = {
        "attributes": {"POSITION": pos_acc, "NORMAL": norm_acc, "TEXCOORD_0": uv_acc},
        "indices": idx_acc,
        "mode": 4,
        "material": mat_idx,
    }
    new_gltf["meshes"][0]["primitives"].append(overlay_primitive)
    new_gltf["buffers"][0]["byteLength"] = len(new_bin)

    json_bytes = pad_bytes(
        json.dumps(new_gltf, separators=(",", ":")).encode("utf-8"), b" "
    )
    bin_bytes = pad_bytes(bytes(new_bin), b"\x00")
    new_gltf["buffers"][0]["byteLength"] = len(bin_bytes)
    json_bytes = pad_bytes(
        json.dumps(new_gltf, separators=(",", ":")).encode("utf-8"), b" "
    )
    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as f:
        f.write(struct.pack("<III", GLB_MAGIC, 2, total_length))
        f.write(struct.pack("<II", len(json_bytes), JSON_CHUNK_TYPE))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_bytes), BIN_CHUNK_TYPE))
        f.write(bin_bytes)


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
    seed_mask, garment_interior, garment_box, _ = detect_logo_seed(
        source_rgb, garment_mask, args
    )
    support_mask, support_box = build_support_mask(seed_mask, garment_interior, args)
    support_alpha = feather_mask(support_mask, args.feather)

    gltf, bin_chunk = read_glb(input_glb)
    mesh = primary_textured_mesh(gltf, bin_chunk)
    base_image = image_from_buffer_view(gltf, bin_chunk, mesh.base_color_image_index)
    width_axis, height_axis, depth_axis, _ = choose_projection_axes(mesh.positions, 1)
    projected_xy = project_vertices_to_image(
        mesh.positions, garment_box, width_axis, height_axis
    )
    candidate_signs = [int(args.front_sign)] if args.front_sign in (-1, 1) else [-1, 1]
    selected_faces, front_sign, selection_meta, _, _, eval_box = (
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
        raise ValueError("Failed to choose front shell")

    patch_box = eval_box
    patch_mask = box_mask((support_mask.shape[0], support_mask.shape[1]), patch_box)
    patch_mask &= garment_interior
    face_buf, bary, _ = render_surface_map(
        positions=mesh.positions,
        normals=mesh.normals,
        faces=mesh.faces,
        projected_xy=projected_xy,
        face_indices=selected_faces,
        depth_axis=depth_axis,
        front_sign=front_sign,
        roi_box=patch_box,
    )
    overlay_positions, overlay_normals, overlay_uvs, overlay_faces = build_overlay_grid(
        positions=mesh.positions,
        normals=mesh.normals,
        faces=mesh.faces,
        face_buf=face_buf,
        bary=bary,
        roi_box=patch_box,
        patch_mask=patch_mask,
        grid_step=args.grid_step,
        offset=args.offset,
    )
    if len(overlay_positions) == 0 or len(overlay_faces) == 0:
        raise ValueError("Overlay mesh generation failed")

    local_patch = source_rgb[
        patch_box[1] : patch_box[3] + 1, patch_box[0] : patch_box[2] + 1
    ].copy()
    local_patch_mask = patch_mask[
        patch_box[1] : patch_box[3] + 1, patch_box[0] : patch_box[2] + 1
    ]
    local_seed = seed_mask[
        patch_box[1] : patch_box[3] + 1, patch_box[0] : patch_box[2] + 1
    ]
    alpha_bg = feather_mask(local_patch_mask, args.feather * 2.5) * 0.28
    alpha_logo = feather_mask(local_seed, max(1.0, args.feather * 0.45))
    local_alpha = np.maximum(alpha_bg, alpha_logo)
    overlay_rgba = np.zeros(
        (local_patch.shape[0], local_patch.shape[1], 4), dtype=np.uint8
    )
    overlay_rgba[:, :, :3] = local_patch
    overlay_rgba[:, :, 3] = np.clip(local_alpha * 255.0 * args.strength, 0, 255).astype(
        np.uint8
    )
    overlay_texture = Image.fromarray(overlay_rgba, mode="RGBA")

    append_glb_overlay(
        gltf=gltf,
        bin_chunk=bin_chunk,
        overlay_positions=overlay_positions,
        overlay_normals=overlay_normals,
        overlay_uvs=overlay_uvs,
        overlay_faces=overlay_faces,
        overlay_texture=overlay_texture,
        output_path=output_glb,
    )

    overlay_preview = Image.alpha_composite(
        base_image.convert("RGBA"),
        Image.new("RGBA", base_image.size, (0, 0, 0, 0)),
    )
    overlay_texture.save(debug_dir / "overlay_texture.png")
    Image.fromarray((patch_mask.astype(np.uint8) * 255)).save(
        debug_dir / "patch_mask.png"
    )
    (debug_dir / "meta.json").write_text(
        json.dumps(
            {
                "front_sign": int(front_sign),
                "selected_faces": int(len(selected_faces)),
                "overlay_vertices": int(len(overlay_positions)),
                "overlay_faces": int(len(overlay_faces)),
                "support_box": list(support_box),
                "patch_box": list(patch_box),
                "eval_box": list(eval_box),
                "grid_step": int(args.grid_step),
                "offset": float(args.offset),
                "selection": selection_meta,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    print(f"Patched GLB written to: {output_glb}")
    print(f"Debug outputs written to: {debug_dir}")
    print(f"Overlay faces: {len(overlay_faces)}")
    print(f"Front sign: {front_sign}")


if __name__ == "__main__":
    main()
