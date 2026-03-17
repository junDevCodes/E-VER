"""Debug avatar GLB: full transform chain, body_mesh hierarchy, actual world positions."""
import json, sys
import numpy as np
sys.path.insert(0, ".")
from weight_transfer import parse_glb, read_acc

g, b = parse_glb("test_output/render/rigged_avatar.glb")

# Build parent map
parent_of = {}
for i, node in enumerate(g["nodes"]):
    for ch in node.get("children", []):
        parent_of[ch] = i

# Find body_mesh and print full ancestry
body_mesh_idx = None
for i, node in enumerate(g["nodes"]):
    if node.get("name") == "body_mesh":
        body_mesh_idx = i
        break

print("=== body_mesh ancestry (from mesh to scene root) ===")
idx = body_mesh_idx
while idx is not None:
    node = g["nodes"][idx]
    name = node.get("name", "?")
    t = node.get("translation")
    r = node.get("rotation")
    s = node.get("scale")
    m = node.get("matrix")
    print(f"  node {idx} \"{name}\":")
    if t: print(f"    translation: {t}")
    if r: print(f"    rotation:    {r}")
    if s: print(f"    scale:       {s}")
    if m: print(f"    matrix:      {m[:4]}...")
    if not any([t, r, s, m]): print(f"    (identity)")
    idx = parent_of.get(idx)

# Also check body_mesh's mesh data
print(f"\n=== body_mesh vertex data ===")
prim = g["meshes"][g["nodes"][body_mesh_idx]["mesh"]]["primitives"][0]
pos = read_acc(g, b, prim["attributes"]["POSITION"])
print(f"  verts: {len(pos)}")
print(f"  X: [{pos[:,0].min():.4f}, {pos[:,0].max():.4f}]")
print(f"  Y: [{pos[:,1].min():.4f}, {pos[:,1].max():.4f}]")
print(f"  Z: [{pos[:,2].min():.4f}, {pos[:,2].max():.4f}]")

# Compute actual world transform for body_mesh
print(f"\n=== Computing body_mesh world transform ===")
def node_local_matrix(node):
    if "matrix" in node:
        return np.array(node["matrix"]).reshape(4,4).T  # col-major → row-major
    M = np.eye(4)
    if "scale" in node:
        s = node["scale"]
        M = np.diag([s[0], s[1], s[2], 1.0]) @ M
    if "rotation" in node:
        q = node["rotation"]  # [x,y,z,w]
        x,y,z,w = q
        M2 = np.array([
            [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 0],
            [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 0],
            [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y), 0],
            [0, 0, 0, 1]
        ])
        M = M2 @ M
    if "translation" in node:
        t = node["translation"]
        T = np.eye(4)
        T[:3, 3] = t
        M = T @ M
    return M

# Build chain from root to body_mesh
chain = []
idx = body_mesh_idx
while idx is not None:
    chain.append(idx)
    idx = parent_of.get(idx)
chain.reverse()

world = np.eye(4)
for idx in chain:
    local = node_local_matrix(g["nodes"][idx])
    world = world @ local
    name = g["nodes"][idx].get("name", "?")

print(f"  World transform matrix:")
for row in world:
    print(f"    [{row[0]:+.6f}, {row[1]:+.6f}, {row[2]:+.6f}, {row[3]:+.6f}]")

# Apply world transform to corner vertices
print(f"\n=== body_mesh WORLD-SPACE vertex bounds ===")
ones = np.ones((len(pos), 1))
pos4 = np.hstack([pos, ones])  # (N, 4)
world_pos = (world @ pos4.T).T[:, :3]
print(f"  X: [{world_pos[:,0].min():.4f}, {world_pos[:,0].max():.4f}]")
print(f"  Y: [{world_pos[:,1].min():.4f}, {world_pos[:,1].max():.4f}]")
print(f"  Z: [{world_pos[:,2].min():.4f}, {world_pos[:,2].max():.4f}]")
