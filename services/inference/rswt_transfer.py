"""
RSWT Weight Transfer Phase 2

Robust Skin Weights Transfer via Weight Inpainting
(Abdrashitov et al., SIGGRAPH Asia 2023)

Pipeline:
  1. Load avatar (body verts + weights + skeleton)
  2. Load clothing GLB
  3. PyMeshLab cleanup: non-manifold repair, degenerate removal
  4. Decimate to ~25K proxy
  5. RSWT Stage 1: closest-point-on-surface + normal filter → confident/unmatched
  6. RSWT Stage 2: biharmonic inpainting (cotangent Laplacian + spsolve)
  7. Proxy → original 272K via barycentric interpolation
  8. Top-4 clamp + renormalize (last step only)
  9. Export GLB

Usage: wsl bash -c 'source ~/ar-vton-venv/bin/activate && python rswt_transfer.py'
"""
from __future__ import annotations
import json, time, sys
import numpy as np
from pathlib import Path
from scipy.sparse.linalg import spsolve
from scipy.sparse import csc_matrix

from weight_transfer import (
    parse_glb, read_acc, export_glb, calc_normals,
    J_L_UPARM, J_R_UPARM, J_C_HEAD,
    LEFT_ARM_JOINTS, RIGHT_ARM_JOINTS,
    detect_sleeve_dir, body_arm_direction, rotation_between,
)


# ── Stage 1: Mesh Cleanup ────────────────────────────────────

def cleanup_mesh(verts, faces):
    """PyMeshLab: repair non-manifold, remove degenerate, fix normals."""
    import pymeshlab
    ms = pymeshlab.MeshSet()
    m = pymeshlab.Mesh(verts, faces)
    ms.add_mesh(m)

    ms.meshing_repair_non_manifold_edges()
    ms.meshing_repair_non_manifold_vertices()
    ms.meshing_remove_duplicate_faces()
    ms.meshing_remove_duplicate_vertices()
    # Remove tiny disconnected components (< 100 faces)
    ms.meshing_remove_connected_component_by_face_number(mincomponentsize=100)
    # Re-orient normals coherently
    ms.meshing_re_orient_faces_by_geometry()

    cm = ms.current_mesh()
    v_clean = cm.vertex_matrix().astype(np.float32)
    f_clean = cm.face_matrix().astype(np.int32)
    print(f"    Cleanup: {len(verts)}v/{len(faces)}f → {len(v_clean)}v/{len(f_clean)}f")
    return v_clean, f_clean


def decimate_mesh(verts, faces, target_faces=50000):
    """Quadric edge collapse decimation to proxy via fast_simplification."""
    import fast_simplification
    target_reduction = 1.0 - (target_faces / len(faces))
    target_reduction = max(0.01, min(0.99, target_reduction))
    v_dec, f_dec = fast_simplification.simplify(
        verts.astype(np.float64), faces.astype(np.int32),
        target_reduction=target_reduction,
    )
    v_dec = v_dec.astype(np.float32)
    f_dec = f_dec.astype(np.int32)
    print(f"    Decimate: {len(verts)}v/{len(faces)}f → {len(v_dec)}v/{len(f_dec)}f")
    return v_dec, f_dec


# ── Stage 2: RSWT Confident Transfer ─────────────────────────

def rswt_confident_transfer(body_verts, body_faces, body_weights,
                            cloth_verts, cloth_normals,
                            dist_thresh=0.05, normal_thresh_deg=60.0):
    """
    Stage 1: For each cloth vertex, find closest point on body surface.
    Only copy weights where distance < dist_thresh AND normal angle < normal_thresh.
    Returns: (W_initial, confident_mask)
    """
    import trimesh

    body_mesh = trimesh.Trimesh(vertices=body_verts, faces=body_faces, process=False)
    normal_thresh = np.cos(np.radians(normal_thresh_deg))
    n_cloth = len(cloth_verts)
    n_bones = body_weights.shape[1]

    # Closest point on body surface for each clothing vertex
    closest_pts, distances, face_ids = trimesh.proximity.closest_point(
        body_mesh, cloth_verts
    )

    # Body face normals for normal comparison
    body_face_normals = body_mesh.face_normals[face_ids]

    # Barycentric weights on body triangles
    W_initial = np.zeros((n_cloth, n_bones), dtype=np.float32)
    confident = np.zeros(n_cloth, dtype=bool)

    # Get body face vertex indices for barycentric interpolation
    body_face_verts = body_faces[face_ids]  # (n_cloth, 3)

    for i in range(n_cloth):
        # Distance check
        if distances[i] > dist_thresh:
            continue

        # Normal alignment check
        dot = np.dot(cloth_normals[i], body_face_normals[i])
        if dot < normal_thresh:
            continue

        # Barycentric interpolation of weights from triangle vertices
        tri_verts = body_verts[body_face_verts[i]]  # (3, 3)
        bary = _barycentric(closest_pts[i], tri_verts)

        # Interpolate body weights
        for k in range(3):
            W_initial[i] += bary[k] * body_weights[body_face_verts[i, k]]

        # Normalize
        s = W_initial[i].sum()
        if s > 1e-8:
            W_initial[i] /= s
            confident[i] = True

    print(f"    Confident: {confident.sum()}/{n_cloth} ({100*confident.sum()/n_cloth:.1f}%)")
    return W_initial, confident


