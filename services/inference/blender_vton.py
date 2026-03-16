"""
Blender headless script: Weight transfer from rigged avatar to clothing.

Usage:
    blender --background --python blender_vton.py

Input:
    - rigged_avatar.glb (SAM 3D Body with MHR 126-joint skinning)
    - trellis2_output (7).glb (TRELLIS2 clothing, no rigging)

Output:
    - rigged_clothing_final.glb (clothing with same skeleton + transferred weights)
    - vton_combined.glb (avatar + clothing in one file)
"""

import bpy
import bmesh
import os
import sys
import math
from pathlib import Path
from mathutils import Vector

# ── Paths (WSL-compatible) ──
import platform
if platform.system() == "Linux":
    # Running in WSL
    BASE = Path("/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference/test_output/render")
else:
    BASE = Path(r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference\test_output\render")

AVATAR_PATH = str(BASE / "rigged_avatar.glb")
CLOTHING_PATH = str(BASE / "trellis2_output_7_review" / "attempts" / "trellis2_output (7).glb")
OUTPUT_CLOTHING = str(BASE / "rigged_clothing_final.glb")
OUTPUT_COMBINED = str(BASE / "vton_combined.glb")

def clean_scene():
    """Remove all objects from the scene."""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    # Clear orphan data
    for block in bpy.data.meshes:
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for block in bpy.data.armatures:
        if block.users == 0:
            bpy.data.armatures.remove(block)

def import_glb(path, name_prefix=""):
    """Import a GLB file and return imported objects."""
    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=path)
    after = set(bpy.data.objects.keys())
    new_names = after - before
    new_objs = [bpy.data.objects[n] for n in new_names]
    print(f"  Imported {path}: {len(new_objs)} objects")
    for obj in new_objs:
        print(f"    - {obj.name} (type={obj.type})")
    return new_objs

def find_mesh_and_armature(objects):
    """Find the main mesh and armature from imported objects."""
    mesh_obj = None
    armature_obj = None
    for obj in objects:
        if obj.type == 'MESH' and mesh_obj is None:
            mesh_obj = obj
        elif obj.type == 'ARMATURE':
            armature_obj = obj
    return mesh_obj, armature_obj

def align_clothing_to_body(cloth_obj, body_obj, armature_obj):
    """
    Align clothing mesh to body using Blender's built-in tools.

    Strategy:
    1. Match clothing scale to body proportions
    2. Use body bounding box for positioning
    3. Shrinkwrap for fine alignment
    """
    # Get body bounds
    body_bounds = [body_obj.matrix_world @ Vector(c) for c in body_obj.bound_box]
    body_min = Vector((min(b.x for b in body_bounds), min(b.y for b in body_bounds), min(b.z for b in body_bounds)))
    body_max = Vector((max(b.x for b in body_bounds), max(b.y for b in body_bounds), max(b.z for b in body_bounds)))
    body_size = body_max - body_min
    body_center = (body_min + body_max) / 2

    # Get clothing bounds
    cloth_bounds = [cloth_obj.matrix_world @ Vector(c) for c in cloth_obj.bound_box]
    cloth_min = Vector((min(b.x for b in cloth_bounds), min(b.y for b in cloth_bounds), min(b.z for b in cloth_bounds)))
    cloth_max = Vector((max(b.x for b in cloth_bounds), max(b.y for b in cloth_bounds), max(b.z for b in cloth_bounds)))
    cloth_size = cloth_max - cloth_min
    cloth_center = (cloth_min + cloth_max) / 2

    print(f"  Body size: {body_size.x:.3f} x {body_size.y:.3f} x {body_size.z:.3f}")
    print(f"  Cloth size: {cloth_size.x:.3f} x {cloth_size.y:.3f} x {cloth_size.z:.3f}")

    # Determine which axis is which for the clothing
    # TRELLIS2: X=widest(armspan), Y=2nd(height), Z=thinnest(depth)
    cloth_axes = sorted(range(3), key=lambda i: [cloth_size.x, cloth_size.y, cloth_size.z][i], reverse=True)
    body_axes = sorted(range(3), key=lambda i: [body_size.x, body_size.y, body_size.z][i], reverse=True)

    print(f"  Cloth axis order (largest first): {cloth_axes}")
    print(f"  Body axis order (largest first): {body_axes}")

    # Scale: match the widest dimension (armspan)
    # Body's widest axis extent / Clothing's widest axis extent
    body_widths = [body_size.x, body_size.y, body_size.z]
    cloth_widths = [cloth_size.x, cloth_size.y, cloth_size.z]

    scale = body_widths[body_axes[0]] / cloth_widths[cloth_axes[0]] * 1.05
    print(f"  Scale: {scale:.3f}")

    # Apply transforms first
    bpy.context.view_layer.objects.active = cloth_obj
    cloth_obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Scale uniformly
    cloth_obj.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Re-compute bounds after scale
    cloth_bounds = [cloth_obj.matrix_world @ Vector(c) for c in cloth_obj.bound_box]
    cloth_min = Vector((min(b.x for b in cloth_bounds), min(b.y for b in cloth_bounds), min(b.z for b in cloth_bounds)))
    cloth_max = Vector((max(b.x for b in cloth_bounds), max(b.y for b in cloth_bounds), max(b.z for b in cloth_bounds)))
    cloth_size = cloth_max - cloth_min
    cloth_center = (cloth_min + cloth_max) / 2

    # Position: align clothing center to body upper-body center
    # Body upper body is roughly upper 60% by height
    body_upper_center = Vector((
        body_center.x,
        body_center.y,
        body_min.z + body_size.z * 0.65  # Upper body center (Z is likely up in Blender)
    ))

    # But we need to check which axis is "up" — in glTF import to Blender, Y is up by default
    # Let's just match centers and adjust Y to align top of clothing with head
    offset = body_center - cloth_center
    cloth_obj.location = offset

    # Apply
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    print(f"  Aligned clothing to body center")
    return True


