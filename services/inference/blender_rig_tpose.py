"""
Blender headless script: Rig garment mesh using proxy body + weight transfer.

Strategy:
1. Import garment OBJ/GLB
2. Create watertight proxy body (capsules) matching garment proportions
3. Bone heat on proxy body (always works — it's watertight)
4. Data Transfer modifier → copy weights from proxy to garment
5. Smooth weights → export GLB

Usage:
  blender --background --python blender_rig_tpose.py -- <input.obj|glb> <output.glb>
"""

import bpy
import bmesh
import sys
import os
import math
from mathutils import Vector, Matrix

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 2:
    print("Usage: blender --background --python blender_rig_tpose.py -- <input.obj|glb> <output.glb>")
    sys.exit(1)

INPUT_PATH = args[0]
OUTPUT_GLB = args[1]

print(f"=== Garment Rigger (Proxy Body Transfer) ===")
print(f"Input:  {INPUT_PATH}")
print(f"Output: {OUTPUT_GLB}")

TARGET_FACES = 20000
SMOOTH_ITERATIONS = 10
SMOOTH_FACTOR = 0.5
MIN_BONE_LEN = 0.03


def build_tpose_bones(min_co, max_co, center, size):
    """Build T-pose VRM skeleton from mesh bounding box (Blender Z-up)."""
    cx, cy = center.x, center.y
    sx, sy, sz = size.x, size.y, size.z

    shoulder_z = min_co.z + sz * 0.75
    hip_z = min_co.z + sz * 0.15
    chest_z = (hip_z + shoulder_z) / 2
    neck_z = min_co.z + sz * 0.88
    arm_y = cy

    # Shoulder X: where torso meets sleeve
    shoulder_x = sx * 0.17
    elbow_x = (shoulder_x + max_co.x * 0.9) / 2
    hand_x = max_co.x * 0.88

    info = {
        'shoulder_z': shoulder_z, 'hip_z': hip_z, 'chest_z': chest_z,
        'neck_z': neck_z, 'shoulder_x': shoulder_x, 'elbow_x': elbow_x,
        'hand_x': hand_x, 'arm_y': arm_y, 'cy': cy,
    }

    bones = [
        ("hips",          None,           (0, cy, hip_z),              (0, cy, hip_z + sz*0.15)),
        ("spine",         "hips",         (0, cy, hip_z + sz*0.15),   (0, cy, chest_z)),
        ("chest",         "spine",        (0, cy, chest_z),           (0, cy, chest_z + sz*0.12)),
        ("upperChest",    "chest",        (0, cy, chest_z + sz*0.12), (0, cy, shoulder_z)),
        ("neck",          "upperChest",   (0, cy, neck_z),            (0, cy, neck_z + sz*0.06)),
        ("head",          "neck",         (0, cy, neck_z + sz*0.06),  (0, cy, neck_z + sz*0.12)),

        ("leftShoulder",  "upperChest",   (0, arm_y, shoulder_z),     (-shoulder_x, arm_y, shoulder_z)),
        ("leftUpperArm",  "leftShoulder", (-shoulder_x, arm_y, shoulder_z), (-elbow_x, arm_y, shoulder_z)),
        ("leftLowerArm",  "leftUpperArm", (-elbow_x, arm_y, shoulder_z),   (-hand_x, arm_y, shoulder_z)),
        ("leftHand",      "leftLowerArm", (-hand_x, arm_y, shoulder_z),    (-hand_x - sx*0.04, arm_y, shoulder_z)),

        ("rightShoulder", "upperChest",   (0, arm_y, shoulder_z),     (shoulder_x, arm_y, shoulder_z)),
        ("rightUpperArm",  "rightShoulder",(shoulder_x, arm_y, shoulder_z), (elbow_x, arm_y, shoulder_z)),
        ("rightLowerArm",  "rightUpperArm",(elbow_x, arm_y, shoulder_z),   (hand_x, arm_y, shoulder_z)),
        ("rightHand",      "rightLowerArm",(hand_x, arm_y, shoulder_z),    (hand_x + sx*0.04, arm_y, shoulder_z)),

        ("leftUpperLeg",  "hips",         (-sx*0.06, cy, hip_z),           (-sx*0.06, cy, hip_z - sz*0.15)),
        ("leftLowerLeg",  "leftUpperLeg", (-sx*0.06, cy, hip_z - sz*0.15),(-sx*0.06, cy, min_co.z)),
        ("leftFoot",      "leftLowerLeg", (-sx*0.06, cy, min_co.z),       (-sx*0.06, cy + sy*0.1, min_co.z)),

        ("rightUpperLeg", "hips",         (sx*0.06, cy, hip_z),            (sx*0.06, cy, hip_z - sz*0.15)),
        ("rightLowerLeg", "rightUpperLeg",(sx*0.06, cy, hip_z - sz*0.15), (sx*0.06, cy, min_co.z)),
        ("rightFoot",     "rightLowerLeg",(sx*0.06, cy, min_co.z),        (sx*0.06, cy + sy*0.1, min_co.z)),
    ]
    return bones, info


