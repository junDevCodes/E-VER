"""
Blender headless script: Add VRM skeleton + bone heat weights to garment GLB.

Usage:
  blender --background --python blender_rig.py -- <input.glb> <output.glb>

Uses Blender's bone heat algorithm which respects mesh volume/topology,
correctly handling armpit transitions between torso and sleeve.
"""

import bpy
import sys
import os
import math
from mathutils import Vector, Matrix

# Parse args after "--"
argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 2:
    print("Usage: blender --background --python blender_rig.py -- <input.glb> <output.glb>")
    sys.exit(1)

INPUT_GLB = args[0]
OUTPUT_GLB = args[1]

print(f"=== Blender Garment Rigger ===")
print(f"Input:  {INPUT_GLB}")
print(f"Output: {OUTPUT_GLB}")

# ─── VRM Skeleton (arms-down rest pose matching garment) ───
# ABSOLUTE positions in Blender Z-up coords after glTF import of composite_cloth.glb
# Derived from mesh vertex analysis: sleeve center lines + torso center
# Mesh bbox: X=[-0.878, 0.870], Y=[-0.237, 0.242], Z=[-0.995, 0.989]
#
# Arm bone positions follow actual sleeve center lines:
#   Left sleeve: shoulder(-0.39, 0.08, 0.30) → elbow(-0.54, 0.01, -0.21) → cuff(-0.52, -0.09, -0.89)
#   Right sleeve: shoulder(0.40, 0.07, 0.30) → elbow(0.55, 0.00, -0.21) → cuff(0.54, -0.09, -0.89)
BONES_ABSOLUTE = [
    # (name, parent_name, head_xyz, tail_xyz) — all in Blender world coords
    # Torso spine (center line)
    ("hips",          None,          (0, -0.02, -0.50),  (0, -0.02, -0.20)),
    ("spine",         "hips",        (0, -0.02, -0.20),  (0, -0.02,  0.05)),
    ("chest",         "spine",       (0, -0.02,  0.05),  (0, -0.02,  0.20)),
    ("upperChest",    "chest",       (0, -0.02,  0.20),  (0, -0.02,  0.38)),
    ("neck",          "upperChest",  (0,  0.00,  0.50),  (0,  0.00,  0.70)),
    ("head",          "neck",        (0,  0.00,  0.70),  (0,  0.00,  0.90)),
    # Left arm — follows actual left sleeve center line from mesh analysis
    ("leftUpperArm",  "upperChest",  (-0.40,  0.07,  0.22),  (-0.535, 0.01, -0.10)),
    ("leftLowerArm",  "leftUpperArm",(-0.535, 0.01, -0.10),  (-0.57, -0.04, -0.45)),
    ("leftHand",      "leftLowerArm",(-0.57, -0.04, -0.45),  (-0.54, -0.08, -0.80)),
    # Right arm — follows actual right sleeve center line from mesh analysis
    ("rightUpperArm", "upperChest",  ( 0.40,  0.07,  0.22),  ( 0.55,  0.00, -0.10)),
    ("rightLowerArm", "rightUpperArm",( 0.55,  0.00, -0.10),  ( 0.58, -0.04, -0.45)),
    ("rightHand",     "rightLowerArm",( 0.58, -0.04, -0.45),  ( 0.55, -0.08, -0.80)),
    # Left leg
    ("leftUpperLeg",  "hips",        (-0.10, -0.01, -0.50),  (-0.10, -0.01, -0.80)),
    ("leftLowerLeg",  "leftUpperLeg",(-0.10, -0.01, -0.80),  (-0.10, -0.01, -1.05)),
    ("leftFoot",      "leftLowerLeg",(-0.10, -0.01, -1.05),  (-0.10,  0.05, -1.05)),
    # Right leg
    ("rightUpperLeg", "hips",        ( 0.10, -0.01, -0.50),  ( 0.10, -0.01, -0.80)),
    ("rightLowerLeg", "rightUpperLeg",( 0.10, -0.01, -0.80),  ( 0.10, -0.01, -1.05)),
    ("rightFoot",     "rightLowerLeg",( 0.10, -0.01, -1.05),  ( 0.10,  0.05, -1.05)),
]


def _point_to_segment_dist(p, a, b):
    """Distance from point p to line segment a-b."""
    ab = b - a
    ab_sq = ab.dot(ab)
    if ab_sq < 1e-12:
        return (p - a).length
    t = max(0, min(1, (p - a).dot(ab) / ab_sq))
    proj = a + t * ab
    return (p - proj).length


# Bones that should only affect sleeve/arm vertices (|x| > threshold)
ARM_BONE_NAMES = {
    "leftUpperArm", "leftLowerArm", "leftHand",
    "rightUpperArm", "rightLowerArm", "rightHand",
}
# Bones that should only affect torso/body vertices
TORSO_BONE_NAMES = {
    "hips", "spine", "chest", "upperChest", "neck", "head",
}
# Leg bones
LEG_BONE_NAMES = {
    "leftUpperLeg", "leftLowerLeg", "leftFoot",
    "rightUpperLeg", "rightLowerLeg", "rightFoot",
}
# X threshold separating torso from sleeve (in mesh coords, after scaling)
SLEEVE_X_THRESH = 0.25