def _barycentric(p, tri):
    """Compute barycentric coordinates of point p in triangle tri (3x3)."""
    v0 = tri[1] - tri[0]
    v1 = tri[2] - tri[0]
    v2 = p - tri[0]
    d00 = np.dot(v0, v0)
    d01 = np.dot(v0, v1)
    d11 = np.dot(v1, v1)
    d20 = np.dot(v2, v0)
    d21 = np.dot(v2, v1)
    denom = d00 * d11 - d01 * d01
    if abs(denom) < 1e-12:
        return np.array([1.0, 0.0, 0.0])
    v = (d11 * d20 - d01 * d21) / denom
    w = (d00 * d21 - d01 * d20) / denom
    u = 1.0 - v - w
    # Clamp to valid range
    u, v, w = max(0, u), max(0, v), max(0, w)
    s = u + v + w
    return np.array([u/s, v/s, w/s])


# ── Stage 3: Biharmonic Inpainting ───────────────────────────

def biharmonic_inpaint(verts, faces, W_initial, confident, t=0.03):
    """
    Stage 2: Solve (M + t*L) * w = M * w_initial for each bone,
    with confident vertices pinned as Dirichlet boundary conditions.

    Uses robust_laplacian for non-manifold mesh support.
    Falls back to igl.cotmatrix if robust_laplacian fails.
    """
    n_verts = len(verts)
    n_bones = W_initial.shape[1]
    unmatched_count = (~confident).sum()

    if unmatched_count == 0:
        print("    All vertices confident, skipping inpainting")
        return W_initial.copy()

    print(f"    Inpainting {unmatched_count} vertices (t={t})...")

    # Build Laplacian
    try:
        import robust_laplacian
        L, M = robust_laplacian.mesh_laplacian(verts.astype(np.float64),
                                                faces.astype(np.int64))
        L = csc_matrix(L)
        M = csc_matrix(M)
        print("    Using robust_laplacian (intrinsic Delaunay)")
    except Exception as e:
        print(f"    robust_laplacian failed ({e}), falling back to igl")
        import igl
        L = csc_matrix(igl.cotmatrix(verts.astype(np.float64),
                                      faces.astype(np.int32)))
        M = csc_matrix(igl.massmatrix(verts.astype(np.float64),
                                       faces.astype(np.int32),
                                       igl.MASSMATRIX_TYPE_VORONOI))

    # System matrix: A = M + t * L
    # Note: robust_laplacian returns L with positive diagonal (negative off-diag)
    # so diffusion is M + t*L
    A = M + t * L

    # Pre-build penalty matrix (vectorized, not per-vertex loop)
    from scipy.sparse import diags, eye as speye
    W_result = W_initial.copy().astype(np.float64)
    penalty = 1e8
    conf_idx = np.where(confident)[0]

    # Build penalty diagonal: penalty for confident, 0 for unmatched
    pen_diag = np.zeros(n_verts)
    pen_diag[conf_idx] = penalty
    P = diags(pen_diag)

    # Zero out rows for confident verts in A, add penalty on diagonal
    # A_mod = A with confident rows zeroed + penalty diagonal
    # More efficient: build mask matrix
    mask = np.ones(n_verts)
    mask[conf_idx] = 0.0
    D_mask = diags(mask)
    A_masked = D_mask @ A  # zero confident rows
    A_mod = csc_matrix(A_masked + P)

    # Find which bones have any weight
    active_bones = np.where(W_initial[confident].max(axis=0) > 1e-6)[0]
    print(f"    Active bones: {len(active_bones)}/{n_bones}")

    t0 = time.time()
    for bi, bone in enumerate(active_bones):
        # RHS: M * w_initial for free verts, penalty * w_initial for pinned
        rhs = D_mask @ (M @ W_initial[:, bone].astype(np.float64))
        rhs[conf_idx] = penalty * W_initial[conf_idx, bone].astype(np.float64)

        w_solved = spsolve(A_mod, rhs)
        w_solved = np.maximum(w_solved, 0.0)
        W_result[:, bone] = w_solved

        if (bi + 1) % 20 == 0:
            print(f"      Bone {bi+1}/{len(active_bones)} ({time.time()-t0:.1f}s)")

    elapsed = time.time() - t0
    print(f"    Inpainting done: {elapsed:.1f}s for {len(active_bones)} bones")

    # Normalize
    row_sums = W_result.sum(axis=1, keepdims=True)
    W_result /= np.maximum(row_sums, 1e-8)

    # Fallback: BFS propagate for any remaining zero-weight vertices
    zero_mask = W_result.sum(axis=1) < 1e-6
    n_zero = zero_mask.sum()
    if n_zero > 0:
        print(f"    Fallback BFS for {n_zero} zero-weight proxy verts...")
        import trimesh
        mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
        adj = mesh.vertex_neighbors
        from collections import deque
        has_weight = ~zero_mask
        queue = deque(np.where(has_weight)[0].tolist())
        visited = has_weight.copy()
        while queue:
            vi = queue.popleft()
            for ni in adj[vi]:
                if not visited[ni]:
                    W_result[ni] = W_result[vi]
                    visited[ni] = True
                    queue.append(ni)
        filled = visited.sum() - has_weight.sum()
        print(f"    BFS filled: {filled}")

    return W_result.astype(np.float32)


