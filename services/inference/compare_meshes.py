#!/usr/bin/env python3
"""Compare mesh geometry between D2C outputs."""
import trimesh
import numpy as np

meshes = {
    "cloth.jpg (photo)": "test_output/d2c_cloth.obj",
    "cloth_mask (silhouette)": "test_output/d2c_cloth_mask.obj",
    "dress (sample)": "test_output/d2c_test_output.obj",
}

loaded = {}
for name, path in meshes.items():
    try:
        loaded[name] = trimesh.load(path)
    except Exception as e:
        print(f"  {name}: FAILED to load ({e})")

print("=== Mesh Comparison ===")
header = f"{'Metric':<25}"
for name in loaded:
    header += f" {name:<25}"
print(header)
print("-" * (25 + 25 * len(loaded)))

# Basic stats
for metric_name, fn in [
    ("Vertices", lambda m: len(m.vertices)),
    ("Faces", lambda m: len(m.faces)),
    ("Extents X", lambda m: f"{m.extents[0]:.4f}"),
    ("Extents Y", lambda m: f"{m.extents[1]:.4f}"),
    ("Extents Z", lambda m: f"{m.extents[2]:.4f}"),
    ("Volume", lambda m: f"{abs(m.volume):.6f}"),
    ("Surface Area", lambda m: f"{m.area:.6f}"),
    ("Aspect W/H", lambda m: f"{m.extents[0]/m.extents[1]:.4f}" if m.extents[1] > 0 else "N/A"),
]:
    row = f"{metric_name:<25}"
    for name, mesh in loaded.items():
        row += f" {str(fn(mesh)):<25}"
    print(row)

# Shape signature: width at 4 horizontal bands
print("\n=== Shape Signature (width at 4 vertical bands, top→bottom) ===")
for name, mesh in loaded.items():
    verts = mesh.vertices
    y_min, y_max = verts[:, 1].min(), verts[:, 1].max()
    y_range = y_max - y_min
    widths = []
    for i in range(4):
        y_lo = y_min + i * y_range / 4
        y_hi = y_min + (i + 1) * y_range / 4
        band = verts[(verts[:, 1] >= y_lo) & (verts[:, 1] < y_hi)]
        if len(band) > 0:
            w = band[:, 0].max() - band[:, 0].min()
            widths.append(f"{w:.3f}")
        else:
            widths.append("---")
    print(f"  {name:<30} {' → '.join(widths)}")

# Hausdorff-like distance between meshes
print("\n=== Pairwise similarity (sampled Hausdorff-like) ===")
names = list(loaded.keys())
for i in range(len(names)):
    for j in range(i + 1, len(names)):
        m1 = loaded[names[i]]
        m2 = loaded[names[j]]
        # Sample 5000 points from each
        pts1 = m1.sample(5000)
        pts2 = m2.sample(5000)
        # Mean distance from pts1 to closest point in pts2
        from scipy.spatial import cKDTree
        tree2 = cKDTree(pts2)
        d1, _ = tree2.query(pts1)
        tree1 = cKDTree(pts1)
        d2, _ = tree1.query(pts2)
        chamfer = (d1.mean() + d2.mean()) / 2
        print(f"  {names[i]} ↔ {names[j]}: chamfer={chamfer:.4f}")