def _assign_distance_weights(mesh_obj, armature_obj):
    """Assign bone weights based on distance with topology-aware segmentation."""
    import numpy as np

    bones = armature_obj.data.bones
    verts = mesh_obj.data.vertices
    n_verts = len(verts)
    mw = mesh_obj.matrix_world

    print(f"  Distance-based fallback: {n_verts} verts, {len(bones)} bones")

    # Get vertex positions in world space
    positions = np.zeros((n_verts, 3), dtype=np.float64)
    for i, v in enumerate(verts):
        co = mw @ v.co
        positions[i] = [co.x, co.y, co.z]

    # Get bone head/tail in world space
    amw = armature_obj.matrix_world
    bone_info = []
    for bone in bones:
        head = amw @ bone.head_local
        tail = amw @ bone.tail_local
        bone_info.append((bone.name, Vector(head), Vector(tail)))

    # For each vertex, compute weights to all eligible bones
    # Use 1/d^2 weighting with segmentation constraints
    for bone_name, head, tail in bone_info:
        vg = mesh_obj.vertex_groups.new(name=bone_name)

        for vi in range(n_verts):
            vx = positions[vi, 0]
            vz = positions[vi, 2]  # Z is up in Blender coords
            p = Vector(positions[vi])

            # Segmentation: prevent arm bones from affecting torso and vice versa
            if bone_name in ARM_BONE_NAMES:
                # Left arm bones: only affect vertices with x < -THRESH
                if "left" in bone_name and vx > -SLEEVE_X_THRESH:
                    continue
                # Right arm bones: only affect vertices with x > +THRESH
                if "right" in bone_name and vx < SLEEVE_X_THRESH:
                    continue
            elif bone_name in TORSO_BONE_NAMES:
                # Torso bones: don't affect deep sleeve vertices
                if abs(vx) > SLEEVE_X_THRESH * 1.5:
                    continue
            elif bone_name in LEG_BONE_NAMES:
                # Leg bones: only below hips Z level
                hips_z = bone_info[0][1].z  # hips head Z
                if vz > hips_z + 0.05:
                    continue

            dist = _point_to_segment_dist(p, head, tail)
            if dist < 0.001:
                dist = 0.001

            # Gaussian-like falloff
            sigma = 0.15
            weight = math.exp(-dist * dist / (2 * sigma * sigma))

            if weight > 0.01:
                vg.add([vi], weight, 'REPLACE')

    # Normalize weights so they sum to 1 per vertex
    print("  Normalizing weights...")
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Smooth weights across mesh edges (Laplacian-like)
    print("  Smoothing weights (3 iterations)...")
    for _ in range(3):
        bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
        for vg in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.active = vg
            bpy.ops.object.vertex_group_smooth(group_select_mode='ACTIVE', factor=0.5, repeat=1)
        bpy.ops.object.mode_set(mode='OBJECT')

    print("  Distance-based weight assignment complete")