# ── Stage 4: Proxy → Original Barycentric Transfer ───────────

def proxy_to_original(proxy_verts, proxy_faces, proxy_weights,
                      original_verts, original_faces):
    """Transfer weights from proxy mesh to original high-res mesh
    via closest-point-on-surface + barycentric interpolation."""
    import trimesh
    from scipy.spatial import KDTree

    proxy_mesh = trimesh.Trimesh(vertices=proxy_verts, faces=proxy_faces,
                                  process=False)
    closest_pts, distances, face_ids = trimesh.proximity.closest_point(
        proxy_mesh, original_verts
    )

    n_orig = len(original_verts)
    n_bones = proxy_weights.shape[1]
    W_orig = np.zeros((n_orig, n_bones), dtype=np.float32)

    proxy_face_verts = proxy_faces[face_ids]
    for i in range(n_orig):
        tri = proxy_verts[proxy_face_verts[i]]
        bary = _barycentric(closest_pts[i], tri)
        for k in range(3):
            W_orig[i] += bary[k] * proxy_weights[proxy_face_verts[i, k]]

    # Normalize
    rs = W_orig.sum(axis=1, keepdims=True)
    W_orig /= np.maximum(rs, 1e-8)

    # Fallback: KDTree nearest proxy vert for zero-weight originals
    zero_mask = W_orig.sum(axis=1) < 1e-6
    n_zero = zero_mask.sum()
    if n_zero > 0:
        print(f"    Fallback: {n_zero} zero-weight originals → KDTree nearest proxy")
        tree = KDTree(proxy_verts)
        zero_idx = np.where(zero_mask)[0]
        _, nn_idx = tree.query(original_verts[zero_idx], k=1)
        W_orig[zero_idx] = proxy_weights[nn_idx]
        rs2 = W_orig[zero_idx].sum(axis=1, keepdims=True)
        W_orig[zero_idx] /= np.maximum(rs2, 1e-8)

    return W_orig


# ── Stage 5: Top-4 Clamp ─────────────────────────────────────

def clamp_top4(weights, noise_floor=0.05):
    """Keep only top-4 joints per vertex. Zero below noise_floor first.
    Assigns root bone to any remaining zero-weight vertices."""
    N, J = weights.shape
    W = weights.copy()

    # Zero below noise floor
    W[W < noise_floor] = 0.0

    # Keep top-4
    for i in range(N):
        t4 = np.argsort(W[i])[-4:]
        mask = np.ones(J, dtype=bool)
        mask[t4] = False
        W[i, mask] = 0.0

    # Fix zero-weight vertices → assign root bone (index 0)
    zero_mask = W.sum(axis=1) < 1e-6
    n_zero = zero_mask.sum()
    if n_zero > 0:
        print(f"    Fixing {n_zero} zero-weight verts → root bone")
        W[zero_mask, 0] = 1.0

    # Renormalize
    rs = W.sum(axis=1, keepdims=True)
    W /= np.maximum(rs, 1e-8)
    return W


# ── Stage 6: Body Collision Resolution (Backstop) ────────────

