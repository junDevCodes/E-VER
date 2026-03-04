#!/usr/bin/env python3
"""Compare all D2C output meshes."""
import trimesh
import numpy as np
from scipy.spatial import cKDTree

meshes = {}
for name, path in [
    ("dress_sample", "test_output/d2c_test_output.obj"),
    ("cloth_photo", "test_output/d2c_cloth.obj"),
    ("mask_v2_fullsize", "test_output/d2c_cloth_mask_v2.obj"),
    ("mask_v3_padded", "test_output/d2c_cloth_mask_v3.obj"),
]:
    try:
        meshes[name] = trimesh.load(path)
    except Exception:
        pass

print("=== Shape Comparison ===\n")
for name, m in meshes.items():
    ext = m.extents
    ar = ext[0] / ext[1] if ext[1] > 0 else 0
    print(f"{name}:")
    print(f"  verts={len(m.vertices)}, faces={len(m.faces)}")
    print(f"  extents=({ext[0]:.3f}, {ext[1]:.3f}, {ext[2]:.3f})")
    print(f"  W/H={ar:.3f}, volume={abs(m.volume):.6f}")

    v = m.vertices
    y_min, y_max = v[:, 1].min(), v[:, 1].max()
    y_range = y_max - y_min
    widths = []
    for q in [0, 0.25, 0.5, 0.75, 1.0]:
        y_lo = y_min + q * y_range - 0.02
        y_hi = y_min + q * y_range + 0.02
        band = v[(v[:, 1] >= y_lo) & (v[:, 1] < y_hi)]
        if len(band) > 0:
            w = band[:, 0].max() - band[:, 0].min()
            widths.append(f"{w:.3f}")
        else:
            widths.append("---")
    print(f"  width (top->bot): {widths}")
    print()

print("=== Chamfer Distances ===\n")
names = list(meshes.keys())
for i in range(len(names)):
    for j in range(i + 1, len(names)):
        m1, m2 = meshes[names[i]], meshes[names[j]]
        pts1, pts2 = m1.sample(5000), m2.sample(5000)
        d1 = cKDTree(pts2).query(pts1)[0]
        d2 = cKDTree(pts1).query(pts2)[0]
        chamfer = (d1.mean() + d2.mean()) / 2
        print(f"  {names[i]:20s} <-> {names[j]:20s} : {chamfer:.4f}")
