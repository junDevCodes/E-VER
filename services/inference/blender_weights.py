"""
Blender headless v2: BFS segmentation + PCA sleeve detection + improved weight transfer

Changes from v1:
- BFS topology segmentation (from auto_rigger.py) replaces broken torso_hw heuristic
- PCA sleeve axis detection replaces inner/outer percentile method
- Adaptive thresholds from body bone positions
- bone_heuristic='BLENDER' for better import fidelity
- POLYINTERP_VNORPROJ with NEAREST fallback

Usage: wsl bash -c 'blender --background --python /mnt/c/.../blender_weights.py'
"""
import bpy, os, sys, json, traceback, math
import numpy as np
from collections import deque

try:
    bpy.ops.preferences.addon_enable(module='io_scene_gltf2')
    BASE = '/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference/test_output/render'

    print('=' * 60)
    print('  Blender Weight Transfer v2')
    print('  BFS segmentation + PCA sleeve + VNORPROJ')
    print('=' * 60)

    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)

    # ── 1. Import avatar ────────────────────────────────────
    print('\n[1] Import avatar...')
    bpy.ops.import_scene.gltf(
        filepath=f'{BASE}/rigged_avatar.glb',
        bone_heuristic='BLENDER'
    )
    body = bpy.data.objects['body_mesh']
    arm = bpy.data.objects['body_world']
    for obj in list(bpy.data.objects):
        if obj.type in ('EMPTY', 'CAMERA', 'LIGHT') or obj.name == 'Cube':
            bpy.data.objects.remove(obj, do_unlink=True)

    bone_names = [vg.name for vg in body.vertex_groups]
    print(f'  Body: {len(body.data.vertices)} verts, {len(bone_names)} groups')

    # ── 2. Import garment ───────────────────────────────────
    print('\n[2] Import garment...')
    bpy.ops.import_scene.gltf(
        filepath=f'{BASE}/trellis2_output_7_review/attempts/trellis2_output (7).glb')
    cloth = None
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and obj != body:
            cloth = obj
            break
    for obj in list(bpy.data.objects):
        if obj.type == 'EMPTY' and obj != arm:
            bpy.data.objects.remove(obj, do_unlink=True)
    print(f'  Garment: {len(cloth.data.vertices)} verts')

    # Apply transforms
    for obj in [body, cloth]:
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # ── 3. Scale + align ────────────────────────────────────
    print('\n[3] Scale + align...')
    bvs = np.array([list(body.matrix_world @ v.co) for v in body.data.vertices])
    cvs = np.array([list(cloth.matrix_world @ v.co) for v in cloth.data.vertices])

    body_w = bvs[:, 0].max() - bvs[:, 0].min()
    cloth_w = cvs[:, 0].max() - cvs[:, 0].min()
    scale = body_w / cloth_w * 1.05
    cloth.scale = (scale, scale, scale)
    bpy.context.view_layer.objects.active = cloth
    cloth.select_set(True)
    bpy.ops.object.transform_apply(scale=True)

    cvs2 = np.array([list(cloth.matrix_world @ v.co) for v in cloth.data.vertices])
    dx = (bvs[:, 0].min() + bvs[:, 0].max()) / 2 - (cvs2[:, 0].min() + cvs2[:, 0].max()) / 2
    dy = (bvs[:, 1].min() + bvs[:, 1].max()) / 2 - (cvs2[:, 1].min() + cvs2[:, 1].max()) / 2
    dz = bvs[:, 2].max() - cvs2[:, 2].max()
    cloth.location = (dx, dy, dz)
    bpy.ops.object.transform_apply(location=True)
    print(f'  Scale={scale:.3f}, offset=({dx:.3f},{dy:.3f},{dz:.3f})')

    # ── 4. Load sleeve detection results (from detect_sleeves.py) ──
    print('\n[4] Loading sleeve detection...')
    nv_cloth = len(cloth.data.vertices)
    l_uparm_bone = arm.data.bones.get('l_uparm')
    r_uparm_bone = arm.data.bones.get('r_uparm')

    sleeve_json = f'{BASE}/sleeve_detection.json'
    posed = False

    if os.path.exists(sleeve_json) and l_uparm_bone and r_uparm_bone:
        with open(sleeve_json) as f:
            sd = json.load(f)
        delta_deg = sd.get('delta_deg', 0)
        print(f'  Sleeve angle: {sd["left_angle_deg"]:.1f}° below horizontal')
        print(f'  Body arm angle: ~40.7° below horizontal')
        print(f'  Delta: {delta_deg:.1f}°')

        if abs(delta_deg) > 2:
            delta_rad = math.radians(delta_deg)
            bpy.context.view_layer.objects.active = arm
            bpy.ops.object.mode_set(mode='POSE')

            l_pb = arm.pose.bones.get('l_uparm')
            r_pb = arm.pose.bones.get('r_uparm')
            if l_pb:
                l_pb.rotation_mode = 'XYZ'
                l_pb.rotation_euler = (0, delta_rad, 0)
            if r_pb:
                r_pb.rotation_mode = 'XYZ'
                r_pb.rotation_euler = (0, -delta_rad, 0)

            bpy.ops.object.mode_set(mode='OBJECT')
            bpy.context.view_layer.update()
            posed = True
            print(f'  Posed arms: ±{delta_deg:.1f}° (Blender Y-axis rotation)')
        else:
            print(f'  Delta < 2°, skipping pose')
    else:
        print(f'  No sleeve_detection.json or bones not found, skipping pose')

    # ── 6. Parent + Data Transfer ───────────────────────────
    print('\n[6] Weight transfer...')
    bpy.ops.object.select_all(action='DESELECT')
    cloth.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_NAME')

    bpy.context.view_layer.objects.active = cloth

    # Try VNORPROJ first (normal-projected, better for sleeves)
    dt = cloth.modifiers.new('WT', 'DATA_TRANSFER')
    dt.object = body
    dt.use_vert_data = True
    dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_VNORPROJ'
    bpy.ops.object.modifier_apply(modifier='WT')

    weighted_vnorproj = sum(1 for v in cloth.data.vertices
                            if any(g.weight > 0.01 for g in v.groups))
    print(f'  VNORPROJ weighted: {weighted_vnorproj}/{nv_cloth} ({100*weighted_vnorproj/nv_cloth:.1f}%)')

    # Fallback: if VNORPROJ covered <85%, add NEAREST pass for remaining
    if weighted_vnorproj < nv_cloth * 0.85:
        print(f'  VNORPROJ insufficient, adding NEAREST fallback...')
        dt2 = cloth.modifiers.new('WT2', 'DATA_TRANSFER')
        dt2.object = body
        dt2.use_vert_data = True
        dt2.data_types_verts = {'VGROUP_WEIGHTS'}
        dt2.vert_mapping = 'POLYINTERP_NEAREST'
        bpy.ops.object.modifier_apply(modifier='WT2')
        weighted_final = sum(1 for v in cloth.data.vertices
                             if any(g.weight > 0.01 for g in v.groups))
        print(f'  After NEAREST fallback: {weighted_final}/{nv_cloth} ({100*weighted_final/nv_cloth:.1f}%)')
    else:
        weighted_final = weighted_vnorproj

    # ── 7. Clear pose ───────────────────────────────────────
    if posed:
        print('\n[7] Clear pose...')
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='POSE')
        bpy.ops.pose.select_all(action='SELECT')
        bpy.ops.pose.rot_clear()
        bpy.ops.pose.loc_clear()
        bpy.ops.pose.scale_clear()
        bpy.ops.object.mode_set(mode='OBJECT')
        bpy.context.view_layer.update()

    # ── 8. Apply armature → bake rest-pose vertices ─────────
    print('\n[8] Bake rest pose into garment...')
    bpy.context.view_layer.objects.active = cloth
    cloth.select_set(True)
    for mod in cloth.modifiers:
        if mod.type == 'ARMATURE':
            bpy.ops.object.modifier_apply(modifier=mod.name)
            break

    # ── 9. Extract data → NPZ ──────────────────────────────
    print('\n[9] Extract weights...')
    nv = len(cloth.data.vertices)
    verts = np.array([list(v.co) for v in cloth.data.vertices], dtype=np.float32)

    faces_list = []
    for p in cloth.data.polygons:
        if len(p.vertices) == 3:
            faces_list.append(list(p.vertices))
    faces = np.array(faces_list, dtype=np.int32)

    uvs = np.zeros((nv, 2), dtype=np.float32)
    if cloth.data.uv_layers:
        uv_layer = cloth.data.uv_layers[0]
        for poly in cloth.data.polygons:
            for li, vi in zip(poly.loop_indices, poly.vertices):
                uvs[vi] = list(uv_layer.data[li].uv)

    normals = np.array([list(v.normal) for v in cloth.data.vertices], dtype=np.float32)

    cloth_vg_names = [vg.name for vg in cloth.vertex_groups]
    joints_arr = np.zeros((nv, 4), dtype=np.int32)
    weights_arr = np.zeros((nv, 4), dtype=np.float32)

    for vi, v in enumerate(cloth.data.vertices):
        groups = [(g.group, g.weight) for g in v.groups if g.weight > 0.001]
        groups.sort(key=lambda x: x[1], reverse=True)
        groups = groups[:4]
        total = sum(w for _, w in groups)
        for j, (gi, w) in enumerate(groups):
            vg_name = cloth_vg_names[gi] if gi < len(cloth_vg_names) else ''
            if vg_name in bone_names:
                joints_arr[vi, j] = bone_names.index(vg_name)
            weights_arr[vi, j] = w / total if total > 0 else 0

    out_path = f'{BASE}/garment_weights.npz'
    np.savez(out_path,
             vertices=verts, faces=faces, normals=normals, uvs=uvs,
             joints=joints_arr, weights=weights_arr,
             bone_names=json.dumps(bone_names))

    print(f'\n  Saved: garment_weights.npz ({os.path.getsize(out_path) // 1024} KB)')
    print(f'  Vertices: {nv}, Faces: {len(faces)}')
    print(f'  Weighted: {weighted_final}/{nv} ({100*weighted_final/nv:.1f}%)')
    print(f'  Arm matching: delta={sd.get("delta_deg", "N/A")}°' if 'sd' in dir() else '  No arm matching')
    print('  DONE!')

except Exception as e:
    traceback.print_exc()
    sys.exit(1)
