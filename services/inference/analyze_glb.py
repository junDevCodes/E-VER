"""Analyze GLB files to understand their structure for weight transfer pipeline."""

import json
import struct
import sys
from pathlib import Path

import numpy as np


def parse_glb(path: str) -> tuple[dict, bytes]:
    """Parse GLB file into JSON header and binary buffer."""
    with open(path, "rb") as f:
        data = f.read()

    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, f"Not a GLB file: {hex(magic)}"

    # JSON chunk
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A
    json_str = data[20 : 20 + json_len].decode("utf-8").rstrip()
    gltf = json.loads(json_str)

    # Binary chunk
    bin_offset = 20 + json_len
    if bin_offset < len(data):
        bin_len, bin_type = struct.unpack_from("<II", data, bin_offset)
        bin_data = data[bin_offset + 8 : bin_offset + 8 + bin_len]
    else:
        bin_data = b""

    return gltf, bin_data


COMPONENT_TYPES = {
    5120: ("int8", 1, np.int8),
    5121: ("uint8", 1, np.uint8),
    5122: ("int16", 2, np.int16),
    5123: ("uint16", 2, np.uint16),
    5125: ("uint32", 4, np.uint32),
    5126: ("float32", 4, np.float32),
}

TYPE_COUNTS = {
    "SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4,
    "MAT2": 4, "MAT3": 9, "MAT4": 16,
}


def read_accessor(gltf: dict, bin_data: bytes, acc_idx: int) -> np.ndarray:
    """Read accessor data from binary buffer."""
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]

    comp_name, comp_size, comp_dtype = COMPONENT_TYPES[acc["componentType"]]
    num_components = TYPE_COUNTS[acc["type"]]
    count = acc["count"]

    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", comp_size * num_components)

    if stride == comp_size * num_components:
        # Tightly packed
        arr = np.frombuffer(
            bin_data, dtype=comp_dtype, count=count * num_components, offset=offset
        )
    else:
        # Strided
        arr = np.zeros(count * num_components, dtype=comp_dtype)
        for i in range(count):
            start = offset + i * stride
            chunk = np.frombuffer(bin_data, dtype=comp_dtype, count=num_components, offset=start)
            arr[i * num_components : (i + 1) * num_components] = chunk

    if num_components > 1:
        arr = arr.reshape(count, num_components)

    return arr


