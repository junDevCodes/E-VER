"""Blender headless: compute garment weights via posed avatar, save to .npz"""
import bpy, os, sys, json, traceback, math
import numpy as np
from mathutils import Vector

try:
    bpy.ops.preferences.addon_enable(module='io_scene_gltf2')
    BASE = '/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference/test_output/render'

    print('=' * 60)
    print('  Blender Weight Computation (posed transfer, npz output)')
    print('=' * 60)

    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)

    # 1. Import avatar
    print('\n[1] Import avatar...')
    bpy.ops.import_scene.gltf(filepath=f'{BASE}/rigged_avatar.glb')
    body = bpy.data.objects['body_mesh']
    arm = bpy.data.objects['body_world']
    for obj in list(bpy.data.objects):
        if obj.type in ('EMPTY', 'CAMERA', 'LIGHT') or obj.name == 'Cube':
            bpy.data.objects.remove(obj, do_unlink=True)

    bone_names = [vg.name for vg in body.vertex_groups]
    print(f'  Body: {len(body.data.vertices)} verts, {len(bone_names)} groups')

    # 2. Import garment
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

    # 3. Get dimensions
    bvs = np.array([list(body.matrix_world @ v.co) for v in body.data.vertices])
    cvs = np.array([list(cloth.matrix_world @ v.co) for v in cloth.data.vertices])

    # 4. Scale + align
    print('\n[3] Scale + align...')
    bw = bvs[:, 0].max() - bvs[:, 0].min()
    cw = cvs[:, 0].max() - cvs[:, 0].min()
    scale = bw / cw * 1.05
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

    # 5. Detect garment sleeve angle & pose avatar to match
    print('\n[4] Pose avatar arms to garment...')
    cvs3 = np.array([list(cloth.matrix_world @ v.co) for v in cloth.data.vertices])

    # Body torso half-width
    torso_mask = (bvs[:, 2] > np.percentile(bvs[:, 2], 40)) & \
                 (bvs[:, 2] < np.percentile(bvs[:, 2], 80))
    torso_hw = np.percentile(np.abs(bvs[torso_mask, 0]), 85)

    # Garment sleeve vertices
    l_sleeve = cvs3[cvs3[:, 0] < -torso_hw * 1.5]
    r_sleeve = cvs3[cvs3[:, 0] > torso_hw * 1.5]
    print(f'  Torso half-width: {torso_hw:.3f}')
    print(f'  L sleeve verts: {len(l_sleeve)}, R sleeve: {len(r_sleeve)}')

    # Pose arms if significant sleeve region exists
    if len(l_sleeve) > 50:
        # Garment sleeve direction
        l_inner = l_sleeve[l_sleeve[:, 0] > np.percentile(l_sleeve[:, 0], 70)]
        l_outer = l_sleeve[l_sleeve[:, 0] < np.percentile(l_sleeve[:, 0], 30)]
        sleeve_dir = l_outer.mean(axis=0) - l_inner.mean(axis=0)
        sleeve_dir_n = sleeve_dir / np.linalg.norm(sleeve_dir)

        # Body arm direction
        l_bone = arm.data.bones.get('l_uparm')
        if l_bone:
            body_dir = (l_bone.tail_local - l_bone.head_local).normalized()

            # Compute angle difference in XZ plane (horizontal-vertical plane)
            body_angle = math.atan2(body_dir.z, body_dir.x)
            sleeve_angle = math.atan2(sleeve_dir_n[2], sleeve_dir_n[0])
            delta = sleeve_angle - body_angle
            delta = max(min(delta, math.radians(40)), math.radians(-40))

            print(f'  Body arm angle: {math.degrees(body_angle):.1f} deg')
            print(f'  Sleeve angle: {math.degrees(sleeve_angle):.1f} deg')
            print(f'  Delta (clamped): {math.degrees(delta):.1f} deg')

            # Apply to pose bones
            bpy.context.view_layer.objects.active = arm
            bpy.ops.object.mode_set(mode='POSE')

            l_pb = arm.pose.bones.get('l_uparm')
            r_pb = arm.pose.bones.get('r_uparm')
            if l_pb:
                l_pb.rotation_mode = 'XYZ'
                l_pb.rotation_euler = (0, delta, 0)
            if r_pb:
                r_pb.rotation_mode = 'XYZ'
                r_pb.rotation_euler = (0, -delta, 0)

            bpy.ops.object.mode_set(mode='OBJECT')
            bpy.context.view_layer.update()
            print(f'  Posed avatar arms by {math.degrees(delta):.1f} deg')

    # 6. Parent garment to armature + Data Transfer
    print('\n[5] Weight transfer...')
    bpy.ops.object.select_all(action='DESELECT')
    cloth.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_NAME')

    bpy.context.view_layer.objects.active = cloth
    dt = cloth.modifiers.new('WT', 'DATA_TRANSFER')
    dt.object = body
    dt.use_vert_data = True
    dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_NEAREST'
    bpy.ops.object.modifier_apply(modifier='WT')

    weighted = sum(1 for v in cloth.data.vertices
                   if any(g.weight > 0.01 for g in v.groups))
    print(f'  Weighted: {weighted}/{len(cloth.data.vertices)}')

    # 7. Clear pose → garment follows armature back to rest
    print('\n[6] Clear pose...')
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.rot_clear()
    bpy.ops.pose.loc_clear()
    bpy.ops.pose.scale_clear()
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    # 8. Apply armature on garment to bake rest-pose vertices
    print('\n[7] Bake rest pose into garment...')
    bpy.context.view_layer.objects.active = cloth
    cloth.select_set(True)
    for mod in cloth.modifiers:
        if mod.type == 'ARMATURE':
            bpy.ops.object.modifier_apply(modifier=mod.name)
            break

    # 9. Extract data
    print('\n[8] Extract weights...')
    nv = len(cloth.data.vertices)
    verts = np.array([list(v.co) for v in cloth.data.vertices], dtype=np.float32)

    faces_list = []
    for p in cloth.data.polygons:
        if len(p.vertices) == 3:
            faces_list.append(list(p.vertices))
    faces = np.array(faces_list, dtype=np.int32)

    # UVs
    uvs = np.zeros((nv, 2), dtype=np.float32)
    if cloth.data.uv_layers:
        uv_layer = cloth.data.uv_layers[0]
        for poly in cloth.data.polygons:
            for li, vi in zip(poly.loop_indices, poly.vertices):
                uvs[vi] = list(uv_layer.data[li].uv)

    # Normals
    normals = np.array([list(v.normal) for v in cloth.data.vertices], dtype=np.float32)

    # Weights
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
    print(f'  Vertices: {nv}, Faces: {len(faces)}, Weighted: {weighted}/{nv}')
    print('  DONE!')

except Exception as e:
    traceback.print_exc()
    sys.exit(1)
