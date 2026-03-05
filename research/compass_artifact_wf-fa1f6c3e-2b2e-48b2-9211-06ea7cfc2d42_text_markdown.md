# Web browser AR virtual try-on: from 3D mesh to real-time pose-driven deformation

**No garment-specific auto-rigging tool exists today**, making this project's core challenge—automatically rigging arbitrary clothing meshes for pose-driven deformation in the browser—a problem that requires creative pipeline design rather than an off-the-shelf solution. The most practical path combines Blender-based offline rigging with Three.js SkinnedMesh rendering, achieving **30fps comfortably with a 50K–80K triangle mesh** on a single draw call. MediaPipe's 33 landmarks can be converted to bone rotations using quaternion solvers like MiKaPo or KalidoKit, and the full pipeline—pose detection through deformed rendering—fits within a **17–28ms frame budget** on an RTX 4050. This report synthesizes findings across four core problems and provides three concrete pipeline architectures ranked by feasibility.

---

## Problem 1: No garment auto-rigger exists, but viable workarounds do

The fundamental challenge is that all existing auto-rigging tools—Mixamo, AccuRIG, Meshy.ai, RigNet—are designed for **articulated characters with recognizable limbs**, not standalone clothing meshes. Mixamo explicitly requires "distinguishable head, body, arm, and leg areas." AccuRIG needs a full humanoid biped. Meshy.ai's API documentation states auto-rigging is "not suitable for non-humanoid models."

The industry-standard approach for clothing is indirect: **rig the underlying body, then transfer skin weights to the garment mesh** via nearest-face interpolation. This is well-supported in Blender via `bpy.ops.object.data_transfer()` and produces reliable results for garments that closely follow body contours.

Three recent neural rigging tools deserve attention for this project:

- **RigAnything** (SIGGRAPH TOG 2025, github.com/Isabella98Liu/RigAnything): Template-free autoregressive transformer that predicts joints without a predefined skeleton. Claims rigging in **under a few seconds per shape**. Handles diverse object types. Uses bpy internally and supports headless server execution. Most promising for clothing meshes, though results on garment-only inputs remain experimental.
- **UniRig** (SIGGRAPH 2025, github.com/VAST-AI-Research/UniRig, ~1.2K stars): GPT-like skeleton prediction with 215% improvement over prior methods. Requires **8GB+ VRAM for inference**—borderline on the 6GB RTX 4050.
- **Make-It-Animatable** (CVPR 2025 Highlight): Achieves **sub-second rigging** but is locked to a fixed Mixamo humanoid skeleton template—will not work for standalone garments.

**Alternatives to skeletal rigging** are actually more promising for this use case:

| Method | Runtime Cost | Quality | Three.js Support | Best For |
|--------|-------------|---------|-------------------|----------|
| Cage deformation (Green/MVC coordinates) | <1ms GPU | Good, shape-preserving | Custom shader needed | Loose garments |
| FFD (lattice deformation) via PyGeM | Milliseconds | Moderate | Vertex shader implementable | Simple deformations |
| Morph targets / blend shapes | 0ms (native GPU) | Excellent for limited poses | ✅ Native GLTF + Three.js | Prototype-level |
| PSD (Pose Space Deformation) | <1ms | Excellent | Via morph targets | Production quality |
| Embedded deformation graphs | Optimization-based | High | No native support | Research |

**Morph targets** deserve special attention because they are natively supported by GLTF/GLB and Three.js, require zero runtime computation beyond weight interpolation, and can be precomputed in Blender by simulating the garment in key poses. The practical limitation is combinatorial: independent joints create exponential pose combinations, so this works best for **upper-body garments with ~10–15 target poses**.

For programmatic rigging on the server, **Blender bpy** is the only practical option. It can run headless via `blender --background --python script.py` (or `xvfb-run` on WSL2). The pipeline—import GLB, create armature, auto-weight paint, export rigged GLB—takes **30–120 seconds** depending on mesh complexity. The Voxel Heat Diffuse Skinning addon handles multi-layer meshes better than standard heat diffusion for clothing.

---

## Problem 2: MediaPipe landmarks to bone rotations is solved, cloth simulation is not