def analyze_glb(path: str) -> None:
    """Print detailed analysis of a GLB file."""
    print(f"\n{'='*80}")
    print(f"  Analyzing: {Path(path).name}")
    print(f"  Size: {Path(path).stat().st_size / 1024:.1f} KB")
    print(f"{'='*80}")

    gltf, bin_data = parse_glb(path)

    # --- Scenes & Nodes ---
    print(f"\n--- Scenes ---")
    for i, scene in enumerate(gltf.get("scenes", [])):
        print(f"  Scene {i}: nodes={scene.get('nodes', [])}")

    print(f"\n--- Nodes ({len(gltf.get('nodes', []))}) ---")
    for i, node in enumerate(gltf.get("nodes", [])):
        name = node.get("name", f"node_{i}")
        extras = []
        if "mesh" in node:
            extras.append(f"mesh={node['mesh']}")
        if "skin" in node:
            extras.append(f"skin={node['skin']}")
        if "translation" in node:
            t = node["translation"]
            extras.append(f"pos=[{t[0]:.3f},{t[1]:.3f},{t[2]:.3f}]")
        if "rotation" in node:
            r = node["rotation"]
            extras.append(f"rot=[{r[0]:.3f},{r[1]:.3f},{r[2]:.3f},{r[3]:.3f}]")
        if "scale" in node:
            s = node["scale"]
            extras.append(f"scale=[{s[0]:.3f},{s[1]:.3f},{s[2]:.3f}]")
        if "children" in node:
            extras.append(f"children={node['children']}")
        info = ", ".join(extras)
        print(f"  [{i}] {name}: {info}")

    # --- Meshes ---
    print(f"\n--- Meshes ({len(gltf.get('meshes', []))}) ---")
    for i, mesh in enumerate(gltf.get("meshes", [])):
        name = mesh.get("name", f"mesh_{i}")
        print(f"  Mesh {i}: '{name}'")
        for j, prim in enumerate(mesh.get("primitives", [])):
            attrs = prim.get("attributes", {})
            print(f"    Primitive {j}: attrs={list(attrs.keys())}")

            # Read positions to get vertex count & bounds
            if "POSITION" in attrs:
                positions = read_accessor(gltf, bin_data, attrs["POSITION"])
                print(f"      POSITION: {positions.shape}, "
                      f"min=[{positions.min(0)[0]:.4f},{positions.min(0)[1]:.4f},{positions.min(0)[2]:.4f}], "
                      f"max=[{positions.max(0)[0]:.4f},{positions.max(0)[1]:.4f},{positions.max(0)[2]:.4f}]")
                extent = positions.max(0) - positions.min(0)
                print(f"      Extent: [{extent[0]:.4f}, {extent[1]:.4f}, {extent[2]:.4f}]")

            if "indices" in prim:
                indices = read_accessor(gltf, bin_data, prim["indices"])
                num_faces = len(indices) // 3
                print(f"      Indices: {len(indices)} ({num_faces} faces)")

            if "NORMAL" in attrs:
                normals = read_accessor(gltf, bin_data, attrs["NORMAL"])
                print(f"      NORMAL: {normals.shape}")

            if "TEXCOORD_0" in attrs:
                uvs = read_accessor(gltf, bin_data, attrs["TEXCOORD_0"])
                print(f"      TEXCOORD_0: {uvs.shape}")

            if "JOINTS_0" in attrs:
                joints = read_accessor(gltf, bin_data, attrs["JOINTS_0"])
                print(f"      JOINTS_0: {joints.shape}, dtype={joints.dtype}, "
                      f"unique_joints={np.unique(joints).tolist()}")

            if "WEIGHTS_0" in attrs:
                weights = read_accessor(gltf, bin_data, attrs["WEIGHTS_0"])
                print(f"      WEIGHTS_0: {weights.shape}, "
                      f"min={weights.min():.6f}, max={weights.max():.6f}")
                # Check weight sums
                weight_sums = weights.sum(axis=1)
                print(f"      Weight sums: min={weight_sums.min():.4f}, "
                      f"max={weight_sums.max():.4f}, "
                      f"mean={weight_sums.mean():.4f}")

    # --- Skins ---
    print(f"\n--- Skins ({len(gltf.get('skins', []))}) ---")
    for i, skin in enumerate(gltf.get("skins", [])):
        name = skin.get("name", f"skin_{i}")
        joints = skin.get("joints", [])
        print(f"  Skin {i}: '{name}'")
        print(f"    Joints ({len(joints)}): {joints}")
        if "skeleton" in skin:
            print(f"    Skeleton root: node {skin['skeleton']}")

        # Print joint names
        if joints:
            joint_names = []
            for j_idx in joints:
                node = gltf["nodes"][j_idx]
                joint_names.append(node.get("name", f"node_{j_idx}"))
            print(f"    Joint names: {joint_names}")

        # Read inverse bind matrices
        if "inverseBindMatrices" in skin:
            ibm = read_accessor(gltf, bin_data, skin["inverseBindMatrices"])
            print(f"    InverseBindMatrices: {ibm.shape}")

            # Extract bone positions from IBM (position = -IBM[:3,3] for translation-only IBMs)
            if ibm.shape[0] > 0:
                print(f"    Bone positions (from IBM):")
                for k, jname in enumerate(joint_names):
                    m = ibm[k].reshape(4, 4)
                    # glTF stores column-major, so transpose for row-major
                    # The translation in IBM is -bone_position for simple translation IBMs
                    pos = -m[:3, 3]  # Try direct
                    pos_t = -m[3, :3]  # Try transposed (column-major)
                    print(f"      [{k}] {jname}: row-major=({pos[0]:.4f},{pos[1]:.4f},{pos[2]:.4f}), "
                          f"col-major=({pos_t[0]:.4f},{pos_t[1]:.4f},{pos_t[2]:.4f})")

    # --- Animations ---
    anims = gltf.get("animations", [])
    if anims:
        print(f"\n--- Animations ({len(anims)}) ---")
        for i, anim in enumerate(anims):
            print(f"  Animation {i}: '{anim.get('name', '')}', "
                  f"channels={len(anim.get('channels', []))}, "
                  f"samplers={len(anim.get('samplers', []))}")

    # --- Materials ---
    mats = gltf.get("materials", [])
    if mats:
        print(f"\n--- Materials ({len(mats)}) ---")
        for i, mat in enumerate(mats):
            name = mat.get("name", f"mat_{i}")
            pbr = mat.get("pbrMetallicRoughness", {})
            print(f"  [{i}] {name}: metallic={pbr.get('metallicFactor', 1.0)}, "
                  f"roughness={pbr.get('roughnessFactor', 1.0)}, "
                  f"doubleSided={mat.get('doubleSided', False)}")
            if "baseColorTexture" in pbr:
                print(f"    Has baseColorTexture")
            if "baseColorFactor" in pbr:
                print(f"    baseColorFactor={pbr['baseColorFactor']}")

    # --- Images ---
    images = gltf.get("images", [])
    if images:
        print(f"\n--- Images ({len(images)}) ---")
        for i, img in enumerate(images):
            print(f"  [{i}] mimeType={img.get('mimeType', '?')}, "
                  f"bufferView={img.get('bufferView', '?')}")

    # --- Extensions ---
    exts = gltf.get("extensionsUsed", [])
    if exts:
        print(f"\n--- Extensions Used: {exts}")

    print()


if __name__ == "__main__":
    avatar_path = r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference\test_output\render\person_0 (2).glb"
    clothing_path = r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference\test_output\render\trellis2_output_7_review\attempts\trellis2_output (7).glb"

    analyze_glb(avatar_path)
    analyze_glb(clothing_path)
