#!/usr/bin/env python3
"""
Phase 1 Step 1: Hunyuan3D mesh -> Auto-rig -> SkinnedMesh GLB

Takes the existing Hunyuan3D output (OBJ with xatlas UV) and runs it through
the auto_rigger + glb_exporter pipeline to produce a SkinnedMesh GLB
that Three.js can load as a bone-driven garment.

Usage:
    python test_rigging.py [mesh_path] [texture_path]
"""
import sys
import time
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
BASE_OUTPUT = SCRIPT_DIR / "test_output"
RENDER_OUTPUT = BASE_OUTPUT / "render"
RENDER_OUTPUT.mkdir(parents=True, exist_ok=True)

# Default paths
mesh_path = Path(sys.argv[1]) if len(sys.argv) > 1 else BASE_OUTPUT / "mesh" / "hunyuan3d_cloth_clean.obj"
texture_path = Path(sys.argv[2]) if len(sys.argv) > 2 else None

# Auto-detect composite texture
if texture_path is None:
    candidates = [
        BASE_OUTPUT / "texture" / "composite" / "composite_diffuse.png",
        BASE_OUTPUT / "texture" / "tier2" / "tier2_basecolor.png",
        BASE_OUTPUT / "texture" / "tier1" / "tier1_diffuse.png",
    ]
    for c in candidates:
        if c.exists():
            texture_path = c
            break

assert mesh_path.exists(), f"Mesh not found: {mesh_path}"

print("=" * 60)
print(" Phase 1: Hunyuan3D -> Auto-Rig -> SkinnedMesh GLB")
print(f" Mesh: {mesh_path.name}")
print(f" Texture: {texture_path.name if texture_path else 'none'}")
print("=" * 60)

# =============================================================
# Step 1: Load mesh + decimate
# =============================================================
print("\n[1] Loading mesh...")
t0 = time.time()

import trimesh

mesh = trimesh.load(str(mesh_path), process=False)
print(f"  Loaded: {len(mesh.vertices):,} verts, {len(mesh.faces):,} faces")

# Decimate to target for rigging (20K faces for runtime)
TARGET_FACES = 20000
if len(mesh.faces) > TARGET_FACES:
    mesh = mesh.simplify_quadric_decimation(face_count=TARGET_FACES)
    print(f"  Decimated to {len(mesh.faces):,} faces")

# Smooth
try:
    import open3d as o3d
    o3d_mesh = o3d.geometry.TriangleMesh(
        vertices=o3d.utility.Vector3dVector(mesh.vertices),
        triangles=o3d.utility.Vector3iVector(mesh.faces),
    )
    o3d_mesh = o3d_mesh.filter_smooth_laplacian(number_of_iterations=3, lambda_filter=0.5)
    o3d_mesh.compute_vertex_normals()
    verts = np.asarray(o3d_mesh.vertices, dtype=np.float32)
    faces_arr = np.asarray(o3d_mesh.triangles, dtype=np.int32)
    normals = np.asarray(o3d_mesh.vertex_normals, dtype=np.float32)
    print(f"  Smoothed")
except ImportError:
    verts = np.array(mesh.vertices, dtype=np.float32)
    faces_arr = np.array(mesh.faces, dtype=np.int32)
    normals = None
    print(f"  Skipped smoothing (no open3d)")

# UV unwrap
import xatlas as xa

vmapping, indices, uvs = xa.parametrize(
    verts.astype(np.float32),
    faces_arr.astype(np.uint32),
)
verts = verts[vmapping].astype(np.float32)
if normals is not None:
    normals = normals[vmapping].astype(np.float32)
faces_arr = indices.astype(np.int32)

# Normalize UVs
uv_min, uv_max = uvs.min(axis=0), uvs.max(axis=0)
uv_range = uv_max - uv_min
uv_range[uv_range == 0] = 1.0
uvs_norm = ((uvs - uv_min) / uv_range).astype(np.float32)

print(f"  UV: {len(uvs_norm):,} coords, {len(faces_arr):,} faces")
print(f"  Done ({time.time() - t0:.1f}s)")

# =============================================================
# Step 2: Normalize mesh to VRM scale
# =============================================================
print("\n[2] Normalizing to VRM scale...")

# VRM T-pose: hips at Y=0.9, head at Y=1.58
# Garment should span roughly Y=0.6..1.5 (torso area)
center = (verts.max(axis=0) + verts.min(axis=0)) / 2
extents = verts.max(axis=0) - verts.min(axis=0)
print(f"  Raw center: ({center[0]:.3f}, {center[1]:.3f}, {center[2]:.3f})")
print(f"  Raw extents: ({extents[0]:.3f}, {extents[1]:.3f}, {extents[2]:.3f})")

# Scale to ~0.7m height (typical upper body garment)
target_height = 0.7  # meters
scale = target_height / extents[1] if extents[1] > 0 else 1.0
verts_scaled = (verts - center) * scale