def create_proxy_body(info, size):
    """
    Create a watertight proxy body mesh from capsules/cylinders.
    This gives bone heat a proper volume to work with.
    """
    print("  Building proxy body from capsules...")

    bpy.ops.object.select_all(action='DESELECT')
    proxy_parts = []

    sy = size.y  # depth
    cy = info['cy']

    # Helper: create capsule at position
    def add_capsule(name, pos_start, pos_end, radius):
        """Create a cylinder capsule between two points."""
        start = Vector(pos_start)
        end = Vector(pos_end)
        mid = (start + end) / 2
        length = (end - start).length
        if length < 0.01:
            return

        bpy.ops.mesh.primitive_cylinder_add(
            radius=radius, depth=length,
            vertices=12, location=mid,
            end_fill_type='NGON',
        )
        obj = bpy.context.active_object
        obj.name = f"proxy_{name}"

        # Orient cylinder along the bone direction
        direction = (end - start).normalized()
        up = Vector((0, 0, 1))
        if abs(direction.dot(up)) > 0.999:
            # Nearly vertical — use default orientation
            pass
        else:
            rot_quat = up.rotation_difference(direction)
            obj.rotation_euler = rot_quat.to_euler()

        proxy_parts.append(obj)

    sz = info['shoulder_z']
    hz = info['hip_z']
    cz = info['chest_z']

    torso_radius = size.x * 0.15  # torso half-width
    arm_radius = sy * 0.35        # arm thickness (based on mesh depth)
    arm_radius = max(arm_radius, 0.03)

    # Torso: wide cylinder from hips to neck
    add_capsule("torso", (0, cy, hz), (0, cy, sz + 0.05), torso_radius)

    # Left arm segments
    add_capsule("l_upper_arm",
                (-info['shoulder_x'], cy, sz),
                (-info['elbow_x'], cy, sz), arm_radius)
    add_capsule("l_lower_arm",
                (-info['elbow_x'], cy, sz),
                (-info['hand_x'], cy, sz), arm_radius * 0.85)

    # Right arm segments
    add_capsule("r_upper_arm",
                (info['shoulder_x'], cy, sz),
                (info['elbow_x'], cy, sz), arm_radius)
    add_capsule("r_lower_arm",
                (info['elbow_x'], cy, sz),
                (info['hand_x'], cy, sz), arm_radius * 0.85)

    # Join all proxy parts into one mesh
    if not proxy_parts:
        return None

    bpy.ops.object.select_all(action='DESELECT')
    for p in proxy_parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = proxy_parts[0]
    bpy.ops.object.join()

    proxy = bpy.context.active_object
    proxy.name = "ProxyBody"

    # Make watertight: remove doubles + recalc normals
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.01)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    print(f"  Proxy body: {len(proxy.data.vertices)} verts, {len(proxy.data.polygons)} faces")
    return proxy


