"""
GLB exporter for rigged garment meshes.

Converts a RiggedMesh (with skeleton + bone weights) into a binary GLB file
compatible with Three.js / @react-three/fiber.
"""

from __future__ import annotations

import io
import json
import logging
import struct

import numpy as np
from PIL import Image

from .auto_rigger import RiggedMesh

logger = logging.getLogger(__name__)

# glTF constants
GLTF_COMPONENT_FLOAT = 5126
GLTF_COMPONENT_UNSIGNED_SHORT = 5123
GLTF_COMPONENT_UNSIGNED_BYTE = 5121
GLTF_ELEMENT_ARRAY_BUFFER = 34963
GLTF_ARRAY_BUFFER = 34962


def export_glb(
    rigged_mesh: RiggedMesh,
    diffuse_texture: Image.Image | None = None,
    normal_texture: Image.Image | None = None,
) -> bytes:
    """
    Export a rigged mesh as a binary GLB file.

    The GLB includes:
    - Mesh geometry (position, normal, texcoord)
    - Skin (joints + weights for SkinnedMesh)
    - Skeleton (bone hierarchy)
    - Textures (diffuse, optionally normal)

    Args:
        rigged_mesh: Mesh with skeleton binding
        diffuse_texture: Diffuse/albedo texture
        normal_texture: Normal map texture

    Returns:
        GLB file as bytes
    """
    # Build binary buffer
    buffer_data = bytearray()
    buffer_views: list[dict] = []
    accessors: list[dict] = []

    # === Geometry Data ===

    # Positions
    positions = rigged_mesh.vertices.astype(np.float32)
    pos_min = positions.min(axis=0).tolist()
    pos_max = positions.max(axis=0).tolist()
    pos_bytes = positions.tobytes()
    pos_view_idx = _add_buffer_view(
        buffer_data, buffer_views, pos_bytes, GLTF_ARRAY_BUFFER
    )
    pos_acc_idx = len(accessors)
    accessors.append(
        {
            "bufferView": pos_view_idx,
            "componentType": GLTF_COMPONENT_FLOAT,
            "count": len(positions),
            "type": "VEC3",
            "min": pos_min,
            "max": pos_max,
        }
    )

    # Normals
    if rigged_mesh.normals is not None:
        normals = rigged_mesh.normals.astype(np.float32)
    else:
        normals = _compute_normals(positions, rigged_mesh.faces)
    norm_bytes = normals.tobytes()
    norm_view_idx = _add_buffer_view(
        buffer_data, buffer_views, norm_bytes, GLTF_ARRAY_BUFFER
    )
    norm_acc_idx = len(accessors)
    accessors.append(
        {
            "bufferView": norm_view_idx,
            "componentType": GLTF_COMPONENT_FLOAT,
            "count": len(normals),
            "type": "VEC3",
        }
    )

    # UVs
    uv_acc_idx = None
    if rigged_mesh.uvs is not None:
        uvs = rigged_mesh.uvs.astype(np.float32)
        uv_bytes = uvs.tobytes()
        uv_view_idx = _add_buffer_view(
            buffer_data, buffer_views, uv_bytes, GLTF_ARRAY_BUFFER
        )
        uv_acc_idx = len(accessors)
        accessors.append(
            {
                "bufferView": uv_view_idx,
                "componentType": GLTF_COMPONENT_FLOAT,
                "count": len(uvs),
                "type": "VEC2",
            }
        )

    # Indices
    indices = rigged_mesh.faces.astype(np.uint16).flatten()
    idx_bytes = indices.tobytes()
    idx_view_idx = _add_buffer_view(
        buffer_data, buffer_views, idx_bytes, GLTF_ELEMENT_ARRAY_BUFFER
    )
    idx_acc_idx = len(accessors)
    accessors.append(
        {
            "bufferView": idx_view_idx,
            "componentType": GLTF_COMPONENT_UNSIGNED_SHORT,
            "count": len(indices),
            "type": "SCALAR",
        }
    )

    # === Skinning Data ===

    # JOINTS_0 (4 joint indices per vertex, uint8)
    num_verts = len(positions)
    joints_data = np.zeros((num_verts, 4), dtype=np.uint8)
    weights_data = np.zeros((num_verts, 4), dtype=np.float32)

    for i, bw in enumerate(rigged_mesh.bone_weights):
        for j in range(min(4, len(bw.bone_indices))):
            joints_data[i, j] = bw.bone_indices[j]
            weights_data[i, j] = bw.bone_weights[j]

    joints_bytes = joints_data.tobytes()
    joints_view_idx = _add_buffer_view(
        buffer_data, buffer_views, joints_bytes, GLTF_ARRAY_BUFFER
    )
    joints_acc_idx = len(accessors)
    accessors.append(
        {
            "bufferView": joints_view_idx,
            "componentType": GLTF_COMPONENT_UNSIGNED_BYTE,
            "count": num_verts,
            "type": "VEC4",
        }
    )

    weights_bytes = weights_data.tobytes()
    weights_view_idx = _add_buffer_view(
        buffer_data, buffer_views, weights_bytes, GLTF_ARRAY_BUFFER
    )
    weights_acc_idx = len(accessors)
    accessors.append(
        {
            "bufferView": weights_view_idx,
            "componentType": GLTF_COMPONENT_FLOAT,
            "count": num_verts,
            "type": "VEC4",
        }
    )

    # Inverse bind matrices (glTF uses column-major; numpy is row-major → transpose)
    ibm = rigged_mesh.skeleton.inverse_bind_matrices.astype(np.float32)
    ibm = np.ascontiguousarray(ibm.transpose(0, 2, 1))
    ibm_bytes = ibm.tobytes()
    ibm_view_idx = _add_buffer_view(
        buffer_data, buffer_views, ibm_bytes, GLTF_ARRAY_BUFFER
    )
    ibm_acc_idx = len(accessors)
    accessors.append(
        {
            "bufferView": ibm_view_idx,
            "componentType": GLTF_COMPONENT_FLOAT,
            "count": len(ibm),
            "type": "MAT4",
        }
    )

    # === Textures ===
    images_gltf: list[dict] = []
    textures_gltf: list[dict] = []
    materials_gltf: list[dict] = []

    material: dict = {
        "pbrMetallicRoughness": {
            "metallicFactor": 0.0,
            "roughnessFactor": 0.8,
        },
        "doubleSided": True,
    }

    if diffuse_texture is not None:
        img_bytes = _image_to_png_bytes(diffuse_texture)
        img_view_idx = _add_buffer_view(buffer_data, buffer_views, img_bytes, None)
        img_idx = len(images_gltf)
        images_gltf.append(
            {"bufferView": img_view_idx, "mimeType": "image/png"}
        )
        tex_idx = len(textures_gltf)
        textures_gltf.append({"source": img_idx})
        material["pbrMetallicRoughness"]["baseColorTexture"] = {"index": tex_idx}

    if normal_texture is not None:
        img_bytes = _image_to_png_bytes(normal_texture)
        img_view_idx = _add_buffer_view(buffer_data, buffer_views, img_bytes, None)
        img_idx = len(images_gltf)
        images_gltf.append(
            {"bufferView": img_view_idx, "mimeType": "image/png"}
        )
        tex_idx = len(textures_gltf)
        textures_gltf.append({"source": img_idx})
        material["normalTexture"] = {"index": tex_idx}

    materials_gltf.append(material)

    # === Build Skeleton Nodes ===
    skeleton = rigged_mesh.skeleton
    num_bones = len(skeleton.bone_names)

    # Node indices: 0 = root mesh node, 1..num_bones = bone nodes
    bone_node_start = 1
    joint_nodes = list(range(bone_node_start, bone_node_start + num_bones))

    nodes: list[dict] = []

    # Mesh node (the SkinnedMesh)
    mesh_attributes: dict = {
        "POSITION": pos_acc_idx,
        "NORMAL": norm_acc_idx,
        "JOINTS_0": joints_acc_idx,
        "WEIGHTS_0": weights_acc_idx,
    }
    if uv_acc_idx is not None:
        mesh_attributes["TEXCOORD_0"] = uv_acc_idx

    nodes.append(
        {
            "name": "GarmentMesh",
            "mesh": 0,
            "skin": 0,
        }
    )

    # Bone nodes
    for i in range(num_bones):
        bone_node: dict = {"name": skeleton.bone_names[i]}

        # Compute local translation (relative to parent)
        pos = skeleton.bone_positions[i]
        parent_idx = skeleton.bone_parents[i]
        if parent_idx >= 0:
            parent_pos = skeleton.bone_positions[parent_idx]
            local = pos - parent_pos
        else:
            local = pos

        bone_node["translation"] = local.tolist()

        # Add children
        children = [
            j + bone_node_start
            for j in range(num_bones)
            if skeleton.bone_parents[j] == i
        ]
        if children:
            bone_node["children"] = children

        nodes.append(bone_node)

    # === Build glTF JSON ===
    gltf: dict = {
        "asset": {"version": "2.0", "generator": "AR-VTON Garment Converter"},
        "scene": 0,
        "scenes": [
            {"nodes": [0, bone_node_start]}  # mesh + skeleton root
        ],
        "nodes": nodes,
        "meshes": [
            {
                "primitives": [
                    {
                        "attributes": mesh_attributes,
                        "indices": idx_acc_idx,
                        "material": 0,
                    }
                ]
            }
        ],
        "skins": [
            {
                "inverseBindMatrices": ibm_acc_idx,
                "joints": joint_nodes,
                "skeleton": bone_node_start,  # root bone
            }
        ],
        "materials": materials_gltf,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buffer_data)}],
    }

    if images_gltf:
        gltf["images"] = images_gltf
    if textures_gltf:
        gltf["textures"] = textures_gltf

    # === Encode as GLB ===
    json_str = json.dumps(gltf, separators=(",", ":"))
    json_bytes = json_str.encode("utf-8")

    # Pad JSON to 4-byte alignment
    json_pad = (4 - len(json_bytes) % 4) % 4
    json_bytes += b" " * json_pad

    # Pad binary buffer to 4-byte alignment
    bin_pad = (4 - len(buffer_data) % 4) % 4
    buffer_data += b"\x00" * bin_pad

    # GLB header
    total_length = 12 + 8 + len(json_bytes) + 8 + len(buffer_data)

    glb = bytearray()
    # Header
    glb += struct.pack("<III", 0x46546C67, 2, total_length)  # magic, version, length
    # JSON chunk
    glb += struct.pack("<II", len(json_bytes), 0x4E4F534A)  # length, type=JSON
    glb += json_bytes
    # Binary chunk
    glb += struct.pack("<II", len(buffer_data), 0x004E4942)  # length, type=BIN
    glb += buffer_data

    return bytes(glb)


