# Skinning weight transfer for AR garment rigging

**Segmentation-constrained proximity transfer with Laplacian inpainting is your fastest path to production-quality automatic garment rigging.** An 18-bone skeleton can be served from either a CC-BY SMPL-Body mesh or a custom Blender template, with weights transferred via the MIT-licensed RSWT algorithm in under 5 seconds per garment. The combination of vertex-label bone masking, Epic Games' Dirichlet+Laplacian energy minimization, and pygltflib for GLB output produces clean Three.js SkinnedMesh rendering without per-garment manual work. This report covers every component of the pipeline—from body template selection through morph target correction—with concrete implementation recommendations.

---

## Template choice: CC-BY SMPL-Body wins on speed, custom mesh wins on freedom

The body template decision hinges on licensing. SMPL's **24-joint model** (6,890 vertices, 13,776 faces) maps cleanly to 18 bones by removing 6 joints: `left_foot`, `right_foot`, `left_hand`, `right_hand`, `left_collar`, `right_collar`. Weight merging is trivial—sum each removed joint's per-vertex weights into its parent: `w[left_shoulder] += w[left_collar]`, `w[left_wrist] += w[left_hand]`, and so on. The resulting 18-bone hierarchy retains full upper-body articulation.

**Licensing creates three distinct paths.** The SMPL Model License from Max Planck is strictly non-commercial—it prohibits "incorporation in a commercial product" without exception. However, SMPL-Body (a pre-generated mesh with skeleton and pose blend shapes, minus the shape parameter model) carries a **CC-BY 4.0 license**, which permits commercial use freely. The catch: CC-BY covers only specific pre-exported body meshes, not the parametric β shape model. Full commercial access to shape parameters requires licensing through Meshcapade (exclusive sublicensor), with pricing negotiated directly.

| Path | Cost | Shape Variation | Effort |
|------|------|----------------|--------|
| CC-BY SMPL-Body + manual re-rig to 18 bones | Free | Single body size per export | 4–8 hours |
| Meshcapade commercial license | Negotiated | Full β parameters (S/M/L/XL) | 1–2 hours setup |
| Custom Blender body mesh | Free | Manual size variants | 2–5 days |

**Recommendation for prototype: CC-BY SMPL-Body.** Export a neutral-gender medium body from the freely available SMPL-Body assets, re-rig to 18 bones in Blender, and ship a single template. This sidesteps all licensing friction while providing research-quality skinning weights learned from thousands of body scans—far superior to hand-painted weights. For production, negotiate Meshcapade licensing to unlock β-driven S/M/L/XL bodies with `smplx.create(model_type='smpl', num_betas=10)`, varying β₁ (height/thickness) and β₂ (waist) across standard deviations.

**Multiple body sizes are unnecessary for MVP.** Bounding-box normalization—scaling the garment to match the template's torso height and translating centroids—handles size variation adequately for upper-body garments. The garment-to-body offset (1–5mm) is natural and does not degrade nearest-neighbor weight transfer. Only when garment fit accuracy becomes a product differentiator should per-size templates be introduced.

**Pose alignment is non-negotiable.** Both meshes must share the same rest pose. SMPL defaults to strict T-pose (arms at 90°, palms down). If a garment arrives in A-pose (~45° arms), closest-point matching will assign torso weights to sleeve vertices near the armpit, producing catastrophic deformation artifacts. The pragmatic solution: **require T-pose uploads as an asset specification**. Programmatic A→T conversion requires fitting a proxy skeleton and applying inverse shoulder rotation—complex, fragile, and unnecessary if the spec is enforced upstream.

---

## RSWT is the clear algorithm winner for garment weight transfer

Five algorithms were evaluated against the specific constraints of this use case: non-watertight garment meshes, bones located inside a separate body (not the garment itself), upper-body clothing with armpit/shoulder sensitivity, and a ~5-second processing budget on A100.

**Proximity-based KDTree transfer** is the simplest baseline. For each garment vertex, `scipy.spatial.cKDTree` finds the K nearest body vertices in **under 100ms** for 50K vertices, then interpolates weights via inverse-distance weighting. Implementation is roughly 50 lines of Python. Quality is acceptable for skin-tight garments (7/10) but deteriorates sharply for loose hoodies and jackets (4/10). The fundamental failure mode: armpit vertices are equidistant from torso and arm surfaces, producing a hard discontinuity where vertices randomly receive competing bone influences.