Converting MediaPipe's 33 landmarks into skeleton-compatible bone rotations is a well-understood problem with multiple open-source solutions. **KalidoKit** (github.com/yeemachine/kalidokit, ~1.7K stars) provides the most mature implementation, outputting Euler rotations for hips, spine, chest, shoulders, elbows, and wrists from `Pose.solve(worldLandmarks3D, normalizedLandmarks2D)`. While designed for VRM bone names, the rotation values are generic and can be remapped to any skeleton hierarchy.

**MiKaPo** (github.com/AmyangXYZ/MiKaPo, ~479 stars) implements a cleaner hierarchical quaternion solver that works with any skeleton: it transforms world landmarks to each parent bone's local space, then computes rotation via `Quaternion.FromUnitVectors(restPoseDirection, currentDirection)`. This approach is more customizable and produces quaternions directly, avoiding Euler angle gimbal lock issues.

For upper-body garment deformation, **10–15 bones** are sufficient: hips (1), spine segments (2–3), chest (1), neck (1), left/right shoulder (2), left/right upper arm (2), left/right lower arm (2). KalidoKit outputs rotations for all these joints, with leg calculations noted as work-in-progress.

Three.js SkinnedMesh implements **Linear Blend Skinning** (LBS) on the GPU via vertex shader, with bone matrices stored in a DataTexture (RGBA Float32). Each vertex references **4 bones** via `skinIndex` and `skinWeight` attributes. For a single skeleton with 15–50 bones, CPU overhead for `skeleton.update()` is negligible (<0.1ms). The critical workflow in React Three Fiber:

```javascript
useFrame(() => {
  const spine = skeleton.getBoneByName('Spine');
  spine.quaternion.copy(poseData.spineQuaternion);
  // ... repeat for each bone
  // Three.js automatically updates bone texture + GPU skinning
});
```

**Real-time cloth simulation at 200K vertices is not feasible on CPU** in the browser. A 2025 paper (arXiv:2507.11794) demonstrated WebGPU compute shaders maintaining **60fps with 640K cloth nodes**, but WebGL2 performance drops dramatically above ~50K nodes. CPU-based Verlet/XPBD works only for small patches (~2,500 particles). Cannon.js has no soft body support; Ammo.js's soft body API is underdocumented and too slow for 200K vertices.

The most compelling learning-based approach is **PBNS** (Physically Based Neural Simulation, ACM TOG 2021, github.com/hbertiche/PBNS): it learns a Pose Space Deformation basis that runs at **14,000+ FPS** for 24K-triangle garments, with a model footprint of just a few MBs. Its output is standard LBS+PSD format—directly compatible with Three.js SkinnedMesh and morph targets. **SNUG** (CVPR 2022) achieves **2.5ms per frame** with dynamic cloth effects. Both require SMPL body parameters as input, meaning MediaPipe landmarks must first be converted to SMPL pose/shape—a non-trivial additional step.

For browser inference, **ONNX Runtime Web** with the WebGPU backend (Chrome 113+) provides near-native GPU inference, with demonstrated **19× speedup** over WASM for encoder models. MLP-based models (TailorNet, SNUG) export cleanly to ONNX; GNN-based models (HOOD) do not, due to poor support for scatter-reduce and dynamic graph operations.

---

## Problem 3: 200K triangles render fine, but decimation buys critical headroom

A single 200K-triangle SkinnedMesh at 30fps is **technically feasible** on desktop Chrome with an RTX 4050. Modern GPUs handle millions of triangles per second; the bottleneck in Three.js is draw calls, not raw triangle throughput. A single mesh = one draw call, which is trivial for the GPU. The vertex shader skinning computation (4 matrix lookups + weighted blending per vertex) adds roughly **4–5× overhead** versus a static mesh, but this is still well within GPU capability at 200K vertices.

However, the AR pipeline consumes significant frame budget beyond mesh rendering:

| Component | Estimated Time |
|-----------|---------------|
| MediaPipe pose detection | 10–15ms |
| Bone computation (50 bones) | <0.5ms |
| SkinnedMesh render (80K triangles) | <2ms |
| Scene rendering (environment) | 2–5ms |
| Post-processing / compositing | 2–5ms |
| **Total at 30fps** | **33ms budget** |
| **Estimated total** | **~17–28ms** ✅ |