def solve_clearance(cloth_v, cloth_f, body_v, body_f, cloth_w, bone_pos,
                    n_iter=3, max_push=0.008,
                    offset=0.012, margin=0.008,
                    smooth_iters=3, smooth_alpha=0.4):
    """SDF containment + two-pass push-smooth (game industry backstop).

    Pass 1: Detect inside/too-close vertices via trimesh.contains()
            Push to body surface + offset along interpolated body normal
            Smoothstep blend for transition zone
    Pass 2: Explicit Laplacian smooth with safe vertices as fixed anchors
    Pass 3: Safety re-push for vertices that slipped back
    """
    import trimesh
    from scipy.sparse import csc_matrix

    v = cloth_v.astype(np.float64).copy()
    body_mesh = trimesh.Trimesh(vertices=body_v, faces=body_f, process=False)
    body_vnormals = np.array(body_mesh.vertex_normals, dtype=np.float64)
    N = len(v)

    # ── 1. Closest point + signed distance (dot product, no ray cast) ──
    closest, dists, face_ids = trimesh.proximity.closest_point(body_mesh, v)
    direction = v - closest
    face_n = body_mesh.face_normals[face_ids].astype(np.float64)
    dot_sign = np.einsum('ij,ij->i', direction, face_n)
    signed = dists.copy()
    signed[dot_sign >= 0] *= -1  # outside = negative (dot >= 0 = same side as normal = outside)

    # ── 2. Classify: violated / at-risk / safe ──
    violated = signed > -offset          # inside or too close
    at_risk = (~violated) & (signed > -(offset + margin))
    safe = ~violated & ~at_risk
    needs_push = violated | at_risk

    n_violated = violated.sum()
    n_risk = at_risk.sum()
    print(f"    Classify: violated={n_violated}, at_risk={n_risk}, safe={safe.sum()}")

    if not needs_push.any():
        print(f"    No penetration, skipping")
        return v.astype(np.float32)

    # ── 3. Compute outward normals (barycentric interpolation of body vertex normals) ──
    push_idx = np.where(needs_push)[0]
    outward_n = np.zeros((N, 3), dtype=np.float64)

    tri_vidx = body_f[face_ids[push_idx]]  # (n_push, 3)
    tri_v0 = body_v[tri_vidx[:, 0]]
    tri_v1 = body_v[tri_vidx[:, 1]]
    tri_v2 = body_v[tri_vidx[:, 2]]

    # Vectorized barycentric coords
    e0 = tri_v1 - tri_v0
    e1 = tri_v2 - tri_v0
    e2 = closest[push_idx] - tri_v0
    d00 = np.einsum('ij,ij->i', e0, e0)
    d01 = np.einsum('ij,ij->i', e0, e1)
    d11 = np.einsum('ij,ij->i', e1, e1)
    d20 = np.einsum('ij,ij->i', e2, e0)
    d21 = np.einsum('ij,ij->i', e2, e1)
    denom = d00 * d11 - d01 * d01
    denom = np.where(np.abs(denom) < 1e-12, 1.0, denom)
    bv = (d11 * d20 - d01 * d21) / denom
    bw = (d00 * d21 - d01 * d20) / denom
    bu = 1.0 - bv - bw
    bu = np.maximum(bu, 0); bv = np.maximum(bv, 0); bw = np.maximum(bw, 0)
    bs = bu + bv + bw
    bs = np.where(bs < 1e-12, 1.0, bs)
    bu /= bs; bv /= bs; bw /= bs

    # Interpolate body vertex normals
    n0 = body_vnormals[tri_vidx[:, 0]]
    n1 = body_vnormals[tri_vidx[:, 1]]
    n2 = body_vnormals[tri_vidx[:, 2]]
    interp_n = bu[:, None] * n0 + bv[:, None] * n1 + bw[:, None] * n2
    norms = np.linalg.norm(interp_n, axis=1, keepdims=True)
    interp_n /= np.maximum(norms, 1e-8)
    outward_n[push_idx] = interp_n

    # ── 4. PASS 1: Push ──
    pushed = v.copy()

    # Violated: hard push to surface + offset
    viol_idx = np.where(violated)[0]
    if len(viol_idx) > 0:
        pushed[viol_idx] = closest[viol_idx] + offset * outward_n[viol_idx]

    # At-risk: smoothstep blend
    risk_idx = np.where(at_risk)[0]
    if len(risk_idx) > 0:
        targets = closest[risk_idx] + (offset + margin) * outward_n[risk_idx]
        clearance = -signed[risk_idx]
        t = (clearance - offset) / margin
        t = np.clip(t, 0, 1)
        t = t * t * (3 - 2 * t)  # smoothstep
        pushed[risk_idx] = (1 - t[:, None]) * targets + t[:, None] * v[risk_idx]

    max_disp = np.linalg.norm(pushed - v, axis=1).max()
    print(f"    Pass 1: pushed {len(viol_idx)} violated + {len(risk_idx)} blended, max_disp={max_disp*1000:.1f}mm")

    # ── 5. PASS 2: Explicit Laplacian smooth with fixed anchors ──
    # Build adjacency
    edges = np.vstack([
        cloth_f[:, [0, 1]], cloth_f[:, [1, 2]], cloth_f[:, [0, 2]],
        cloth_f[:, [1, 0]], cloth_f[:, [2, 1]], cloth_f[:, [2, 0]],
    ])
    edges = np.unique(edges, axis=0)
    adj = csc_matrix((np.ones(len(edges)), (edges[:, 0], edges[:, 1])), shape=(N, N))
    deg = np.array(adj.sum(axis=1)).flatten()
    deg = np.where(deg < 1, 1, deg)

    safe_idx = np.where(safe)[0]
    free_idx = np.where(~safe)[0]
    original_safe = v[safe_idx].copy()

    result = pushed.copy()
    for it in range(smooth_iters):
        neighbor_avg = adj @ result / deg[:, None]
        result[free_idx] = (1 - smooth_alpha) * result[free_idx] + smooth_alpha * neighbor_avg[free_idx]
        result[safe_idx] = original_safe  # pin safe vertices

    print(f"    Pass 2: {smooth_iters} smooth iters (alpha={smooth_alpha})")

    # ── 6. Safety re-push ──
    cp2, d2, fid2 = trimesh.proximity.closest_point(body_mesh, result)
    dir2 = result - cp2
    fn2 = body_mesh.face_normals[fid2].astype(np.float64)
    dot2 = np.einsum('ij,ij->i', dir2, fn2)
    still_in = dot2 < 0  # inside body
    n_still = still_in.sum()
    if n_still > 0:
        si_idx = np.where(still_in)[0]
        bn2 = fn2[si_idx]
        bn2 /= np.maximum(np.linalg.norm(bn2, axis=1, keepdims=True), 1e-8)
        result[si_idx] = cp2[si_idx] + offset * bn2
        print(f"    Pass 3: re-pushed {n_still} still-inside verts")

    # Final stats
    cp3, d3, fid3 = trimesh.proximity.closest_point(body_mesh, result)
    dir3 = result - cp3
    dot3 = np.einsum('ij,ij->i', dir3, body_mesh.face_normals[fid3].astype(np.float64))
    poke = (dot3 < 0).sum()
    print(f"    Final: poke-through={poke}/{N} ({100*poke/N:.1f}%)")

    return result.astype(np.float32)