def main():
    # ─── 1. Clean scene ───
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # ─── 2. Import garment GLB ───
    print("[1] Importing garment mesh...")
    bpy.ops.import_scene.gltf(filepath=INPUT_GLB)

    # Find the mesh object
    mesh_obj = None
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH':
            mesh_obj = obj
            break

    if mesh_obj is None:
        print("ERROR: No mesh found in GLB!")
        sys.exit(1)

    print(f"  Mesh: {mesh_obj.name} ({len(mesh_obj.data.vertices)} verts, {len(mesh_obj.data.polygons)} faces)")

    # Get mesh bounding box in world space
    bbox = [mesh_obj.matrix_world @ Vector(v) for v in mesh_obj.bound_box]
    min_co = Vector((min(v.x for v in bbox), min(v.y for v in bbox), min(v.z for v in bbox)))
    max_co = Vector((max(v.x for v in bbox), max(v.y for v in bbox), max(v.z for v in bbox)))
    center = (min_co + max_co) / 2
    size = max_co - min_co
    print(f"  BBox: min={min_co}, max={max_co}")
    print(f"  Size: {size}")

    # ─── 3. Clean up mesh (merge fragments, fix normals) ───
    print("[2] Cleaning up mesh (merge close vertices, fix normals)...")
    bpy.context.view_layer.objects.active = mesh_obj
    mesh_obj.select_set(True)

    # Enter edit mode for mesh cleanup
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')

    # Merge vertices by distance to connect disconnected components
    bpy.ops.mesh.remove_doubles(threshold=0.002)

    # Remove loose vertices and edges (fragments with no faces)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.delete_loose(use_verts=True, use_edges=True, use_faces=False)

    # Recalculate normals for consistent winding
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)

    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"  After cleanup: {len(mesh_obj.data.vertices)} verts, {len(mesh_obj.data.polygons)} faces")

    # ─── 4. Decimate for performance ───
    target_faces = 20000
    current_faces = len(mesh_obj.data.polygons)
    if current_faces > target_faces * 1.5:
        print(f"[3] Decimating {current_faces} → {target_faces} faces...")
        mod = mesh_obj.modifiers.new("Decimate", 'DECIMATE')
        mod.ratio = target_faces / current_faces
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        print(f"  Result: {len(mesh_obj.data.polygons)} faces")
    else:
        print(f"[3] Mesh already has {current_faces} faces, skip decimation")

    # ─── 5. Create armature ───
    print("[4] Creating VRM armature (arms-down)...")

    # Ensure we're in object mode with nothing selected
    bpy.ops.object.select_all(action='DESELECT')

    # Create armature in object mode first, then switch to edit mode
    bpy.ops.object.armature_add()
    armature_obj = bpy.context.active_object
    armature_obj.name = "VRM_Armature"
    armature = armature_obj.data
    armature.name = "VRM_Skeleton"

    # Enter edit mode explicitly
    bpy.ops.object.mode_set(mode='EDIT')

    # Remove default bone
    for bone in list(armature.edit_bones):
        armature.edit_bones.remove(bone)
    print(f"  Cleared default bones, now have {len(armature.edit_bones)}")

    print(f"  Mesh in Blender coords: width(X)={size.x:.3f}, depth(Y)={size.y:.3f}, height(Z)={size.z:.3f}")
    print(f"  Center: {center}")

    # Use absolute bone positions derived from mesh vertex analysis
    bone_map = {}
    for name, parent_name, head, tail in BONES_ABSOLUTE:
        bone = armature.edit_bones.new(name)
        h = Vector(head)
        t = Vector(tail)
        bone.head = h
        bone.tail = t

        if parent_name and parent_name in bone_map:
            bone.parent = bone_map[parent_name]
            bone.use_connect = False

        bone_map[name] = bone
        print(f"    Bone '{name}': head={h}, tail={t}, len={(t-h).length:.4f}")

    num_edit_bones = len(armature.edit_bones)
    print(f"  Edit bones before mode switch: {num_edit_bones}")

    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"  Created {len(armature_obj.data.bones)} bones (object mode)")

    # ─── 6. Parent mesh to armature with automatic weights (bone heat) ───
    print("[5] Assigning bone heat weights...")

    # Select mesh, then armature (armature must be active)
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj

    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        print("  Bone heat weighting attempted")
    except RuntimeError as e:
        print(f"  Bone heat raised error: {e}")

    # Check if bone heat actually produced weights
    def count_weighted_verts(mesh, vg):
        c = 0
        for vi in range(len(mesh.data.vertices)):
            try:
                if vg.weight(vi) > 0.001:
                    c += 1
            except RuntimeError:
                continue
        return c

    bone_heat_worked = False
    if mesh_obj.vertex_groups:
        total_w = sum(count_weighted_verts(mesh_obj, vg) for vg in mesh_obj.vertex_groups)
        if total_w > 0:
            bone_heat_worked = True
            print(f"  Bone heat SUCCESS: {total_w} total weighted assignments")

    if not bone_heat_worked:
        print("  Bone heat produced no weights — using distance-based fallback")
        # Clear any empty vertex groups from failed bone heat
        for vg in list(mesh_obj.vertex_groups):
            mesh_obj.vertex_groups.remove(vg)
        # Set parent without weights
        mesh_obj.parent = armature_obj
        mesh_obj.parent_type = 'ARMATURE'
        mod = mesh_obj.modifiers.get("Armature") or mesh_obj.modifiers.new("Armature", 'ARMATURE')
        mod.object = armature_obj

        # Distance-based weight assignment
        _assign_distance_weights(mesh_obj, armature_obj)

    # ─── 7. Verify weights ───
    print("[6] Verifying bone weights...")
    vgroups = mesh_obj.vertex_groups
    total_verts = len(mesh_obj.data.vertices)
    print(f"  Vertex groups: {len(vgroups)}, total verts: {total_verts}")
    total_weighted = 0
    for vg in vgroups:
        count = count_weighted_verts(mesh_obj, vg)
        print(f"    {vg.name}: {count} verts")
        total_weighted += count
    print(f"  Total weighted assignments: {total_weighted}")

    # ─── 7. Export rigged GLB ───
    print(f"[7] Exporting rigged GLB: {OUTPUT_GLB}")
    bpy.ops.export_scene.gltf(
        filepath=OUTPUT_GLB,
        export_format='GLB',
        export_skins=True,
        export_animations=False,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
    )

    file_size = os.path.getsize(OUTPUT_GLB)
    print(f"  Output: {file_size / 1024 / 1024:.1f} MB")
    print("=== DONE ===")


main()
