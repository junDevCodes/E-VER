#!/usr/bin/env python3
"""
Design2Cloth benchmark with custom garment image.
Tests: cloth.jpg → 3D mesh, with per-step timing.

Usage:
    python test_d2c_bench.py [image_path]
    # default: ../../cloth.jpg
"""

import sys
import time
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
D2C_DIR = SCRIPT_DIR / "vendor" / "design2cloth"
sys.path.insert(0, str(D2C_DIR))

import numpy as np
import torch

# --- Args ---
img_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR.parent.parent / "cloth.jpg"
assert img_path.exists(), f"Image not found: {img_path}"

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
timings: dict[str, float] = {}

print("=" * 60)
print(f" D2C Benchmark: {img_path.name}")
print(f" GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'}")
print("=" * 60)

# --- 1. Load checkpoint ---
t0 = time.time()
CKPT_PATH = SCRIPT_DIR / "models" / "design2cloth" / "D2C_ckpt.pt"
ckpt = torch.load(str(CKPT_PATH), map_location=device, weights_only=False)
timings["1_load_ckpt"] = time.time() - t0
print(f"[1] Checkpoint loaded: {timings['1_load_ckpt']:.2f}s")

# --- 2. Patch StyleGAN2 ops ---
t0 = time.time()
import shutil, importlib
for mod_name in ["torch_utils.ops.bias_act", "torch_utils.ops.upfirdn2d", "torch_utils.ops.filtered_lrelu"]:
    try:
        mod = importlib.import_module(mod_name)
        if not shutil.which("nvcc"):
            mod._init = lambda: False
    except (ImportError, AttributeError):
        pass
timings["2_patch_ops"] = time.time() - t0
print(f"[2] StyleGAN2 patched: {timings['2_patch_ops']:.2f}s")

# --- 3. Init model ---
t0 = time.time()
from models.D2C_Model import Design2Cloth_Model
model = Design2Cloth_Model(ckpt, latent_size=64)
model.to(device)
model.eval()
timings["3_init_model"] = time.time() - t0
print(f"[3] Model initialized: {timings['3_init_model']:.2f}s")

# --- 4. Preprocess image ---
t0 = time.time()
import cv2
from torchvision import transforms

img = cv2.imread(str(img_path))
assert img is not None, f"Failed to read image: {img_path}"
print(f"    Input image: {img.shape[1]}x{img.shape[0]}")

img_float = img.astype(np.float32) / 255.0
masks_A = torch.tensor(img_float, dtype=torch.float32).permute(2, 0, 1).unsqueeze(0)

preprocess = transforms.Compose([
    transforms.Resize(224, antialias=True),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])
masks_C = preprocess(masks_A)

# Default dress shape
SHAPE_PATH = D2C_DIR / "sample_data" / "dress_shape.npy"
if SHAPE_PATH.exists():
    shape_C = torch.tensor(np.load(str(SHAPE_PATH)))
else:
    shape_C = torch.zeros(1, 10, dtype=torch.float32)

timings["4_preprocess"] = time.time() - t0
print(f"[4] Preprocessed: {timings['4_preprocess']:.2f}s")

# --- 5. Encode latent ---
t0 = time.time()
with torch.no_grad():
    latent_codes = model(masks_C.to(device), shape_C.to(device))
torch.cuda.synchronize()
timings["5_encode"] = time.time() - t0
print(f"[5] Encoded latent ({latent_codes.shape}): {timings['5_encode']:.2f}s")

# --- 6. Mesh extraction ---
udf_max_dist = 0.05

def udf_func(c):
    coords_encoded = model.coords_encoder.encode(c.unsqueeze(0))
    ray_dirs = torch.zeros((c.size(0), c.size(1), 3), device=c.device)
    ray_dirs[..., -1] = -1
    sampled_features = model.G.sample_mixed(
        c.unsqueeze(0), ray_dirs, latent_codes,
        truncation_psi=1, noise_mode="const",
    )
    p = model.decoder(coords_encoded, sampled_features)
    p = torch.sigmoid(p)
    p = (1 - p) * udf_max_dist
    return p