# ── Alignment ────────────────────────────────────────────────

def align_clothing_to_body(cloth_v, body_v, bone_pos):
    """Universal garment-to-body alignment.

    1. Uniform scale by X (arm span)
    2. Center X/Z on body
    3. Optimal Y via 1D search: maximize overlap with body surface
    Works for hoodies, t-shirts, jackets, etc.
    """
    import trimesh

    a = cloth_v.copy()
    body_ext = body_v.max(0) - body_v.min(0)
    body_center = (body_v.min(0) + body_v.max(0)) / 2
    shoulder_y = (bone_pos[J_L_UPARM, 1] + bone_pos[J_R_UPARM, 1]) / 2
    cloth_ext = a.max(0) - a.min(0)

    print(f"    Body extents: X={body_ext[0]:.3f} Y={body_ext[1]:.3f} Z={body_ext[2]:.3f}")
    print(f"    Cloth extents: X={cloth_ext[0]:.3f} Y={cloth_ext[1]:.3f} Z={cloth_ext[2]:.3f}")

    # 1. Center clothing at origin
    a -= (a.min(0) + a.max(0)) / 2

    # 2. Uniform scale: match X (arm span)
    scale = body_ext[0] / cloth_ext[0]
    a *= scale
    print(f"    Scale={scale:.3f} (X-based uniform)")

    # 3. Center X/Z on body
    a[:, 0] += body_center[0]
    a[:, 2] += body_center[2]

    # 4. Find optimal Y offset via 1D search
    #    Use UPPER BODY only (above hip) for overlap scoring.
    #    This prevents legs from pulling the clothing down.
    from scipy.spatial import KDTree

    # Upper body = above midpoint between root and shoulder
    hip_y = (bone_pos[0, 1] + shoulder_y) / 2  # rough hip estimate
    upper_body = body_v[body_v[:, 1] > hip_y]
    body_tree = KDTree(upper_body)
    print(f"    Upper body: {len(upper_body)} verts (above Y={hip_y:.3f})")

    # Sample clothing for speed
    sample_idx = np.arange(0, len(a), 10)
    a_sample = a[sample_idx].copy()

    # Search Y offset: clothing center → upper body center
    cloth_center_y = (a[:, 1].min() + a[:, 1].max()) / 2
    upper_center_y = (upper_body[:, 1].min() + upper_body[:, 1].max()) / 2
    y_candidates = np.linspace(upper_center_y - 0.15, upper_center_y + 0.15, 61)

    best_y = upper_center_y
    best_score = -1
    overlap_thresh = 0.10

    for y_off in y_candidates:
        shift = y_off - cloth_center_y
        pts = a_sample.copy()
        pts[:, 1] += shift
        dists, _ = body_tree.query(pts)
        score = (dists < overlap_thresh).sum()
        if score > best_score:
            best_score = score
            best_y = y_off

    y_shift = best_y - cloth_center_y
    a[:, 1] += y_shift

    overlap_pct = 100 * best_score / len(sample_idx)
    print(f"    Y offset={y_shift:+.3f} (upper-body overlap={overlap_pct:.0f}%)")
    print(f"    Aligned: X=[{a[:,0].min():.3f},{a[:,0].max():.3f}] "
          f"Y=[{a[:,1].min():.3f},{a[:,1].max():.3f}] "
          f"Z=[{a[:,2].min():.3f},{a[:,2].max():.3f}]")
    return a.astype(np.float32)