**Robust Skin Weights Transfer (RSWT)** by Abdrashitov et al. (Epic Games, SIGGRAPH Asia 2023) solves exactly this problem with a two-stage approach:

1. **Confident matching**: For each garment vertex, find the closest body surface point. Accept only if distance < 5% of bounding box diagonal AND normal deviation < 35°. This creates two sets: matched vertices (direct weight copy) and unmatched vertices (typically armpit, collar, loose fabric areas).

2. **Weight inpainting**: For unmatched vertices, minimize a combined **Dirichlet + Laplacian energy** functional over the garment's surface connectivity: `minimize trace(W^T(−L + L·M⁻¹·L)W)` subject to matched-vertex constraints, partition of unity, and non-negativity. This reduces to a sparse linear system `Q_UU · w_U = −Q_UI · w_I` per bone, solved via Cholesky decomposition.

The key insight: the normal-angle threshold identifies armpit vertices as unmatched (garment normals diverge from body surface normals there), and inpainting smoothly propagates weights from surrounding well-matched regions. The result is **9/10 quality** even on loose garments, with clean armpit transitions.

**RSWT is MIT-licensed and open source.** The reference implementation lives at `github.com/rin-23/RobustSkinWeightsTransferCode` (Python + libigl). Additional implementations exist for Maya, Godot, and Blender. Core implementation requires ~150 lines of Python using `igl.cotmatrix`, `igl.massmatrix`, and `scipy.sparse.linalg.spsolve`. Processing time for 50K vertices: **1–5 seconds** (cotangent Laplacian construction ~50ms, Cholesky solve ~100–500ms per bone, ~10–15 bones needing solve).

**Heat diffusion methods are poorly suited for garments.** Bone Heat Weighting (Baran & Popović 2007) places heat sources at bones inside the mesh—but garment bones are inside the body, not inside the garment. Voxel Heat Diffuse Skinning partially addresses this via voxelization but tends to "fuse" overlapping surfaces, producing artifacts where garment and body geometry interact. The Blender addon is paid ($50), platform-specific, and impractical for server deployment.

**DeePSD (ICCV 2021) solves a different problem.** It predicts LBS weights + pose-space deformations for SMPL-topology garments via neural networks. Training requires the CLOTH3D dataset and SMPL model access. Critically, it assumes garments share SMPL's topology and vertex ordering—it will not generalize to arbitrary user-uploaded GLB meshes. Not viable for this use case.

**Laplacian smoothing is an essential post-processing step**, not a standalone method. After weight transfer (either proximity or RSWT), 3–5 iterations of uniform Laplacian smoothing on inpainted vertices softens remaining boundary artifacts. Each iteration averages vertex weights with their 1-ring neighbors: `w_i_new = (1−λ)·w_i + λ·mean(w_neighbors)`, followed by clamping and renormalization. Cost: **<50ms** for 50K vertices. The RSWT paper explicitly recommends this as a post-process for armpit/crotch regions.

---

## Segmentation constraints eliminate the hardest artifacts automatically

The existing 4-label vertex segmentation (TORSO / LEFT_SLEEVE / RIGHT_SLEEVE / HOOD) provides the single highest-impact quality improvement when used as bone-assignment masks during weight transfer.

**Allowed bone sets per segment:**

- **TORSO** → spine, spine1, spine2, left_shoulder (clavicle), right_shoulder (clavicle), neck
- **LEFT_SLEEVE** → left_shoulder (clavicle), left_upper_arm, left_lower_arm
- **RIGHT_SLEEVE** → right_shoulder (clavicle), right_upper_arm, right_lower_arm
- **HOOD** → neck, spine2 (hood-down default; switch to head + neck for hood-up)

Note the deliberate overlap: clavicle bones appear in both TORSO and their respective SLEEVE segments to allow smooth transitions at the shoulder junction.

**Implementation integrates directly into the RSWT pipeline.** After Stage 1 (confident matching) copies raw weights, apply the segment mask: zero out weights for disallowed bones per vertex, then renormalize. In Stage 2 (inpainting), constrain the optimization so each bone's solve only includes vertices whose segment label permits that bone. This is a simple modification to the index sets in the partitioned linear system.