def _add_buffer_view(
    buffer_data: bytearray,
    buffer_views: list[dict],
    data: bytes,
    target: int | None,
) -> int:
    """Add data to the buffer and create a bufferView entry."""
    # Align to 4 bytes
    padding = (4 - len(buffer_data) % 4) % 4
    buffer_data += b"\x00" * padding

    offset = len(buffer_data)
    buffer_data += data

    view: dict = {
        "buffer": 0,
        "byteOffset": offset,
        "byteLength": len(data),
    }
    if target is not None:
        view["target"] = target

    idx = len(buffer_views)
    buffer_views.append(view)
    return idx


def _compute_normals(
    vertices: np.ndarray, faces: np.ndarray
) -> np.ndarray:
    """Compute per-vertex normals from face normals (area-weighted)."""
    normals = np.zeros_like(vertices)

    for face in faces:
        v0, v1, v2 = vertices[face[0]], vertices[face[1]], vertices[face[2]]
        edge1 = v1 - v0
        edge2 = v2 - v0
        face_normal = np.cross(edge1, edge2)
        normals[face[0]] += face_normal
        normals[face[1]] += face_normal
        normals[face[2]] += face_normal

    # Normalize
    lengths = np.linalg.norm(normals, axis=1, keepdims=True)
    lengths = np.maximum(lengths, 1e-8)
    normals /= lengths

    return normals.astype(np.float32)


def _image_to_png_bytes(image: Image.Image) -> bytes:
    """Convert a PIL Image to PNG bytes."""
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()