def transfer_weights_blender(body_obj, cloth_obj, armature_obj):
    """
    Transfer weights from body to clothing using Blender's Data Transfer modifier.
    Then parent clothing to the same armature.
    """
    # Ensure body has vertex groups
    if len(body_obj.vertex_groups) == 0:
        print("  ERROR: Body has no vertex groups!")
        return False

    print(f"  Body vertex groups: {len(body_obj.vertex_groups)}")
    print(f"  First 10: {[vg.name for vg in body_obj.vertex_groups[:10]]}")

    # Step 1: Parent clothing to armature with empty groups
    bpy.ops.object.select_all(action='DESELECT')
    cloth_obj.select_set(True)
    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj
    bpy.ops.object.parent_set(type='ARMATURE_NAME')

    print(f"  Parented clothing to armature")
    print(f"  Clothing vertex groups after parenting: {len(cloth_obj.vertex_groups)}")

    # Step 2: Data Transfer modifier — copy vertex group weights from body
    bpy.context.view_layer.objects.active = cloth_obj
    cloth_obj.select_set(True)

    dt_mod = cloth_obj.modifiers.new(name="WeightTransfer", type='DATA_TRANSFER')
    dt_mod.object = body_obj
    dt_mod.use_vert_data = True
    dt_mod.data_types_verts = {'VGROUP_WEIGHTS'}
    dt_mod.vert_mapping = 'POLYINTERP_NEAREST'  # Nearest face interpolated — best quality

    # Apply the modifier
    bpy.ops.object.modifier_apply(modifier=dt_mod.name)
    print(f"  Applied Data Transfer modifier (POLYINTERP_NEAREST)")

    # Verify weights were transferred
    total_weighted = 0
    for v in cloth_obj.data.vertices:
        for g in v.groups:
            if g.weight > 0.01:
                total_weighted += 1
                break

    print(f"  Vertices with weights: {total_weighted}/{len(cloth_obj.data.vertices)}")
    return True


def export_glb(filepath, objects_to_export=None):
    """Export selected objects as GLB."""
    bpy.ops.object.select_all(action='DESELECT')

    if objects_to_export:
        for obj in objects_to_export:
            obj.select_set(True)
            # Also select parent armature if exists
            if obj.parent and obj.parent.type == 'ARMATURE':
                obj.parent.select_set(True)
    else:
        bpy.ops.object.select_all(action='SELECT')

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True if objects_to_export else False,
        export_animations=False,
        export_skins=True,
    )

    size = os.path.getsize(filepath) / 1024
    print(f"  Exported: {filepath} ({size:.0f} KB)")


def main():
    print("=" * 60)
    print("  Blender VTON: Weight Transfer Pipeline")
    print("=" * 60)

    # Clean
    clean_scene()

    # Import avatar
    print("\n[1] Importing rigged avatar...")
    avatar_objs = import_glb(AVATAR_PATH)
    body_mesh, armature = find_mesh_and_armature(avatar_objs)

    if not body_mesh:
        print("ERROR: No mesh found in avatar!")
        sys.exit(1)
    if not armature:
        print("ERROR: No armature found in avatar!")
        sys.exit(1)

    print(f"  Body mesh: {body_mesh.name} ({len(body_mesh.data.vertices)} verts)")
    print(f"  Armature: {armature.name} ({len(armature.data.bones)} bones)")

    # Import clothing
    print("\n[2] Importing clothing...")
    cloth_objs = import_glb(CLOTHING_PATH)
    cloth_mesh = None
    for obj in cloth_objs:
        if obj.type == 'MESH':
            cloth_mesh = obj
            break

    if not cloth_mesh:
        print("ERROR: No mesh found in clothing!")
        sys.exit(1)

    print(f"  Clothing mesh: {cloth_mesh.name} ({len(cloth_mesh.data.vertices)} verts)")

    # Align
    print("\n[3] Aligning clothing to body...")
    align_clothing_to_body(cloth_mesh, body_mesh, armature)

    # Transfer weights
    print("\n[4] Transferring weights (body → clothing)...")
    success = transfer_weights_blender(body_mesh, cloth_mesh, armature)

    if not success:
        print("ERROR: Weight transfer failed!")
        sys.exit(1)

    # Export clothing only (with shared armature)
    print("\n[5] Exporting...")
    export_glb(OUTPUT_CLOTHING, objects_to_export=[cloth_mesh])

    # Export combined (body + clothing)
    export_glb(OUTPUT_COMBINED)

    print(f"\n{'=' * 60}")
    print(f"  Done!")
    print(f"  Clothing: {OUTPUT_CLOTHING}")
    print(f"  Combined: {OUTPUT_COMBINED}")
    print(f"{'=' * 60}")


if __name__ == "__main__":
    main()