def count_weighted(mesh_obj, vg):
    c = 0
    for vi in range(len(mesh_obj.data.vertices)):
        try:
            if vg.weight(vi) > 0.001:
                c += 1
        except RuntimeError:
            continue
    return c


def smooth_weights(mesh_obj, iters, factor):
    """Smooth vertex group weights."""
    print(f"  Smoothing: {iters} passes...")
    bpy.context.view_layer.objects.active = mesh_obj
    mesh_obj.select_set(True)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')

    try:
        bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    except RuntimeError:
        pass

    for it in range(iters):
        for vg in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.active = vg
            try:
                bpy.ops.object.vertex_group_smooth(
                    group_select_mode='ACTIVE', factor=factor, repeat=1, expand=0.0)
            except RuntimeError:
                continue
        if (it + 1) % 5 == 0:
            try:
                bpy.ops.object.vertex_group_normalize_all(
                    group_select_mode='ALL', lock_active=False)
            except RuntimeError:
                pass

    try:
        bpy.ops.object.vertex_group_normalize_all(
            group_select_mode='ALL', lock_active=False)
    except RuntimeError:
        pass

    bpy.ops.object.mode_set(mode='OBJECT')


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # === 1. Import garment ===
    print("[1] Importing garment...")
    ext = os.path.splitext(INPUT_PATH)[1].lower()
    if ext == '.obj':
        bpy.ops.import_scene.obj(filepath=INPUT_PATH, axis_forward='-Z', axis_up='Y')
    elif ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=INPUT_PATH)
    else:
        print(f"ERROR: Unsupported: {ext}"); sys.exit(1)

    garment = None
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH':
            garment = obj; break
    if not garment:
        print("ERROR: No mesh!"); sys.exit(1)

    print(f"  {garment.name}: {len(garment.data.vertices)} verts, {len(garment.data.polygons)} faces")

    # === 2. Cleanup ===
    print("[2] Cleaning garment...")
    bpy.context.view_layer.objects.active = garment
    garment.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.002)
    bpy.ops.mesh.delete_loose(use_verts=True, use_edges=True, use_faces=False)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"  Cleaned: {len(garment.data.vertices)} verts")

    # === 3. Decimate ===
    nf = len(garment.data.polygons)
    if nf > TARGET_FACES * 1.5:
        print(f"[3] Decimating {nf} -> {TARGET_FACES}...")
        mod = garment.modifiers.new("Decimate", 'DECIMATE')
        mod.ratio = TARGET_FACES / nf
        bpy.context.view_layer.objects.active = garment
        bpy.ops.object.modifier_apply(modifier=mod.name)
        print(f"  Result: {len(garment.data.polygons)} faces")

    # === 4. BBox ===
    bbox = [garment.matrix_world @ Vector(v) for v in garment.bound_box]
    min_co = Vector((min(v.x for v in bbox), min(v.y for v in bbox), min(v.z for v in bbox)))
    max_co = Vector((max(v.x for v in bbox), max(v.y for v in bbox), max(v.z for v in bbox)))
    center = (min_co + max_co) / 2
    size = max_co - min_co
    print(f"  Size: {size.x:.3f} x {size.y:.3f} x {size.z:.3f}")

    # === 5. Build armature ===
    print("[4] Creating armature...")
    bones_def, bone_info = build_tpose_bones(min_co, max_co, center, size)

    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.object.armature_add()
    armature = bpy.context.active_object
    armature.name = "VRM_Armature"
    armature.data.name = "VRM_Skeleton"

    bpy.ops.object.mode_set(mode='EDIT')
    for bone in list(armature.data.edit_bones):
        armature.data.edit_bones.remove(bone)

    bone_map = {}
    for name, parent_name, head, tail in bones_def:
        bone = armature.data.edit_bones.new(name)
        h, t = Vector(head), Vector(tail)
        if (t - h).length < MIN_BONE_LEN:
            d = (t - h).normalized() if (t - h).length > 1e-6 else Vector((0, 0, -1))
            t = h + d * MIN_BONE_LEN
        bone.head, bone.tail = h, t
        if parent_name and parent_name in bone_map:
            bone.parent = bone_map[parent_name]
            bone.use_connect = False
        bone_map[name] = bone

    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"  {len(armature.data.bones)} bones (with shoulder joints)")

    # === 6. Create proxy body ===
    print("[5] Creating proxy body...")
    proxy = create_proxy_body(bone_info, size)
    if not proxy:
        print("ERROR: Failed to create proxy body")
        sys.exit(1)

    # === 7. Bone heat on proxy body (watertight → always works) ===
    print("[6] Bone heat on proxy body...")
    bpy.ops.object.select_all(action='DESELECT')
    proxy.select_set(True)
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')

    # Verify proxy got weights
    proxy_ok = False
    if proxy.vertex_groups:
        total = sum(count_weighted(proxy, vg) for vg in proxy.vertex_groups)
        if total > 0:
            proxy_ok = True
            print(f"  Proxy bone heat SUCCESS: {total} weighted assignments")
            for vg in proxy.vertex_groups:
                c = count_weighted(proxy, vg)
                if c > 0:
                    print(f"    {vg.name}: {c}")

    if not proxy_ok:
        print("  Proxy bone heat FAILED — falling back to envelope on garment directly")
        # Direct envelope on garment as fallback
        bpy.ops.object.select_all(action='DESELECT')
        garment.select_set(True)
        armature.select_set(True)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')

        # Delete proxy
        bpy.ops.object.select_all(action='DESELECT')
        proxy.select_set(True)
        bpy.ops.object.delete()

        smooth_weights(garment, SMOOTH_ITERATIONS * 2, SMOOTH_FACTOR)
    else:
        # === 8. Transfer weights from proxy to garment ===
        print("[7] Transferring weights to garment...")

        # First, parent garment to armature (no weights yet)
        bpy.ops.object.select_all(action='DESELECT')
        garment.select_set(True)
        armature.select_set(True)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.parent_set(type='ARMATURE_NAME')

        # Create empty vertex groups on garment matching proxy
        for vg in proxy.vertex_groups:
            if vg.name not in garment.vertex_groups:
                garment.vertex_groups.new(name=vg.name)

        # Data Transfer modifier: copy weights from proxy
        bpy.ops.object.select_all(action='DESELECT')
        garment.select_set(True)
        bpy.context.view_layer.objects.active = garment

        dt_mod = garment.modifiers.new("WeightTransfer", 'DATA_TRANSFER')
        dt_mod.object = proxy
        dt_mod.use_vert_data = True
        dt_mod.data_types_verts = {'VGROUP_WEIGHTS'}
        dt_mod.vert_mapping = 'POLYINTERP_NEAREST'  # project to nearest surface

        bpy.ops.object.modifier_apply(modifier=dt_mod.name)
        print(f"  Weight transfer applied")

        # Smooth weights on garment
        print("[8] Smoothing garment weights...")
        smooth_weights(garment, SMOOTH_ITERATIONS, SMOOTH_FACTOR)

        # Delete proxy body
        bpy.ops.object.select_all(action='DESELECT')
        proxy.select_set(True)
        bpy.ops.object.delete()
        print("  Proxy body removed")

    # === 9. Verify ===
    print("[9] Verifying garment weights...")
    total_verts = len(garment.data.vertices)
    print(f"  {len(garment.vertex_groups)} groups, {total_verts} verts")
    for vg in garment.vertex_groups:
        c = count_weighted(garment, vg)
        if c > 0:
            print(f"    {vg.name}: {c}")

    # === 10. Export ===
    print(f"[10] Exporting: {OUTPUT_GLB}")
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
