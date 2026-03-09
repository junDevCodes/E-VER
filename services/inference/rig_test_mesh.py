#!/usr/bin/env python3
"""
Quick rigging test: OBJ → decimate → auto-rig → SkinnedMesh GLB
Uses open3d for decimation (avoids fast_simplification dependency).
"""
import sys
import time
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
BASE_OUTPUT = SCRIPT_DIR / "test_output"
RENDER_OUTPUT = BASE_OUTPUT / "render"
RENDER_OUTPUT.mkdir(parents=True, exist_ok=True)

mesh_path = Path(sys.argv[1]) if len(sys.argv) > 1 else BASE_OUTPUT / "mesh" / "test_mesh (2).obj"
assert mesh_path.exists(), f"Mesh not found: {mesh_path}"

print("=" * 60)
print(f" Rig Test: {mesh_path.name}")
print("=" * 60)

# Step 1: Load + Decimate with open3d
print("\n[1] Loading & decimating mesh...")
t0 = time.time()

import open3d as o3d

o3d_mesh = o3d.io.read_triangle_mesh(str(mesh_path))
nv_orig = len(o3d_mesh.vertices)
nf_orig = len(o3d_mesh.triangles)
print(f"  Loaded: {nv_orig:,} verts, {nf_orig:,} faces")

TARGET_FACES = 20000
if nf_orig > TARGET_FACES:
    o3d_mesh = o3d_mesh.simplify_quadric_decimation(target_number_of_triangles=TARGET_FACES)
    print(f"  Decimated: {len(o3d_mesh.vertices):,} verts, {len(o3d_mesh.triangles):,} faces")

# Smooth
o3d_mesh = o3d_mesh.filter_smooth_laplacian(number_of_iterations=3, lambda_filter=0.5)
o3d_mesh.compute_vertex_normals()

verts = np.asarray(o3d_mesh.vertices, dtype=np.float32)
faces_arr = np.asarray(o3d_mesh.triangles, dtype=np.int32)
normals = np.asarray(o3d_mesh.vertex_normals, dtype=np.float32)
print(f"  Done ({time.time() - t0:.1f}s)")

# Step 2: UV unwrap with xatlas
print("\n[2] UV unwrap...")
t0 = time.time()
import xatlas as xa

vmapping, indices, uvs = xa.parametrize(
    verts.astype(np.float32),
    faces_arr.astype(np.uint32),
)
verts = verts[vmapping].astype(np.float32)
normals = normals[vmapping].astype(np.float32)
faces_arr = indices.astype(np.int32)

uv_min, uv_max = uvs.min(axis=0), uvs.max(axis=0)
uv_range = uv_max - uv_min
uv_range[uv_range == 0] = 1.0
uvs_norm = ((uvs - uv_min) / uv_range).astype(np.float32)

print(f"  {len(verts):,} verts, {len(faces_arr):,} faces, {len(uvs_norm):,} UVs")
print(f"  Done ({time.time() - t0:.1f}s)")

# Step 3: Normalize to VRM scale
print("\n[3] Normalizing to VRM scale...")
center = (verts.max(axis=0) + verts.min(axis=0)) / 2
extents = verts.max(axis=0) - verts.min(axis=0)
print(f"  Raw center: ({center[0]:.3f}, {center[1]:.3f}, {center[2]:.3f})")
print(f"  Raw extents: ({extents[0]:.3f}, {extents[1]:.3f}, {extents[2]:.3f})")

target_height = 0.7
scale = target_height / extents[1] if extents[1] > 0 else 1.0
verts_scaled = (verts - center) * scale
chest_y = 1.1
verts_scaled[:, 1] += chest_y

print(f"  Scale: {scale:.4f}x, Y range: {verts_scaled[:, 1].min():.3f}..{verts_scaled[:, 1].max():.3f}")

# Step 4: Auto-rig
print("\n[4] Auto-rigging...")
t0 = time.time()

sys.path.insert(0, str(SCRIPT_DIR))
from garment_converter.converter import MeshResult
from garment_converter.auto_rigger import auto_rig_garment

mesh_result = MeshResult(
    vertices=verts_scaled,
    faces=faces_arr,
    uvs=uvs_norm,
    normals=normals,
)

rigged = auto_rig_garment(mesh_result)
print(f"  Bones: {len(rigged.skeleton.bone_names)}")
print(f"  Vertices with weights: {len(rigged.bone_weights):,}")

# Weight distribution
bone_counts = {}
for bw in rigged.bone_weights:
    primary = bw.bone_indices[0] if bw.bone_indices else -1
    name = rigged.skeleton.bone_names[primary] if primary >= 0 else "none"
    bone_counts[name] = bone_counts.get(name, 0) + 1
print(f"  Weight distribution:")
for name, count in sorted(bone_counts.items(), key=lambda x: -x[1]):
    pct = count / len(rigged.bone_weights) * 100
    print(f"    {name}: {count:,} ({pct:.1f}%)")

print(f"  Done ({time.time() - t0:.1f}s)")

# Step 5: Export GLB
print("\n[5] Exporting GLB...")
t0 = time.time()

from garment_converter.glb_exporter import export_glb

glb_bytes = export_glb(rigged)
output_path = RENDER_OUTPUT / "rigged_test_mesh.glb"
with open(str(output_path), "wb") as f:
    f.write(glb_bytes)

print(f"  GLB: {output_path.name} ({len(glb_bytes) / 1024**2:.1f} MB)")
print(f"  Done ({time.time() - t0:.1f}s)")

# Step 6: Validate
print("\n[6] Validating...")
import json, struct

with open(str(output_path), "rb") as f:
    magic, version, length = struct.unpack("<III", f.read(12))
    json_len, json_type = struct.unpack("<II", f.read(8))
    json_str = f.read(json_len).decode("utf-8").rstrip()

gltf = json.loads(json_str)
has_skins = "skins" in gltf and len(gltf["skins"]) > 0
has_joints = any(
    "JOINTS_0" in p.get("attributes", {})
    for m in gltf.get("meshes", [])
    for p in m.get("primitives", [])
)
has_weights = any(
    "WEIGHTS_0" in p.get("attributes", {})
    for m in gltf.get("meshes", [])
    for p in m.get("primitives", [])
)

num_joints = len(gltf.get("skins", [{}])[0].get("joints", [])) if has_skins else 0
print(f"  Skins: {'YES' if has_skins else 'NO'} ({num_joints} joints)")
print(f"  JOINTS_0: {'YES' if has_joints else 'NO'}")
print(f"  WEIGHTS_0: {'YES' if has_weights else 'NO'}")

print(f"\n{'=' * 60}")
if has_skins and has_joints and has_weights:
    print(f" SUCCESS - {output_path}")
else:
    print(f" PARTIAL - missing: skins={has_skins}, joints={has_joints}, weights={has_weights}")
print(f"{'=' * 60}")