# Patch trimesh 4.x compat
import trimesh
if not hasattr(trimesh.Trimesh, "remove_duplicate_faces"):
    def _rdf(self):
        if len(self.faces) == 0: return
        sf = np.sort(self.faces, axis=1)
        _, ui = np.unique(sf, axis=0, return_index=True)
        if len(ui) < len(self.faces):
            m = np.zeros(len(self.faces), dtype=bool); m[ui] = True
            self.update_faces(m)
    trimesh.Trimesh.remove_duplicate_faces = _rdf

if not hasattr(trimesh.Trimesh, "remove_degenerate_faces"):
    def _rdgf(self):
        if len(self.faces) == 0: return
        f = self.faces
        deg = (f[:,0]==f[:,1])|(f[:,1]==f[:,2])|(f[:,0]==f[:,2])
        if deg.any(): self.update_faces(~deg)
    trimesh.Trimesh.remove_degenerate_faces = _rdgf

from meshudf.meshudf import get_mesh_from_udf

for grid_n in [128, 256]:
    t0 = time.time()
    v, t_faces = get_mesh_from_udf(
        udf_func, coords_range=(-1, 1), max_dist=udf_max_dist,
        N=grid_n, max_batch=2**10, differentiable=False,
    )
    torch.cuda.synchronize()
    elapsed = time.time() - t0
    key = f"6_mesh_N{grid_n}"
    timings[key] = elapsed
    print(f"[6] Mesh N={grid_n}: {v.shape[0]} verts, {t_faces.shape[0]} faces → {elapsed:.2f}s")

# Use N=256 result for export
verts_np = v.detach().cpu().numpy()
faces_np = t_faces.cpu().numpy()

# --- 7. Smooth ---
t0 = time.time()
try:
    import open3d as o3d
    o3d_mesh = o3d.geometry.TriangleMesh(
        vertices=o3d.utility.Vector3dVector(verts_np),
        triangles=o3d.utility.Vector3iVector(faces_np),
    )
    o3d_mesh = o3d_mesh.filter_smooth_simple(number_of_iterations=2)
    o3d_mesh.compute_vertex_normals()
    verts_np = np.asarray(o3d_mesh.vertices)
    faces_np = np.asarray(o3d_mesh.triangles)
    timings["7_smooth"] = time.time() - t0
    print(f"[7] Open3D smoothing: {timings['7_smooth']:.2f}s")
except ImportError:
    timings["7_smooth"] = 0
    print(f"[7] Open3D not available, skipped")

# --- 8. Export ---
t0 = time.time()
mesh = trimesh.Trimesh(vertices=verts_np, faces=faces_np)
OUTPUT_DIR = SCRIPT_DIR / "test_output"
OUTPUT_DIR.mkdir(exist_ok=True)
out_name = f"d2c_{img_path.stem}.obj"
out_path = OUTPUT_DIR / out_name
mesh.export(str(out_path))
timings["8_export"] = time.time() - t0
print(f"[8] Exported: {out_path} ({len(mesh.vertices)} verts, {len(mesh.faces)} faces) → {timings['8_export']:.2f}s")

# --- Summary ---
total = sum(timings.values())
print(f"\n{'=' * 60}")
print(f" BENCHMARK RESULTS ({img_path.name})")
print(f"{'=' * 60}")
for k, v_t in timings.items():
    pct = v_t / total * 100
    bar = "█" * int(pct / 2)
    print(f"  {k:20s} {v_t:7.2f}s  {pct:5.1f}%  {bar}")
print(f"  {'TOTAL':20s} {total:7.2f}s")
print(f"\n  Output: {out_path}")
print(f"{'=' * 60}")