# Position: center at chest height (Y=1.1)
chest_y = 1.1
verts_scaled[:, 1] += chest_y

print(f"  Scaled: {scale:.4f}x, centered at Y={chest_y}")
print(f"  Final Y range: {verts_scaled[:, 1].min():.3f} .. {verts_scaled[:, 1].max():.3f}")
print(f"  Final X range: {verts_scaled[:, 0].min():.3f} .. {verts_scaled[:, 0].max():.3f}")

# =============================================================
# Step 3: Auto-rig (distance-based bone assignment)
# =============================================================
print("\n[3] Auto-rigging...")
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
print(f"  Bone names: {rigged.skeleton.bone_names}")
print(f"  Vertices with weights: {len(rigged.bone_weights):,}")

# Analyze weight distribution
bone_counts = {}
for bw in rigged.bone_weights:
    primary = bw.bone_indices[0] if bw.bone_indices else -1
    name = rigged.skeleton.bone_names[primary] if primary >= 0 else "none"
    bone_counts[name] = bone_counts.get(name, 0) + 1
print(f"  Weight distribution (primary bone):")
for name, count in sorted(bone_counts.items(), key=lambda x: -x[1]):
    pct = count / len(rigged.bone_weights) * 100
    print(f"    {name}: {count:,} ({pct:.1f}%)")

print(f"  Done ({time.time() - t0:.1f}s)")

# =============================================================
# Step 4: Export GLB
# =============================================================
print("\n[4] Exporting SkinnedMesh GLB...")
t0 = time.time()

from garment_converter.glb_exporter import export_glb
from PIL import Image

diffuse = None
if texture_path and texture_path.exists():
    diffuse = Image.open(str(texture_path)).convert("RGB")
    # Resize for smaller GLB
    if diffuse.width > 1024:
        diffuse = diffuse.resize((1024, 1024), Image.LANCZOS)
    print(f"  Texture: {diffuse.width}x{diffuse.height}")

glb_bytes = export_glb(rigged, diffuse_texture=diffuse)

output_path = RENDER_OUTPUT / "rigged_garment.glb"
with open(str(output_path), "wb") as f:
    f.write(glb_bytes)

print(f"  GLB: {output_path.name} ({len(glb_bytes) / 1024**2:.1f} MB)")
print(f"  Done ({time.time() - t0:.1f}s)")

# =============================================================
# Step 5: Validate GLB
# =============================================================
print("\n[5] Validating GLB...")

loaded = trimesh.load(str(output_path), process=False)
if hasattr(loaded, 'geometry'):
    for name, geom in loaded.geometry.items():
        print(f"  Geometry '{name}': {len(geom.vertices):,} verts, {len(geom.faces):,} faces")
        if hasattr(geom, 'visual') and hasattr(geom.visual, 'material'):
            print(f"  Material: {type(geom.visual.material).__name__}")
else:
    print(f"  Single mesh: {len(loaded.vertices):,} verts, {len(loaded.faces):,} faces")

# Check GLB has skin data by parsing raw JSON
import json
import struct

with open(str(output_path), "rb") as f:
    magic, version, length = struct.unpack("<III", f.read(12))
    json_len, json_type = struct.unpack("<II", f.read(8))
    json_str = f.read(json_len).decode("utf-8").rstrip()

gltf = json.loads(json_str)
has_skins = "skins" in gltf and len(gltf["skins"]) > 0
has_joints = False
has_weights = False
if "meshes" in gltf:
    for mesh_def in gltf["meshes"]:
        for prim in mesh_def.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "JOINTS_0" in attrs:
                has_joints = True
            if "WEIGHTS_0" in attrs:
                has_weights = True

skin_info = gltf.get("skins", [{}])[0] if has_skins else {}
num_joints = len(skin_info.get("joints", []))

print(f"  Skins: {'YES' if has_skins else 'NO'} ({num_joints} joints)")
print(f"  JOINTS_0: {'YES' if has_joints else 'NO'}")
print(f"  WEIGHTS_0: {'YES' if has_weights else 'NO'}")

# List bone nodes
if "nodes" in gltf:
    bone_nodes = [n for n in gltf["nodes"] if n.get("name") in (
        rigged.skeleton.bone_names if has_skins else []
    )]
    if bone_nodes:
        print(f"  Bone nodes found: {len(bone_nodes)}")

print(f"\n{'=' * 60}")
if has_skins and has_joints and has_weights:
    print(f" SUCCESS - SkinnedMesh GLB ready!")
    print(f" Output: {output_path}")
    print(f" Next: Load in Three.js and test bone rotation")
else:
    print(f" PARTIAL - GLB created but missing skinning data")
    print(f"   Check: skins={has_skins}, joints={has_joints}, weights={has_weights}")
print(f"{'=' * 60}")
