"""
Blender headless script: Add VRM T-pose skeleton + bone heat weights to garment GLB.

For garments generated from T-pose images (arms horizontal).
Automatically analyzes mesh bounding box to place bones.

Usage:
  blender --background --python blender_rig_tpose.py -- <input.glb> <output.glb>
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
    print("Usage: blender --background --python blender_rig_tpose.py -- <input.glb> <output.glb>")
    sys.exit(1)

INPUT_GLB = args[0]
OUTPUT_GLB = args[1]

print(f"=== Blender T-pose Garment Rigger ===")
print(f"Input:  {INPUT_GLB}")
print(f"Output: {OUTPUT_GLB}")


# Bones that should only affect sleeve/arm vertices
ARM_BONE_NAMES = {
    "leftUpperArm", "leftLowerArm", "leftHand",
    "rightUpperArm", "rightLowerArm", "rightHand",
}
TORSO_BONE_NAMES = {
    "hips", "spine", "chest", "upperChest", "neck", "head",
}
LEG_BONE_NAMES = {
    "leftUpperLeg", "leftLowerLeg", "leftFoot",
    "rightUpperLeg", "rightLowerLeg", "rightFoot",
}


def _point_to_segment_dist(p, a, b):
    """Distance from point p to line segment a-b."""
    ab = b - a
    ab_sq = ab.dot(ab)
    if ab_sq < 1e-12:
        return (p - a).length
    t = max(0, min(1, (p - a).dot(ab) / ab_sq))
    proj = a + t * ab
    return (p - proj).length


def build_tpose_bones(min_co, max_co, center, size):
    """
    Build T-pose skeleton positions from mesh bounding box.

    In Blender Z-up coords after glTF import:
    - X = left/right
    - Y = front/back (depth)
    - Z = up/down (height)

    T-pose: arms extend horizontally along X-axis at shoulder height.
    """
    # Normalize to mesh bounds
    cx, cy, cz = center.x, center.y, center.z
    sx, sy, sz = size.x, size.y, size.z

    # Key proportions for a garment (upper body):
    # Torso is roughly the middle 30-40% width, full height
    # Arms extend from shoulders to the edges

    # Shoulder height: ~70-80% up from bottom of garment
    shoulder_z = min_co.z + sz * 0.75
    # Hip height: ~10-20% up (bottom of torso)
    hip_z = min_co.z + sz * 0.15
    # Chest: midway between hips and shoulders
    chest_z = (hip_z + shoulder_z) / 2
    # Neck: above shoulders
    neck_z = min_co.z + sz * 0.85

    # Arm Y (depth): roughly center
    arm_y = cy

    # Shoulder X: where torso meets sleeve (~25-30% from center)
    shoulder_x = sx * 0.18

    # Elbow X: midway between shoulder and wrist
    elbow_x = (shoulder_x + max_co.x * 0.9) / 2

    # Wrist/hand X: near the edge of mesh
    hand_x = max_co.x * 0.85

    print(f"  T-pose bone placement:")
    print(f"    Mesh: X=[{min_co.x:.3f}, {max_co.x:.3f}], Y=[{min_co.y:.3f}, {max_co.y:.3f}], Z=[{min_co.z:.3f}, {max_co.z:.3f}]")
    print(f"    Shoulder Z={shoulder_z:.3f}, Hip Z={hip_z:.3f}")
    print(f"    Shoulder X=±{shoulder_x:.3f}, Elbow X=±{elbow_x:.3f}, Hand X=±{hand_x:.3f}")

    bones = [
        # Torso spine (center line, vertical)
        ("hips",          None,          (0, cy, hip_z),              (0, cy, hip_z + sz*0.15)),
        ("spine",         "hips",        (0, cy, hip_z + sz*0.15),   (0, cy, chest_z)),
        ("chest",         "spine",       (0, cy, chest_z),           (0, cy, chest_z + sz*0.12)),
        ("upperChest",    "chest",       (0, cy, chest_z + sz*0.12), (0, cy, shoulder_z)),
        ("neck",          "upperChest",  (0, cy, neck_z),            (0, cy, neck_z + sz*0.1)),
        ("head",          "neck",        (0, cy, neck_z + sz*0.1),   (0, cy, neck_z + sz*0.2)),

        # Left arm — extends in -X direction (Blender convention: left = -X)
        ("leftUpperArm",  "upperChest",  (-shoulder_x, arm_y, shoulder_z),  (-elbow_x, arm_y, shoulder_z)),
        ("leftLowerArm",  "leftUpperArm",(-elbow_x, arm_y, shoulder_z),    (-hand_x, arm_y, shoulder_z)),
        ("leftHand",      "leftLowerArm",(-hand_x, arm_y, shoulder_z),     (-hand_x - sx*0.05, arm_y, shoulder_z)),

        # Right arm — extends in +X direction
        ("rightUpperArm", "upperChest",  ( shoulder_x, arm_y, shoulder_z),  ( elbow_x, arm_y, shoulder_z)),
        ("rightLowerArm", "rightUpperArm",( elbow_x, arm_y, shoulder_z),   ( hand_x, arm_y, shoulder_z)),
        ("rightHand",     "rightLowerArm",( hand_x, arm_y, shoulder_z),    ( hand_x + sx*0.05, arm_y, shoulder_z)),

        # Left leg (below hip)
        ("leftUpperLeg",  "hips",        (-sx*0.06, cy, hip_z),       (-sx*0.06, cy, hip_z - sz*0.15)),
        ("leftLowerLeg",  "leftUpperLeg",(-sx*0.06, cy, hip_z - sz*0.15), (-sx*0.06, cy, min_co.z)),
        ("leftFoot",      "leftLowerLeg",(-sx*0.06, cy, min_co.z),    (-sx*0.06, cy + sy*0.1, min_co.z)),

        # Right leg (below hip)
        ("rightUpperLeg", "hips",        ( sx*0.06, cy, hip_z),       ( sx*0.06, cy, hip_z - sz*0.15)),
        ("rightLowerLeg", "rightUpperLeg",( sx*0.06, cy, hip_z - sz*0.15), ( sx*0.06, cy, min_co.z)),
        ("rightFoot",     "rightLowerLeg",( sx*0.06, cy, min_co.z),   ( sx*0.06, cy + sy*0.1, min_co.z)),
    ]

    return bones


def _assign_distance_weights(mesh_obj, armature_obj, sleeve_x_thresh):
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

    for bone_name, head, tail in bone_info:
        vg = mesh_obj.vertex_groups.new(name=bone_name)

        for vi in range(n_verts):
            vx = positions[vi, 0]
            vz = positions[vi, 2]
            p = Vector(positions[vi])

            # Segmentation constraints
            if bone_name in ARM_BONE_NAMES:
                if "left" in bone_name and vx > -sleeve_x_thresh:
                    continue
                if "right" in bone_name and vx < sleeve_x_thresh:
                    continue
            elif bone_name in TORSO_BONE_NAMES:
                if abs(vx) > sleeve_x_thresh * 1.5:
                    continue
            elif bone_name in LEG_BONE_NAMES:
                hips_z = bone_info[0][1].z
                if vz > hips_z + 0.05:
                    continue

            dist = _point_to_segment_dist(p, head, tail)
            if dist < 0.001:
                dist = 0.001

            sigma = 0.15
            weight = math.exp(-dist * dist / (2 * sigma * sigma))

            if weight > 0.01:
                vg.add([vi], weight, 'REPLACE')

    # Normalize
    print("  Normalizing weights...")
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Smooth
    print("  Smoothing weights (3 iterations)...")
    for _ in range(3):
        bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
        for vg in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.active = vg
            bpy.ops.object.vertex_group_smooth(group_select_mode='ACTIVE', factor=0.5, repeat=1)
        bpy.ops.object.mode_set(mode='OBJECT')

    print("  Distance-based weight assignment complete")


def main():
    # 1. Clean scene
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 2. Import garment GLB
    print("[1] Importing garment mesh...")
    bpy.ops.import_scene.gltf(filepath=INPUT_GLB)

    mesh_obj = None
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH':
            mesh_obj = obj
            break

    if mesh_obj is None:
        print("ERROR: No mesh found in GLB!")
        sys.exit(1)

    print(f"  Mesh: {mesh_obj.name} ({len(mesh_obj.data.vertices)} verts, {len(mesh_obj.data.polygons)} faces)")

    # Get mesh bounding box
    bbox = [mesh_obj.matrix_world @ Vector(v) for v in mesh_obj.bound_box]
    min_co = Vector((min(v.x for v in bbox), min(v.y for v in bbox), min(v.z for v in bbox)))
    max_co = Vector((max(v.x for v in bbox), max(v.y for v in bbox), max(v.z for v in bbox)))
    center = (min_co + max_co) / 2
    size = max_co - min_co
    print(f"  BBox: min={min_co}, max={max_co}")
    print(f"  Size: {size}")

    # 3. Clean up mesh
    print("[2] Cleaning up mesh...")
    bpy.context.view_layer.objects.active = mesh_obj
    mesh_obj.select_set(True)

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.002)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.delete_loose(use_verts=True, use_edges=True, use_faces=False)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"  After cleanup: {len(mesh_obj.data.vertices)} verts, {len(mesh_obj.data.polygons)} faces")

    # 3b. Solidify skipped — Hunyuan3D meshes have inconsistent normals
    # which causes Solidify to explode vertices. Flat mesh is acceptable for AR overlay.
    print(f"[2b] Mesh depth={size.y:.4f} (flat OK for AR overlay, skip solidify)")

    # 4. Decimate
    target_faces = 20000
    current_faces = len(mesh_obj.data.polygons)
    if current_faces > target_faces * 1.5:
        print(f"[3] Decimating {current_faces} -> {target_faces} faces...")
        mod = mesh_obj.modifiers.new("Decimate", 'DECIMATE')
        mod.ratio = target_faces / current_faces
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        print(f"  Result: {len(mesh_obj.data.polygons)} faces")
    else:
        print(f"[3] Mesh already has {current_faces} faces, skip decimation")

    # Re-calculate bbox after decimation
    bbox = [mesh_obj.matrix_world @ Vector(v) for v in mesh_obj.bound_box]
    min_co = Vector((min(v.x for v in bbox), min(v.y for v in bbox), min(v.z for v in bbox)))
    max_co = Vector((max(v.x for v in bbox), max(v.y for v in bbox), max(v.z for v in bbox)))
    center = (min_co + max_co) / 2
    size = max_co - min_co

    # 5. Build T-pose armature from mesh bounds
    print("[4] Creating T-pose VRM armature...")
    bones_def = build_tpose_bones(min_co, max_co, center, size)

    # Sleeve X threshold: where torso meets arm (shoulder X position)
    sleeve_x_thresh = size.x * 0.18

    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.object.armature_add()
    armature_obj = bpy.context.active_object
    armature_obj.name = "VRM_Armature"
    armature = armature_obj.data
    armature.name = "VRM_Skeleton"

    bpy.ops.object.mode_set(mode='EDIT')

    for bone in list(armature.edit_bones):
        armature.edit_bones.remove(bone)

    bone_map = {}
    for name, parent_name, head, tail in bones_def:
        bone = armature.edit_bones.new(name)
        h = Vector(head)
        t = Vector(tail)
        bone.head = h
        bone.tail = t

        if parent_name and parent_name in bone_map:
            bone.parent = bone_map[parent_name]
            bone.use_connect = False

        bone_map[name] = bone
        print(f"    Bone '{name}': head=({h.x:.3f},{h.y:.3f},{h.z:.3f}), tail=({t.x:.3f},{t.y:.3f},{t.z:.3f}), len={(t-h).length:.4f}")

    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"  Created {len(armature_obj.data.bones)} bones")

    # 6. Bone heat weights
    print("[5] Assigning bone heat weights...")

    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj

    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        print("  Bone heat weighting attempted")
    except RuntimeError as e:
        print(f"  Bone heat raised error: {e}")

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
        print("  Bone heat produced no weights -- using distance-based fallback")
        for vg in list(mesh_obj.vertex_groups):
            mesh_obj.vertex_groups.remove(vg)
        mesh_obj.parent = armature_obj
        mesh_obj.parent_type = 'ARMATURE'
        mod = mesh_obj.modifiers.get("Armature") or mesh_obj.modifiers.new("Armature", 'ARMATURE')
        mod.object = armature_obj
        _assign_distance_weights(mesh_obj, armature_obj, sleeve_x_thresh)

    # 7. Verify weights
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

    # 8. Export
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
