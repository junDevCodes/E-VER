"""Blender headless: Analyze mesh vertex distribution to find sleeve positions."""
import bpy
import sys
from mathutils import Vector

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
INPUT_GLB = args[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=INPUT_GLB)

mesh_obj = None
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH':
        mesh_obj = obj
        break

mw = mesh_obj.matrix_world
verts = [mw @ v.co for v in mesh_obj.data.vertices]

# Overall bbox
xs = [v.x for v in verts]
ys = [v.y for v in verts]
zs = [v.z for v in verts]
print(f"Mesh: {len(verts)} verts")
print(f"X: [{min(xs):.3f}, {max(xs):.3f}]")
print(f"Y: [{min(ys):.3f}, {max(ys):.3f}]")
print(f"Z: [{min(zs):.3f}, {max(zs):.3f}]")

# Analyze X slices to find where sleeves are
print("\n=== X-slice vertex distribution (left sleeve = negative X) ===")
for x_thresh in [-0.7, -0.6, -0.5, -0.4, -0.35, -0.3, -0.25, -0.2, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7]:
    if x_thresh < 0:
        subset = [v for v in verts if v.x < x_thresh]
    else:
        subset = [v for v in verts if v.x > x_thresh]
    if subset:
        sz = [v.z for v in subset]
        sx = [v.x for v in subset]
        print(f"  X {'<' if x_thresh < 0 else '>'} {x_thresh:+.2f}: {len(subset):5d} verts, "
              f"Z=[{min(sz):.3f}, {max(sz):.3f}], X=[{min(sx):.3f}, {max(sx):.3f}]")

# Find sleeve center line by X slices
print("\n=== Left sleeve center line (X < -0.3) ===")
left_sleeve = [v for v in verts if v.x < -0.30]
if left_sleeve:
    # Group by Z bands
    z_min = min(v.z for v in left_sleeve)
    z_max = max(v.z for v in left_sleeve)
    n_bands = 8
    band_h = (z_max - z_min) / n_bands
    for i in range(n_bands):
        z_lo = z_min + i * band_h
        z_hi = z_lo + band_h
        band = [v for v in left_sleeve if z_lo <= v.z < z_hi]
        if band:
            avg_x = sum(v.x for v in band) / len(band)
            avg_y = sum(v.y for v in band) / len(band)
            avg_z = sum(v.z for v in band) / len(band)
            print(f"  Z [{z_lo:.3f}, {z_hi:.3f}]: {len(band):4d} verts, center=({avg_x:.3f}, {avg_y:.3f}, {avg_z:.3f})")

print("\n=== Right sleeve center line (X > 0.3) ===")
right_sleeve = [v for v in verts if v.x > 0.30]
if right_sleeve:
    z_min = min(v.z for v in right_sleeve)
    z_max = max(v.z for v in right_sleeve)
    n_bands = 8
    band_h = (z_max - z_min) / n_bands
    for i in range(n_bands):
        z_lo = z_min + i * band_h
        z_hi = z_lo + band_h
        band = [v for v in right_sleeve if z_lo <= v.z < z_hi]
        if band:
            avg_x = sum(v.x for v in band) / len(band)
            avg_y = sum(v.y for v in band) / len(band)
            avg_z = sum(v.z for v in band) / len(band)
            print(f"  Z [{z_lo:.3f}, {z_hi:.3f}]: {len(band):4d} verts, center=({avg_x:.3f}, {avg_y:.3f}, {avg_z:.3f})")