**Decimating to 50K–80K triangles** is strongly recommended to maintain headroom for AR processing spikes. The best tool is **meshoptimizer/gltfpack** (`gltfpack -si 0.5 input.glb -o output.glb`), which preserves all vertex attributes including skinning weights and UVs. The `meshopt_SimplifyRegularize` flag produces more regular triangle sizes that deform better under skinning. Three.js's built-in `SimplifyModifier` should be avoided—it took 55 seconds to reduce 203K positions by just 100 vertices in user testing and does not preserve skinning data.

For automated weight painting, Blender's **Automatic Weights** (heat diffusion, based on Baran & Popović SIGGRAPH 2007) produces good results for ~70–80% of vertices. Problem areas (shoulders, armpits) can be improved with the **Corrective Smooth Baker** addon, which bakes Delta Mush effects into exportable vertex weights by generating thousands of random poses and solving a linear system per vertex.

Three.js bone count is **effectively unlimited** thanks to bone texture storage—the old `MAX_BONES` uniform limit is deprecated. Each bone consumes 4 pixels in the bone texture; 80 bones ≈ 320 pixels, trivially small. WebGPU further removes constraints via storage buffers. **Dual Quaternion Skinning** (which eliminates candy-wrapper artifacts at joints) is not built-in to Three.js but can be implemented via custom vertex shader; it adds ~15% vertex computation cost.

---

## Problem 4: AR overlay works without depth estimation but needs occlusion tricks

The standard web AR overlay pipeline for this project is: capture webcam → detect pose → convert landmarks to Three.js coordinates → position/deform clothing mesh → composite over video background. Three.js provides native webcam background support via `THREE.VideoTexture(videoElement)` set as `scene.background`.

**Camera calibration from MediaPipe landmarks is sufficient for prototype quality.** MediaPipe provides both normalized image-space (2D) and world-space (3D) landmarks simultaneously. These 3D-to-2D correspondences enable PnP-based camera pose estimation. **OpenCV.js** includes `cv.solvePnP()` and runs in the browser via ~8MB WASM binary. The practical workflow: select 6+ body landmarks as 3D/2D correspondence pairs, estimate focal length from assumed webcam FOV (~60–70°, yielding `f ≈ imageWidth / (2 × tan(FOV/2))`), and solve for camera rotation and translation.

For simpler initial implementation, an **orthographic camera** with normalized MediaPipe coordinates mapped directly to screen space avoids calibration entirely. MediaPipe image coordinates (origin top-left, y downward) convert to Three.js via `threeX = (mpX - 0.5) × viewWidth; threeY = -(mpY - 0.5) × viewHeight`.

**Depth estimation is not needed initially.** MediaPipe's world landmarks provide metric 3D coordinates (in meters, hip-centered) with sufficient accuracy for body-relative garment positioning. If depth becomes necessary later, **ARPortraitDepth** via TensorFlow.js is purpose-built for portrait/body depth at 15–30fps; Depth Anything V2 (small) achieves 10–20fps via ONNX Runtime Web with WebGPU.

**Occlusion handling** (arms appearing in front of clothing) requires one of three approaches, in order of complexity:

- **Landmark-based occluder meshes** (simplest, ~1ms): Create invisible meshes shaped like arms positioned using landmarks, set `colorWrite: false, depthWrite: true`. The depth test naturally occludes clothing behind arms. Quality is approximate but fast.
- **Segmentation mask compositing** (recommended, 5–15ms): Use MediaPipe Selfie Segmentation to get a person mask. Render clothing, then composite webcam arm/hand pixels on top using the mask as a stencil.
- **Hybrid approach** (best quality, 10–20ms): Combine segmentation for person boundary with landmark positions to identify which body parts should occlude clothing.

**Web Workers are essential** for preventing MediaPipe detection from blocking the render loop. Google's documentation explicitly recommends this: "Calls to detectForVideo() run synchronously and block the user interface thread."

---

## Open-source projects and papers ranked by relevance

The most impactful projects for this specific pipeline, ranked:

| Project | Category | Stars | Last Active | Key Value | Browser Feasible |
|---------|----------|-------|-------------|-----------|-----------------|
| **PBNS** (hbertiche/PBNS) | Neural garment deformation | — | 2021 | **14,000+ FPS**, PSD output, directly compatible with Three.js morph targets | ⚠️ Training: Python; Output: standard LBS+PSD for any renderer |
| **KalidoKit** (yeemachine/kalidokit) | Pose → bone rotation | ~1.7K | 2023 | Most mature MediaPipe → bone rotation solver | ✅ Native JS |
| **three-vrm** (pixiv/three-vrm) | Skinned mesh rendering | ~1.7K | 2025 | Handles VRM loading/rendering with WebGPU | ✅ Native JS |
| **RigAnything** (Isabella98Liu/RigAnything) | Auto-rigging | ~26 | 2025 | Template-free rigging in seconds | ❌ Python/CUDA |
| **three-simplecloth** (bandinopla/three-simplecloth) | Browser cloth sim | — | 2024 | Turns SkinnedMesh regions into cloth via vertex painting | ✅ Three.js WebGPU |
| **MiKaPo** (AmyangXYZ/MiKaPo) | Pose → quaternions | ~479 | 2024 | Clean hierarchical quaternion solver | ✅ Browser (WebGPU) |
| **TailorNet** (chaitanya100100/TailorNet) | Pose-driven garment | — | 2020 | Predicts garment vertex displacements from SMPL params | ❌ Python/PyTorch |
| **SNUG** (isantesteban/snug) | Dynamic garment | — | 2022 | Self-supervised, 2.5ms/frame, MLP exportable to ONNX | ⚠️ TF; ONNX exportable |
| **Neural Blend Shapes** (PeizhuoLi/neural-blend-shapes) | Auto-rigging + blend shapes | — | 2021 | End-to-end skeleton + weights + corrective blend shapes | ❌ Python |
| **HOOD** (Dolorousrtur/HOOD) | GNN cloth sim | ~175 | 2023 | Garment-agnostic, handles unseen garments | ❌ GNN ops not browser-friendly |
| **meshoptimizer** (zeux/meshoptimizer) | Mesh optimization | ~6K+ | 2025 | Gold standard for skinned mesh decimation + compression | ✅ WASM + CLI |
| **DrapeNet** (liren2515/DrapeNet) | Garment draping | — | 2023 | Self-supervised draping onto SMPL bodies | ❌ Python/PyTorch |
| **SMPL WebAssembly** (dawars.me/smpl) | Body model in browser | — | — | Proof that SMPL runs in browser via WASM + Three.js | ✅ WASM + Three.js |

Key papers to study: PBNS (ACM TOG 2021) for PSD-based garment deformation; SNUG (CVPR 2022) for self-supervised dynamic cloth; the 2025 "Real-Time Neural Cloth via Latent Space" (Springer LNCS) for blend-shape output architecture that maps directly to Three.js morph targets; and the July 2025 "Real-Time Cloth Simulation Using WebGPU" (arXiv:2507.11794) proving 640K-node cloth at 60fps in browser.

---

## Commercial landscape and API-callable services

**No commercial service offers auto-rigging of standalone garment meshes via API.** All auto-rigging services (Mixamo, AccuRIG, Meshy.ai) require full humanoid characters. **Anything World** is the only API that handles non-humanoid meshes (animals, creatures) but has ~10-minute processing time and hasn't been validated on clothing specifically.

For the broader virtual try-on market, most commercial solutions avoid real-time 3D garment deformation entirely. **Zeekit** (Walmart) and **Revery.ai** use 2D image compositing. **Reactive Reality (PICTOFiT)** pre-computes garment fitting on parameterized body models and serves static 3D assets via a WebGL-based viewer (confirmed to use Three.js). **CLO3D** and **Browzwear** perform offline physics simulation and export GLB for web viewing—CLO3D offers a Python API for batch processing garment simulations. **Zepeto** uses the simplest approach: garments are pre-modeled meshes skinned to the same skeleton as the avatar, with no cloth physics.

Notable platform changes: **8th Wall (Niantic) shut down February 28, 2026**. Its replacement, Niantic Studio, is less mature. **Zappar** ($65/month) and **Banuba** are the current leading web AR SDKs, with Banuba claiming **>30fps body tracking** in browser—the strongest commercial option for this use case.