**Boundary handling requires soft blending.** Hard cutoffs between segments produce visible creases under deformation. The solution: compute geodesic distance (or simpler ring-distance) from each vertex to its nearest segment boundary. Within a transition band of 3–5 edge rings, linearly interpolate the allowed bone set from both adjacent segments. The blending factor `α = clamp(distance / transition_width, 0, 1)` controls the falloff. This adds negligible computational cost and eliminates seam artifacts.

**HOOD vertices bound to spine2/neck behave correctly for draped hoods.** A hood resting against the upper back should not follow head rotation—binding to `spine2` (70–80%) and `neck` (20–30%) keeps it stable. If hood-up support is needed later, store it as a binary morph target that reshapes the geometry from draped to raised position with a corresponding weight map targeting `head` (60–70%) and `neck` (30–40%).

---

## Pipeline implementation: pygltflib anchors the GLB workflow

The complete server-side flow processes a garment in **under 5 seconds** with RSWT, or **under 400ms** with proximity-only transfer:

```
GLB upload → pygltflib parse → vertex extraction (numpy) → 
bounding-box alignment → RSWT weight transfer (libigl + scipy) → 
segmentation masking → Laplacian smoothing → top-4 selection + 
normalization → GLB repackaging (pygltflib) → client delivery
```

**Library stack:**

| Task | Library | Rationale |
|------|---------|-----------|
| GLB read/write with skinning | **pygltflib** | Only Python lib with full JOINTS_0/WEIGHTS_0/skin support |
| Geometry operations | trimesh | Fast mesh loading, bounding box, but no skinning support |
| Nearest-neighbor queries | scipy.spatial.cKDTree | C-optimized, <100ms for 50K vertices |
| Laplacian/mass matrices | libigl Python bindings | `igl.cotmatrix`, `igl.massmatrix` for RSWT |
| Sparse linear solve | scipy.sparse.linalg | Cholesky decomposition for inpainting |
| Mesh alignment (optional) | Open3D | ICP registration if bounding-box alignment is insufficient |

**trimesh cannot handle skinning data**—it explicitly documents that "animations, skeletons, etc." are unsupported. Use it only for geometry extraction (vertices, faces, normals). All skinning I/O must go through pygltflib.

**GLB output structure for Three.js compatibility** requires precise attention to five elements. JOINTS_0 must be VEC4/UNSIGNED_BYTE (sufficient for 18 bones), with indices referencing positions in the `skin.joints` array, not node indices. WEIGHTS_0 must be VEC4/FLOAT with values summing to 1.0 per vertex. The `inverseBindMatrices` accessor stores 18 column-major MAT4/FLOAT matrices, each being the inverse of that joint's world-space transform in T-pose: `IBM[i] = inverse(globalTransform[i])`. The skeleton node hierarchy must be present in the scene graph. The mesh node must reference both `mesh` and `skin` indices simultaneously.

**Top-4 selection uses numpy vectorized operations:**

```python
top4_idx = np.argpartition(-weights, 4, axis=1)[:, :4]
top4_weights = np.take_along_axis(weights, top4_idx, axis=1)
top4_weights = np.maximum(top4_weights, 0)  # clamp negatives
top4_weights /= top4_weights.sum(axis=1, keepdims=True)  # normalize
```

Vertices with fewer than 4 non-zero weights get zero-weight padding at any valid bone index—zero weight means no influence regardless of the index value.

**Sub-1-second processing is achievable with proximity-only transfer** (total ~150–400ms), but RSWT's Cholesky solves push the budget to 1–5 seconds. This is acceptable for a server-side pipeline where the user waits for processing. Pre-computing and caching the body template mesh, cKDTree, and inverse bind matrices at server startup eliminates repeated overhead. The A100 GPU provides no benefit here—the pipeline is CPU-bound (sparse linear algebra and tree queries), not GPU-bound.

**Blender headless is an alternative but slower path.** Running `blender --background --python script.py` enables the DataTransfer modifier with `POLYINTERP_NEAREST` mapping, which interpolates weights from the nearest face (smoother than nearest-vertex). However, cold Blender startup costs 2–5 seconds, and per-mesh processing adds 1–3 seconds—exceeding the performance budget. Reserve Blender headless for offline batch processing or quality validation, not the real-time pipeline.

---

## Morph targets are realistic but not needed for prototype

