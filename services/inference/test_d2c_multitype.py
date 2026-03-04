#!/usr/bin/env python3
"""
Test D2C with different mask + shape combinations.
Checks if model produces different meshes for different garment types.
"""
import sys
import time
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
D2C_DIR = SCRIPT_DIR / "vendor" / "design2cloth"
sys.path.insert(0, str(D2C_DIR))

import numpy as np
import torch

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print(f"Device: {device} ({torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'})")

# Load model
CKPT_PATH = SCRIPT_DIR / "models" / "design2cloth" / "D2C_ckpt.pt"
ckpt = torch.load(str(CKPT_PATH), map_location=device, weights_only=False)

import shutil, importlib
for mod_name in ["torch_utils.ops.bias_act", "torch_utils.ops.upfirdn2d", "torch_utils.ops.filtered_lrelu"]:
    try:
        mod = importlib.import_module(mod_name)
        if not shutil.which("nvcc"):
            mod._init = lambda: False
    except (ImportError, AttributeError):
        pass

from models.D2C_Model import Design2Cloth_Model
model = Design2Cloth_Model(ckpt, latent_size=64)
model.to(device)
model.eval()

# Trimesh compat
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

import cv2
from torchvision import transforms

preprocess = transforms.Compose([
    transforms.Resize(224, antialias=True),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
])

# Define test combinations
masks = {
    "dress": D2C_DIR / "sample_data" / "dress.png",
    "trousers": D2C_DIR / "sample_data" / "trousers.png",
    "hoodie": SCRIPT_DIR / "test_output" / "cloth_mask_v3.png",
}

shapes = {
    "dress_shape": D2C_DIR / "sample_data" / "dress_shape.npy",
    "trousers_shape": D2C_DIR / "sample_data" / "trousers_shape.npy",
    "zeros": None,  # will use zeros
}

from meshudf.meshudf import get_mesh_from_udf

OUTPUT_DIR = SCRIPT_DIR / "test_output"
OUTPUT_DIR.mkdir(exist_ok=True)

results = []

# Test key combinations
test_combos = [
    ("dress", "dress_shape"),       # baseline: sample dress
    ("trousers", "trousers_shape"), # baseline: sample trousers
    ("hoodie", "dress_shape"),      # our hoodie with dress shape (current)
    ("hoodie", "trousers_shape"),   # our hoodie with trousers shape
    ("hoodie", "zeros"),            # our hoodie with zero shape
]

for mask_name, shape_name in test_combos:
    print(f"\n{'='*60}")
    print(f" {mask_name} + {shape_name}")
    print(f"{'='*60}")

    # Load mask
    img = cv2.imread(str(masks[mask_name]))
    img_float = img.astype(np.float32) / 255.0
    masks_A = torch.tensor(img_float, dtype=torch.float32).permute(2, 0, 1).unsqueeze(0)
    masks_C = preprocess(masks_A)

    # Load shape
    if shapes[shape_name] is not None:
        shape_C = torch.tensor(np.load(str(shapes[shape_name])))
    else:
        shape_C = torch.zeros(1, 10, dtype=torch.float32)

    # Encode
    with torch.no_grad():
        latent_codes = model(masks_C.to(device), shape_C.to(device))

    print(f"  Latent: {latent_codes.shape}, norm={latent_codes.norm():.3f}")

    # Extract mesh (N=128 for speed)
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

    t0 = time.time()
    v, t_faces = get_mesh_from_udf(
        udf_func, coords_range=(-1, 1), max_dist=udf_max_dist,
        N=128, max_batch=2**10, differentiable=False,
    )
    torch.cuda.synchronize()
    elapsed = time.time() - t0

    verts_np = v.detach().cpu().numpy()
    faces_np = t_faces.cpu().numpy()

    mesh = trimesh.Trimesh(vertices=verts_np, faces=faces_np)
    out_name = f"d2c_{mask_name}_{shape_name}.obj"
    mesh.export(str(OUTPUT_DIR / out_name))

    ext = mesh.extents
    ar = ext[0] / ext[1] if ext[1] > 0 else 0

    # Width profile
    y_min, y_max = verts_np[:, 1].min(), verts_np[:, 1].max()
    y_range = y_max - y_min
    widths = []
    for q in [0, 0.25, 0.5, 0.75, 1.0]:
        y_lo = y_min + q * y_range - 0.02
        y_hi = y_min + q * y_range + 0.02
        band = verts_np[(verts_np[:, 1] >= y_lo) & (verts_np[:, 1] < y_hi)]
        if len(band) > 0:
            w = band[:, 0].max() - band[:, 0].min()
            widths.append(f"{w:.3f}")
        else:
            widths.append("---")

    result = {
        "combo": f"{mask_name}+{shape_name}",
        "verts": len(mesh.vertices),
        "faces": len(mesh.faces),
        "extents": ext,
        "W/H": ar,
        "widths": widths,
        "time": elapsed,
        "file": out_name,
    }
    results.append(result)

    print(f"  Verts: {result['verts']}, Faces: {result['faces']}")
    print(f"  Extents: ({ext[0]:.3f}, {ext[1]:.3f}, {ext[2]:.3f}), W/H={ar:.3f}")
    print(f"  Width profile: {widths}")
    print(f"  Time: {elapsed:.1f}s → {out_name}")

# Summary
print(f"\n{'='*60}")
print(f" SUMMARY")
print(f"{'='*60}")
print(f"{'Combo':<30} {'Verts':>6} {'W/H':>6} {'Widths (top→bottom)'}")
print("-" * 80)
for r in results:
    print(f"{r['combo']:<30} {r['verts']:>6} {r['W/H']:>6.3f} {r['widths']}")