**Ready Player Me** provides free, pre-rigged avatars in GLB format via REST API (`GET https://models.readyplayer.me/{id}.glb`). While it doesn't rig arbitrary garments, its avatars could serve as the body mesh foundation for weight transfer to clothing. **Meshcapade** offers SMPL body fitting from photos via API (5 free avatars/day), essential if pursuing SMPL-based garment deformation approaches.

---

## Three feasible pipeline architectures for the given environment

### Pipeline A: Blender offline rigging → Three.js SkinnedMesh runtime

**Recommended for prototype. Complexity: Medium. Most reliable path to 30fps.**

**Offline stage** (server, 30–120 seconds per garment):
1. Hunyuan3D-2mini-Turbo generates 200K-face GLB from photo
2. Decimate to **60K faces** via meshoptimizer (`gltfpack -si 0.3`)
3. Blender bpy headless: import decimated GLB → position template armature (15–20 bones for upper body) inside garment → `parent_set(type='ARMATURE_AUTO')` for heat-diffusion weight painting → optionally apply Corrective Smooth + bake to weights → export rigged GLB with meshopt compression
4. Total offline: **~2–3 minutes** including Hunyuan3D generation

**Runtime stage** (browser, per frame):
1. MediaPipe PoseLandmarker detects 33 landmarks (~10–15ms via Web Worker)
2. MiKaPo-style quaternion solver converts landmarks → bone rotations (<1ms)
3. Three.js loads rigged GLB via `useGLTF()` → `SkinnedMesh` with `Skeleton`
4. Update bone quaternions each frame → GPU vertex shader performs LBS skinning
5. Composite over webcam `VideoTexture` background

**Pros**: Well-proven technologies at every step. GPU skinning is trivially fast for 60K triangles. Blender's auto-weights are reliable for body-conforming garments. Full GLTF ecosystem support. **Estimated 20–25ms total frame time.**
**Cons**: Offline rigging adds latency to the user's initial experience. Auto-weight quality varies for loose garments (dresses, coats). Template armature must be manually positioned inside garment—hard to fully automate without body mesh alignment. No cloth dynamics (sleeves don't swing).
**Libraries**: Blender 4.x (bpy), meshoptimizer/gltfpack, @mediapipe/tasks-vision, kalidokit or custom solver, @react-three/fiber + drei, three.js GLTFLoader.

### Pipeline B: PBNS offline training → morph target runtime

**Best quality-to-performance ratio. Complexity: High. Requires SMPL integration.**