Three.js **fully supports simultaneous skinning and morph targets** on SkinnedMesh. Since r133, morph targets are stored as GPU data textures with no practical limit on active targets (the old WebGL 1 cap of 4–8 no longer applies). **20–50 morph targets** are safe for mobile devices—well within the 256 uniform vector limit of WebGL 2. Memory cost: ~12MB for a 10K vertex mesh with 50 POSITION+NORMAL targets, halved by omitting morph normals.

Morph targets in GLB are stored as displacement deltas in the `primitive.targets` array, applied before skinning: `morphed_position = base + Σ(weight_i × delta_i)`, then LBS transforms the result. Blender's Corrective Shape Keys addon automates delta computation: pose the armature, sculpt the correction, and the addon computes the shape key delta accounting for the current deformation.

**The automation pipeline for pose-corrective blend shapes** involves posing the skeleton through 20–50 key configurations (shoulder raises, elbow bends, torso twists), running cloth simulation or manual sculpting at each pose, and computing displacement deltas relative to the LBS-only result. Runtime blending uses RBF (Radial Basis Function) interpolation: given current joint angles, evaluate radial basis functions centered at the training poses to compute morph target weights. For simpler cases like shoulder correction, a dot product between two bone directions suffices as a driver.

**Effort per garment is the limiting factor.** Fully automated simulation-based capture requires 1–2 days of setup per garment type. Manual sculpting of 5–10 key corrective shapes takes 2–4 hours per garment. For a prototype serving arbitrary user-uploaded garments, this per-garment cost is prohibitive.

---

## Implementation roadmap and quick-win specification

### Quick-win MVP pipeline (estimated 2–3 weeks)

**Week 1: Core weight transfer**
- Extract CC-BY SMPL-Body mesh, re-rig to 18 bones in Blender, export as reference GLB (~4 hours)
- Implement GLB vertex extraction via pygltflib + numpy (~1 day)
- Implement KDTree proximity transfer with segmentation masking (~1 day)
- Implement top-4 selection, normalization, and GLB repackaging (~1 day)
- Test roundtrip: upload GLB → process → render in Three.js SkinnedMesh (~1 day)

**Week 2: Quality and robustness**
- Integrate RSWT inpainting using libigl + scipy sparse solver (~2 days)
- Add Laplacian smoothing post-processing, 3–5 iterations (~0.5 days)
- Implement soft boundary blending at segment transitions (~0.5 days)
- HOOD region binding to neck/spine2 (~0.5 days)
- Edge case handling: degenerate weights, alignment failures, malformed GLB (~1 day)

**Week 3: Integration and testing**
- Server endpoint: FastAPI route accepting GLB upload, returning rigged GLB (~1 day)
- Pre-cache body template + KDTree + IBM at startup (~0.5 days)
- Three.js rendering validation across garment types (t-shirt, hoodie, jacket) (~2 days)
- Performance profiling and optimization (~1 day)

### Quality improvement roadmap (post-MVP)

| Phase | Enhancement | Impact | Effort |
|-------|------------|--------|--------|
| 1 | Segmentation constraints + Laplacian smoothing | Eliminates armpit artifacts | Included in MVP |
| 2 | RSWT inpainting (Dirichlet + Laplacian energy) | Handles loose fabric, collar regions | Included in MVP |
| 3 | Multiple body size templates (S/M/L via Meshcapade) | Better fit for extreme sizes | 1 week + license negotiation |
| 4 | 5–10 corrective morph targets per garment type | Fixes shoulder/elbow volume loss | 2–4 hours per garment |
| 5 | Automated PSD pipeline via Blender headless | Scales morph target authoring | 2–3 weeks |
| 6 | Dual Quaternion Skinning (requires custom Three.js shader) | Eliminates candy-wrapper at elbows | 1–2 weeks |

### Algorithm recommendation summary

**Use RSWT with segmentation constraints as the primary algorithm.** It directly addresses the hardest problem in garment rigging (armpit/collar weight assignment for non-skin-tight meshes), runs within acceptable time budgets (1–5 seconds on CPU), has an MIT-licensed reference implementation, and requires only scipy + libigl as dependencies. Fall back to KDTree proximity transfer (with segmentation masking and Laplacian smoothing) as a fast path for skin-tight garments where sub-second latency matters. Skip heat diffusion entirely—it solves the wrong problem for garments. Skip DeePSD—it requires SMPL-topology garments and heavy training infrastructure. Add morph targets only after the core pipeline is stable and per-garment quality tuning becomes a product priority.