# ── Main ─────────────────────────────────────────────────────

def main():
    import platform
    if 'microsoft' in platform.uname().release.lower() or platform.system() == 'Linux':
        BASE = Path("/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference")
    else:
        BASE = Path(r"C:\Users\SSAFY\Desktop\gitlab\3DTest\S14P21M104\services\inference")

    AVATAR = str(BASE / "test_output/render/rigged_avatar.glb")
    CLOTH = str(BASE / "test_output/render/trellis2_output_7_review/attempts/trellis2_output (7).glb")
    OUT = BASE / "test_output/render"

    # Configurable parameters
    PROXY_FACES = 50000       # proxy decimate target
    DIST_THRESH = 0.12        # 12cm confident match distance (hoodie = loose)
    NORMAL_THRESH = 75.0      # degrees (wider for loose clothing)
    DIFFUSION_T = 0.03        # biharmonic diffusion time
    NOISE_FLOOR = 0.05        # weight noise floor before top-4

    print("=" * 60)
    print("  RSWT Weight Transfer Phase 2")
    print("  Confidence Filter + Biharmonic Inpainting")
    print("=" * 60)

    # ── 1. Load avatar ──
    print("\n[1] Loading avatar...")
    ag, ab = parse_glb(AVATAR)
    skin = ag["skins"][0]
    num_aj = len(skin["joints"])

    body_node = None
    for node in ag["nodes"]:
        if node.get("name") == "body_mesh":
            body_node = node
            break
    assert body_node and "mesh" in body_node

    prim = ag["meshes"][body_node["mesh"]]["primitives"][0]
    bv = read_acc(ag, ab, prim["attributes"]["POSITION"]).astype(np.float32)
    bn = read_acc(ag, ab, prim["attributes"]["NORMAL"]).astype(np.float32)
    bf = read_acc(ag, ab, prim["indices"])
    if bf.ndim == 1: bf = bf.reshape(-1, 3)
    bf = bf.astype(np.int32)

    # Body weights (full matrix)
    bj = read_acc(ag, ab, prim["attributes"]["JOINTS_0"]).astype(np.int32)
    bw_raw = read_acc(ag, ab, prim["attributes"]["WEIGHTS_0"]).astype(np.float32)
    body_W = np.zeros((len(bv), num_aj), np.float32)
    for i in range(len(bv)):
        for j in range(4):
            if bw_raw[i, j] > 1e-6:
                body_W[i, bj[i, j]] += bw_raw[i, j]
    body_W /= np.maximum(body_W.sum(1, keepdims=True), 1e-8)

    # Bone positions from IBM
    ibm_raw = read_acc(ag, ab, skin["inverseBindMatrices"]).astype(np.float32)
    ibm_4x4 = ibm_raw.reshape(num_aj, 4, 4).transpose(0, 2, 1)
    bone_pos = np.linalg.inv(ibm_4x4)[:, :3, 3].astype(np.float32)

    print(f"  Body: {len(bv)} verts, {len(bf)} faces, {num_aj} joints")

    # ── 2. Load clothing ──
    print("\n[2] Loading clothing...")
    cg, cb = parse_glb(CLOTH)
    cp = cg["meshes"][0]["primitives"][0]
    cv_orig = read_acc(cg, cb, cp["attributes"]["POSITION"]).astype(np.float32)
    cn_orig = read_acc(cg, cb, cp["attributes"]["NORMAL"]).astype(np.float32)
    cu = read_acc(cg, cb, cp["attributes"]["TEXCOORD_0"]).astype(np.float32) \
        if "TEXCOORD_0" in cp["attributes"] else None
    cf_orig = read_acc(cg, cb, cp["indices"])
    if cf_orig.ndim == 1: cf_orig = cf_orig.reshape(-1, 3)
    cf_orig = cf_orig.astype(np.int32)

    # Texture
    tex = None
    mt = cg.get("materials", [{}])[0].get("pbrMetallicRoughness", {})
    if "baseColorTexture" in mt:
        ti = mt["baseColorTexture"]["index"]
        img = cg["images"][cg["textures"][ti]["source"]]
        if "bufferView" in img:
            tbv = cg["bufferViews"][img["bufferView"]]
            tex = cb[tbv.get("byteOffset", 0):tbv.get("byteOffset", 0) + tbv["byteLength"]]

    print(f"  Clothing: {len(cv_orig)} verts, {len(cf_orig)} faces")

    # ── 3. Align ──
    print("\n[3] Aligning clothing to body...")
    cv_aligned = align_clothing_to_body(cv_orig, bv, bone_pos)
    cn_aligned = calc_normals(cv_aligned, cf_orig)

    # ── 4. Mesh cleanup ──
    print("\n[4] Mesh cleanup (PyMeshLab)...")
    cv_clean, cf_clean = cleanup_mesh(cv_aligned, cf_orig)

    # ── 5. Decimate to proxy ──
    print("\n[5] Decimating to proxy...")
    cv_proxy, cf_proxy = decimate_mesh(cv_clean, cf_clean, target_faces=PROXY_FACES)
    cn_proxy = calc_normals(cv_proxy, cf_proxy)

    # ── 5.5. Arm pose matching: rotate body arms to match sleeve angle ──
    print("\n[5.5] Arm pose matching...")
    bv_posed = bv.copy()
    for name, arm_joints, j_shoulder, sign in [
        ("Left",  LEFT_ARM_JOINTS,  J_L_UPARM, +1),
        ("Right", RIGHT_ARM_JOINTS, J_R_UPARM, -1),
    ]:
        pivot = bone_pos[j_shoulder]
        sleeve_dir = detect_sleeve_dir(cv_aligned, pivot, sign)
        body_dir = body_arm_direction(bone_pos, arm_joints, j_shoulder)
        R = rotation_between(body_dir, sleeve_dir)
        angle = np.degrees(np.arccos(np.clip(np.dot(body_dir, sleeve_dir), -1, 1)))
        print(f"  {name}: body=({body_dir[0]:+.3f},{body_dir[1]:+.3f},{body_dir[2]:+.3f})")
        print(f"  {name}: sleeve=({sleeve_dir[0]:+.3f},{sleeve_dir[1]:+.3f},{sleeve_dir[2]:+.3f})")
        print(f"  {name}: delta={angle:.1f}deg")

        # Rotate body arm verts around shoulder, blended by arm weight
        arm_mask = np.zeros(body_W.shape[1], dtype=bool)
        arm_mask[arm_joints] = True
        arm_w = body_W[:, arm_mask].sum(axis=1)
        for i in range(len(bv)):
            w = arm_w[i]
            if w < 0.05:
                continue
            blend = min(w, 1.0)
            off = bv[i] - pivot
            rotated = R @ off
            bv_posed[i] = pivot + (1 - blend) * off + blend * rotated

    bn_posed = calc_normals(bv_posed, bf)

    # ── 6. RSWT Stage 1: Confident transfer on proxy (from POSED body) ──
    print("\n[6] RSWT Stage 1: Confident transfer (proxy, posed body)...")
    W_proxy, conf_proxy = rswt_confident_transfer(
        bv_posed, bf, body_W,
        cv_proxy, cn_proxy,
        dist_thresh=DIST_THRESH,
        normal_thresh_deg=NORMAL_THRESH,
    )

    # ── 7. RSWT Stage 2: Biharmonic inpainting on proxy ──
    print("\n[7] RSWT Stage 2: Biharmonic inpainting (proxy)...")
    W_proxy_smooth = biharmonic_inpaint(
        cv_proxy, cf_proxy, W_proxy, conf_proxy, t=DIFFUSION_T
    )

    # ── 8. Transfer proxy → CLEANED mesh (not original 272K) ──
    # Use cleaned mesh (117K) to avoid debris spike artifacts
    print("\n[8] Proxy → cleaned mesh (barycentric)...")
    W_clean = proxy_to_original(cv_proxy, cf_proxy, W_proxy_smooth, cv_clean, cf_clean)

    # BFS fill zero-weight verts using cleaned mesh adjacency
    zero_mask = W_clean.sum(axis=1) < 1e-6
    n_zero = zero_mask.sum()
    if n_zero > 0:
        print(f"    BFS filling {n_zero} zero-weight verts...")
        from collections import deque
        adj = [set() for _ in range(len(cv_clean))]
        for f in cf_clean:
            adj[f[0]].add(f[1]); adj[f[0]].add(f[2])
            adj[f[1]].add(f[0]); adj[f[1]].add(f[2])
            adj[f[2]].add(f[0]); adj[f[2]].add(f[1])

        has_weight = ~zero_mask
        queue = deque(np.where(has_weight)[0].tolist())
        visited = has_weight.copy()
        filled = 0
        while queue:
            vi = queue.popleft()
            for ni in adj[vi]:
                if not visited[ni]:
                    W_clean[ni] = W_clean[vi]
                    visited[ni] = True
                    filled += 1
                    queue.append(ni)
        still_zero = (~visited).sum()
        print(f"    BFS filled: {filled}, remaining: {still_zero}")
        if still_zero > 0:
            from scipy.spatial import KDTree
            still_idx = np.where(~visited)[0]
            weighted_idx = np.where(visited)[0]
            tree = KDTree(cv_clean[weighted_idx])
            _, nn = tree.query(cv_clean[still_idx])
            W_clean[still_idx] = W_clean[weighted_idx[nn]]
            print(f"    KDTree fallback: {still_zero}")

    print(f"    Transferred to {len(cv_clean)} verts (debris removed)")

    # ── 9. Top-4 clamp (final step only) ──
    print("\n[9] Top-4 clamp + renormalize...")
    W_final = clamp_top4(W_clean, noise_floor=NOISE_FLOOR)
    active = (W_final > 0.01).sum(1)
    print(f"    Avg bones/vertex: {active.mean():.1f}")

    # ── 9.5. Apply bind pose: rotate clothing sleeves → body arm angle ──
    # Clothing was generated at sleeve angle, avatar is at different arm angle.
    # Rotate clothing sleeve verts so they match avatar's rest pose arms.
    print("\n[9.5] Applying bind pose (sleeve → body arm angle)...")
    cv_export = cv_clean.copy()
    for name, arm_joints, j_shoulder, sign in [
        ("Left",  LEFT_ARM_JOINTS,  J_L_UPARM, +1),
        ("Right", RIGHT_ARM_JOINTS, J_R_UPARM, -1),
    ]:
        pivot = bone_pos[j_shoulder]
        sleeve_dir = detect_sleeve_dir(cv_clean, pivot, sign)
        body_dir = body_arm_direction(bone_pos, arm_joints, j_shoulder)

        # INVERSE: sleeve_dir → body_dir (clothing pose → avatar pose)
        R_inv = rotation_between(sleeve_dir, body_dir)
        angle = np.degrees(np.arccos(np.clip(np.dot(sleeve_dir, body_dir), -1, 1)))
        print(f"  {name}: sleeve → body ({angle:.1f}deg)")

        # Rotate clothing verts blended by arm weight
        arm_mask = np.zeros(W_final.shape[1], dtype=bool)
        arm_mask[arm_joints] = True
        arm_w = W_final[:, arm_mask].sum(axis=1)
        for i in range(len(cv_export)):
            w = arm_w[i]
            if w < 0.05:
                continue
            blend = min(w, 1.0)
            off = cv_export[i] - pivot
            rotated = R_inv @ off
            cv_export[i] = pivot + (1 - blend) * off + blend * rotated

    # ── 9.7. Clearance solve (disabled — needs tuning) ──
    # cv_export = solve_clearance(cv_export, cf_clean, bv, bf, W_final, bone_pos,
    #                             offset=0.012, margin=0.008,
    #                             smooth_iters=3, smooth_alpha=0.4)

    # ── 10. Export using CLEANED + bind-posed + clearance-solved geometry ──
    print("\n[10] Exporting GLB...")
    cn_final = calc_normals(cv_export, cf_clean)
    glb = export_glb(cv_export, cf_clean, cn_final, None, W_final,
                     ibm_raw, num_aj, tex)
    op = OUT / "rigged_clothing_rswt.glb"
    op.write_bytes(glb)
    print(f"  → {op.name} ({len(glb) / 1024:.0f} KB)")

    # Also save weights as NPZ for debugging
    npz_path = OUT / "rswt_weights.npz"
    np.savez_compressed(str(npz_path),
                        weights=W_final,
                        proxy_weights=W_proxy_smooth,
                        confident_mask=conf_proxy,
                        proxy_verts=cv_proxy,
                        proxy_faces=cf_proxy)
    print(f"  → {npz_path.name} (debug)")

    print(f"\n  Done!")


if __name__ == "__main__":
    main()