**Offline stage** (server, hours for training, seconds for inference):
1. Generate garment mesh (same as Pipeline A)
2. Decimate to ~24K faces (PBNS's validated scale)
3. Register garment onto SMPL body mesh (define correspondence)
4. Train PBNS model for this garment type (~hours on RTX 4050, one-time per garment category)
5. **OR** use pretrained PBNS model, run inference for **N key poses** → generate per-pose vertex displacements → export as morph targets in GLB
6. For each garment: run PBNS inference for ~20–30 poses → ~seconds per pose at 14,000+ FPS → export GLB with morph targets

**Runtime stage** (browser, per frame):
1. MediaPipe landmarks → SMPL pose parameters (requires MediaPipe-to-SMPL conversion, e.g., via a lightweight regression network or analytical mapping)
2. Map SMPL pose to morph target blend weights (precomputed lookup or interpolation)
3. Three.js applies `mesh.morphTargetInfluences[i] = weight` → GPU handles blending
4. Zero runtime deformation computation; native Three.js morph target support

**Pros**: **Highest visual quality**—PBNS captures physics-based garment behavior (wrinkles, fold patterns) at 14,000+ FPS inference. Morph targets are natively optimized in Three.js/WebGL. No skeleton needed at runtime. Garments look natural across poses. **Estimated 15–20ms total frame time.**
**Cons**: Highest implementation complexity. Requires SMPL body model integration (license needed from MPI). MediaPipe → SMPL conversion is non-trivial. Training time for new garment categories. Combinatorial pose space means morph targets cover limited pose range. 6GB VRAM may constrain training (inference is fine). **Estimated 4–8 weeks development.**
**Libraries**: PBNS (PyTorch), SMPL/SMPL-X (smplx), meshoptimizer, ONNX Runtime Web (for optional browser-side inference), Three.js morph targets, @mediapipe/tasks-vision.

### Pipeline C: Cage/lattice deformation with no rigging

**Fastest to implement. Complexity: Low. Best for rapid prototype.**

**Offline stage** (server, 5–30 seconds per garment):
1. Generate garment mesh, decimate to 60–80K faces
2. Automatically generate a **low-resolution cage** (~200–500 vertices) enclosing the garment using convex hull simplification or voxelization
3. Precompute **Green Coordinates** or **Mean Value Coordinates** for each garment vertex relative to cage vertices (libigl Python bindings, 1–5 seconds)
4. Define a mapping from **body landmark positions to cage vertex positions** (e.g., cage vertices near shoulders move with shoulder landmarks, cage vertices near hips move with hip landmarks)
5. Export garment GLB + cage vertices + coordinate weights as a JSON sidecar

**Runtime stage** (browser, per frame):
1. MediaPipe landmarks → cage vertex target positions (simple position mapping, <1ms)
2. Custom vertex shader: for each garment vertex, compute deformed position as weighted sum of cage vertex transforms × precomputed coordinates
3. Render deformed garment over webcam background

**Pros**: **No rigging required at all.** No skeleton, no bones, no weight painting. Implementation can be completed in **1–2 weeks**. Cage deformation is mathematically well-understood and produces smooth, artifact-free results. Works for any garment topology. Runtime deformation is a single matrix-vector multiply per vertex in the vertex shader—trivially fast. 
**Cons**: Deformation quality is lower than skeletal or physics-based approaches—garments "stretch" rather than "fold." No cloth dynamics. Loose garments look rubbery. Cage generation and landmark-to-cage mapping require some manual tuning per garment category. Custom vertex shader needed (not standard Three.js SkinnedMesh path). **Good enough for prototype, not for production.**
**Libraries**: libigl Python bindings (for Green Coordinates), PyGeM (for FFD alternative), meshoptimizer, custom Three.js ShaderMaterial, @mediapipe/tasks-vision.

### Pipeline comparison summary

| Criterion | A: Blender + SkinnedMesh | B: PBNS + Morph Targets | C: Cage Deformation |
|-----------|--------------------------|------------------------|---------------------|
| **Implementation time** | 2–3 weeks | 4–8 weeks | 1–2 weeks |
| **Offline processing/garment** | 2–3 min | Hours (training) / seconds (inference) | 5–30 sec |
| **Runtime frame time** | ~20–25ms | ~15–20ms | ~18–22ms |
| **Deformation quality** | Good (LBS, joint artifacts possible) | Excellent (physics-based wrinkles) | Moderate (smooth but rubbery) |
| **Cloth dynamics** | None | Captured in blend shapes | None |
| **Automation level** | Medium (armature positioning) | High (after training) | High |
| **6GB VRAM compatible** | ✅ | ⚠️ Training tight; inference fine | ✅ |
| **Loose garment support** | Moderate | Good | Poor |
| **Complexity** | Medium | High | Low |

---

## The recommended path forward

**Start with Pipeline C (cage deformation) for a working prototype within 1–2 weeks**, then migrate to Pipeline A (Blender + SkinnedMesh) for improved quality. Pipeline B is the long-term target for production but requires significant investment in SMPL integration.

Critical implementation sequence: first, integrate MediaPipe with Three.js using MiKaPo's quaternion solver approach and test with a manually rigged garment in Blender. This validates the pose-detection-to-rendering loop before investing in automation. Second, implement meshoptimizer decimation (200K → 60K faces) as a mandatory preprocessing step—this single optimization provides the most headroom for all other pipeline components. Third, add landmark-based occluder meshes for arm occlusion, which costs <1ms and dramatically improves visual credibility.

The **three-simplecloth** npm package (bandinopla/three-simplecloth) deserves immediate evaluation—it converts regions of SkinnedMesh into cloth-like deformation using vertex color masking, works with Three.js WebGPU, and could add lightweight cloth dynamics to sleeves and hems without a full physics engine. Combined with Pipeline A's skeletal deformation for the body-conforming portions, this hybrid could achieve near-production quality at prototype timelines.