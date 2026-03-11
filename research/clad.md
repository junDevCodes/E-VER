# TRELLIS.2 GLB "dust" bug: root causes and workarounds

The fragmented "dust" mesh output from TRELLIS.2 on Colab A100 almost certainly stems from **a failure in `flexible_dual_grid_to_mesh`'s CUDA hashmap neighbor lookup**, compounded by possible sparse-convolution backend mismatch. Your symptom profile—463K connected voxels yielding only ~45K faces (4.5% of expected), face/vert ratio of 0.096 instead of ~2.0, and 3,487 disconnected components—is consistent with the hashmap failing to find adjacent voxel pairs for the vast majority of edge-intersected voxels. No one has publicly confirmed running TRELLIS.2 on Colab with clean GLB output, and the HuggingFace Space achieves its results through **pre-built CUDA wheels and a pre-computed FlexGEMM autotune cache** that are not replicated in a standard Colab build.

This report covers all five areas in detail: the o_voxel CUDA bug, the `to_glb()` pipeline internals, how to connect external meshes to texture baking, alternative extraction methods, and known success cases.

---

## Q1: The `flexible_dual_grid_to_mesh` CUDA hashmap is the likely failure point

### How the algorithm works

The `flexible_dual_grid_to_mesh` function in `o-voxel/o_voxel/convert/flexible_dual_grid.py` takes three inputs: sparse voxel `coords` (N×3 integer grid positions), `dual_vertices` (N×3 QEF-solved vertex positions within each voxel, normalized 0–1), and `intersected` (N×3 boolean flags indicating which axis-aligned edges each voxel intersects). For each intersected edge, the algorithm must find the **4 neighboring occupied voxels** that share that edge, then create a quad connecting their dual vertices. On a sparse grid with ~463K voxels (out of 1024³ = ~1 billion possible), the algorithm **cannot iterate over a dense array** and instead uses a **CUDA hashmap** for O(1) neighbor lookups.

If the hashmap fails to find neighbors—due to collisions, incorrect table sizing, or silent kernel errors—the corresponding quads are never created. Your 45K faces from 463K voxels means roughly **96% of neighbor lookups are failing**, producing isolated small face clusters ("dust") where only locally coincident voxel groups happened to resolve correctly.

### Documented issues matching this symptom

**Seven GitHub issues** report symptoms consistent with the dust problem:

- **TRELLIS.2 Issue #15** ("Flipped faces in o_voxel reconstruction output"): Output mesh contains many tiny faces with flipped normals—fragmented small face clusters from `flexible_dual_grid_to_mesh`. Closed without a visible fix.
- **TRELLIS.2 Issue #99** ("Outputs point cloud / voxel samples instead of a surface mesh"): On Blackwell GPU/CUDA 12.8, the pipeline produces scattered points rather than a connected mesh. The user had to switch from FlexGEMM to spconv, after which the pipeline ran but produced fundamentally broken output.
- **TRELLIS.2 Issue #30** ("Segfault in extracting volume attr"): Intermittent segfault in the o_voxel C extension at grid_size 1024³ on RTX 5090/WSL2—indicates buffer overflow or hashmap corruption.
- **TRELLIS-for-windows Issue #13**: Mesh extraction produced only **15,042 vertices and 30,164 faces** (expected ~1M) with a warning: "Some cuts were necessary to cope with non manifold configuration." The very low face count directly parallels the ~45K-face symptom.
- **TRELLIS.2 Issue #84**: CUDA error 700 (illegal memory access) in CuMesh's `compute_charts` at low decimation targets—memory corruption in the mesh processing chain.
- **ComfyUI-Trellis2 Issue #62**: The function `tiled_flexible_dual_grid_to_mesh` exists in distributed wheels but **not in the public source code**, suggesting the open-source o_voxel code is incomplete relative to the binaries Microsoft uses internally.
- **TRELLIS Issue #58**: Users note output objects have "small number of faces"—acknowledged by maintainers as a "good first issue."

### Resolution limits and coordinate packing

At 1024³, each axis coordinate requires **10 bits** (2^10 = 1024), so a 3D coordinate can be packed into a **30-bit integer** (fits comfortably in int32). At 1536³ (the maximum supported resolution), coordinates need 11 bits per axis = **33 bits total**, potentially causing int32 overflow if the hashmap uses packed coordinates as keys. No explicit documentation confirms whether int32 or int64 is used, but the 1024³ resolution should be within safe limits for int32 packing. The more likely hashmap failure mode is **table sizing**: if the hash table is allocated too small relative to the number of occupied voxels, collision chains become excessive, and concurrent CUDA threads may silently drop lookups.

### Most probable root causes on Colab A100

Despite A100/sm_80/CUDA 12.4 being the officially tested configuration, three factors could cause the hashmap to fail on Colab:

1. **Source build vs. pre-built wheel mismatch**: The HF Space uses a pre-built `o_voxel-0.0.1` wheel from `JeffreyXiang/Storages` (tag `Space_Wheels_251210`). Compiling from source on Colab may produce different CUDA kernel behavior due to compiler flags, `TORCH_CUDA_ARCH_LIST` settings, or missing Eigen submodule headers.
2. **FlexGEMM fallback to spconv**: If FlexGEMM's Triton kernels fail (missing autotune cache, Triton version mismatch), the sparse convolution backend silently falls back to spconv. **spconv produces fundamentally different—and often broken—O-Voxel output** (documented in Issue #99). The `intersected` flags and `dual_vertices` computed by the upstream VAE decoder may be corrupted when spconv is used instead of FlexGEMM, causing `flexible_dual_grid_to_mesh` to find almost no valid edge intersections.
3. **Missing FlexGEMM autotune cache**: The HF Space ships a pre-computed 927KB `autotune_cache.json` for A100 and sets `FLEX_GEMM_AUTOTUNE_CACHE_PATH`. Without this cache, FlexGEMM performs runtime autotuning that may select suboptimal or incorrect Triton kernel configurations.

### Diagnostic steps and workarounds

Before attempting fixes, check these intermediate values:

- **`intersected` tensor statistics**: Run `intersected.sum(dim=0)` and `intersected.any(dim=1).sum()`. If most values are False/zero, the upstream VAE decoder is producing corrupted shape data—the problem is upstream of `flexible_dual_grid_to_mesh`, likely in the sparse convolution backend.
- **`dual_vertices` range**: Values should be in [0, 1] (position within voxel). NaN or extreme values indicate upstream corruption.
- **Check which sparse backend is active**: Print the FlexGEMM import status. If it falls back to spconv, that's likely the root cause.

Workarounds:

- **Use the pre-built wheels from `JeffreyXiang/Storages`** instead of compiling from source. The HF Space requirements.txt provides the exact URLs.
- **Copy the FlexGEMM autotune cache** from the HF Space into your Colab environment and set `FLEX_GEMM_AUTOTUNE_CACHE_PATH`.
- **Ensure `--recursive` clone** to get the Eigen submodule.
- **Match the exact HF Space environment**: PyTorch 2.6.0+cu124, Triton 3.2.0, flash_attn_3 3.0.0b1 (not flash_attn v2).

---

## Q2: The `to_glb()` call chain decomposes into 6 stages, and attrs are direct PBR values

### Complete call chain

The function `o_voxel.postprocess.to_glb()` accepts vertices, faces, attr_volume, coords, attr_layout, and configuration parameters. Its internal pipeline has six distinct stages:

**Stage 1 — CuMesh initialization and hole-filling.** Vertices and faces are moved to CUDA, a `cumesh.CuMesh()` object is initialized, and `mesh.fill_holes(max_hole_perimeter=3e-2)` repairs small gaps in the raw dual-grid output.

**Stage 2 — Optional remeshing** (when `remesh=True`). CuMesh's narrow-band dual-contouring remesher (`cumesh.remeshing.remesh_narrow_band_dc()`) restructures topology for more uniform triangles and better edge flow.

**Stage 3 — Decimation.** CuMesh reduces the polygon count from the raw output (potentially millions) to `decimation_target` (default 1,000,000). Note: upstream, `mesh.simplify(16777216)` is called before `to_glb()` to stay within nvdiffrast's **24-bit index buffer limit** (16,777,216 faces maximum).

**Stage 4 — UV unwrapping.** CuMesh generates 2D texture coordinates via chart computation (`compute_charts`) and atlas packing, mapping the mesh surface into a 2D texture atlas.

**Stage 5 — Texture baking from volumetric attributes.** This is the critical step. A dense 3D volume is constructed from the sparse `attr_volume` + `coords`. PyTorch's **`F.grid_sample`** performs trilinear interpolation of this volume at the UV-mapped surface positions, producing 2D texture maps. The PBR channels are extracted using `attr_layout` slicing:

```python
base_color = np.clip(attrs[..., attr_layout['base_color']].cpu().numpy() * 255, 0, 255).astype(np.uint8)
metallic   = np.clip(attrs[..., attr_layout['metallic']].cpu().numpy() * 255, 0, 255).astype(np.uint8)
roughness  = np.clip(attrs[..., attr_layout['roughness']].cpu().numpy() * 255, 0, 255).astype(np.uint8)
alpha      = np.clip(attrs[..., attr_layout['alpha']].cpu().numpy() * 255, 0, 255).astype(np.uint8)
```

**Stage 6 — GLB assembly.** PBR material textures (base color RGBA + metallic-roughness map) are created. A trimesh scene is assembled with UV coordinates and textures, returned as a GLB object for `glb.export()`.

### Libraries used at each stage

| Stage | Library | Role |
|-------|---------|------|
| 1–4 | **CuMesh** | CUDA-accelerated mesh processing (hole-filling, remeshing, decimation, UV unwrapping) |
| 5 | **PyTorch `F.grid_sample`** | Trilinear interpolation of 3D PBR volume at surface positions |
| 5 | **nvdiffrast** (conventions) | Rasterization buffer format for UV-space baking |
| 6 | **trimesh** | GLB file assembly and I/O |

**FlexGEMM** (Triton-based sparse GEMM) is used only in the upstream sparse convolution/VAE during inference—**not** in the postprocess/texture baking stage. This is important: the texture baking itself should work fine even if FlexGEMM is broken, as long as valid vertices/faces/attrs reach `to_glb()`.

### Definitive answer: attrs are direct PBR values, not latent features

**`output.attrs` contains direct PBR values in the [0, 1] float range.** There is no decoder network, no latent-to-RGB conversion, and no baking neural network. The code evidence is conclusive: attrs are multiplied by 255 and cast to uint8 directly. The O-Voxel Sparse 3D VAE decodes **all the way to final PBR values** before producing the mesh output. This is a core design principle: "instant conversions that are fully rendering-free and optimization-free."

**`output.layout`** is a `Dict[str, slice]` that maps PBR attribute names to channel indices within the concatenated attrs tensor:

```python
{
    'base_color': slice(0, 3),   # RGB, 3 channels
    'metallic':   slice(3, 4),   # 1 channel
    'roughness':  slice(4, 5),   # 1 channel
    'alpha':      slice(5, 6),   # 1 channel (opacity)
}
```

The attrs tensor has shape `(N_voxels, C)` where C ≥ 6. To extract vertex colors directly, you can sample the volume at vertex positions using `F.grid_sample` (the same mechanism `to_glb()` uses internally, but mapping to vertex positions instead of UV space).

---

## Q3: Two paths exist for applying texture baking to an external mesh

### Path A: Pass custom geometry to `to_glb()` with existing attrs

The `to_glb()` function accepts arbitrary vertices and faces alongside the generated attr_volume. If you have a clean mesh from marching cubes or another extractor, you can substitute it:

```python
glb = o_voxel.postprocess.to_glb(
    vertices=my_marching_cubes_vertices.cuda(),  # Your external mesh
    faces=my_marching_cubes_faces.cuda(),         # Your external mesh
    attr_volume=pipeline_output.attrs,             # From TRELLIS.2 pipeline
    coords=pipeline_output.coords,
    attr_layout=pipeline_output.layout,
    voxel_size=pipeline_output.voxel_size,
    aabb=[[-0.5,-0.5,-0.5],[0.5,0.5,0.5]],
    decimation_target=1000000,
    texture_size=4096,
)
```

The critical requirement is that your mesh vertices must be in the same coordinate space as the attr_volume (the [-0.5, 0.5]³ AABB). The texture baking (Stage 5) will trilinearly interpolate the PBR volume at your mesh's surface positions, regardless of how the mesh was generated.

### Path B: `Trellis2TexturingPipeline` for neural re-texturing

TRELLIS.2 includes a separate texturing pipeline that accepts an arbitrary external mesh:

```python
from trellis2.pipelines import Trellis2TexturingPipeline
pipeline = Trellis2TexturingPipeline.from_pretrained("microsoft/TRELLIS.2-4B", config_file="texturing_pipeline.json")
pipeline.cuda()
mesh = trimesh.load("external_mesh.glb")
output = pipeline.run(mesh, reference_image, seed=42, resolution=1024, texture_size=2048)
output.export("textured.glb")
```

This runs a **diffusion model** conditioned on the input geometry and a reference image to generate PBR textures from scratch—a fundamentally different approach from volumetric sampling.

### Manual vertex color extraction (bypassing to_glb entirely)

If you only need vertex colors (not UV-mapped textures), you can skip `to_glb()` entirely:

```python
import torch.nn.functional as F

# Build dense 3D volume from sparse attrs
dense = torch.zeros(grid_size, grid_size, grid_size, C, device='cuda')
dense[coords[:, 0], coords[:, 1], coords[:, 2]] = mesh.attrs

# Normalize vertex positions to [-1, 1] for grid_sample
grid_coords = (my_vertices - aabb_min) / (aabb_max - aabb_min) * 2 - 1
grid_coords = grid_coords.view(1, 1, 1, -1, 3)  # (1, 1, 1, N, 3)

# Sample volume at vertex positions
dense_vol = dense.permute(3, 0, 1, 2).unsqueeze(0)  # (1, C, D, H, W)
vertex_attrs = F.grid_sample(dense_vol, grid_coords, align_corners=True, mode='bilinear')

# Extract RGB
vertex_colors = vertex_attrs[0, mesh.layout['base_color'], 0, 0, :]  # (3, N)
```

This gives you per-vertex PBR values that can be exported as vertex colors in PLY or OBJ format via trimesh.

---

## Q4: Alternative mesh extraction methods and what TRELLIS 1.0 used

### TRELLIS 1.0 used modified FlexiCubes

The original TRELLIS used a **modified FlexiCubes** implementation (NVIDIA, SIGGRAPH 2023)—a differentiable variant of Dual Marching Cubes. The code path was `trellis/representations/mesh/cube2mesh.py` importing from `flexicubes.flexicubes.FlexiCubes`. It operated on an SDF decoded from the SLAT representation, typically at **64³–128³** resolution. FlexiCubes was fundamentally limited to watertight surfaces and struggled with open/non-manifold geometry—a key motivation for TRELLIS.2's shift to O-Voxel.

### `mesh.vertices` and `mesh.faces` already exist before `to_glb()`

**Yes, these are produced by `flexible_dual_grid_to_mesh` during the pipeline's decoding stage**, before `to_glb()` is ever called. The pipeline's `run()` method calls `flexible_dual_grid_to_mesh` to convert the O-Voxel representation into a mesh, then `mesh.simplify(16777216)` to stay within nvdiffrast's limits. The returned mesh object exposes `.vertices`, `.faces`, `.attrs`, `.coords`, `.layout`, and `.voxel_size`. The `to_glb()` function is purely a **post-processing and export** step.

If `mesh.vertices` contains 375K verts but `mesh.faces` produces dust, the problem is definitively in `flexible_dual_grid_to_mesh`, not in `to_glb()`.

### Viable alternative extraction methods

**Best option—direct export of existing vertices/faces:**
```python
import trimesh
tri = trimesh.Trimesh(vertices=mesh.vertices.cpu().numpy(), faces=mesh.faces.cpu().numpy())
tri.export("output.obj")
```
If the faces are already dust, this just exports the dust—you need to fix the upstream extraction.

**Binary occupancy marching cubes (lossy fallback):**
```python
from skimage.measure import marching_cubes
occupancy = np.zeros((grid_size, grid_size, grid_size), dtype=np.float32)
coords_np = mesh.coords.cpu().numpy()
occupancy[coords_np[:, 0], coords_np[:, 1], coords_np[:, 2]] = 1.0
verts, faces, _, _ = marching_cubes(occupancy, level=0.5)
```
This loses all sub-voxel precision (QEF-solved vertex positions) and produces blocky results. At 1024³, creating a dense grid requires **4 GB** of RAM—feasible on A100 but impractical above that resolution.

**SDF-based marching cubes via distance transform:**
```python
from scipy.ndimage import distance_transform_edt
sdf_out = distance_transform_edt(~occupancy)
sdf_in = distance_transform_edt(occupancy)
sdf = sdf_out - sdf_in
verts, faces = mcubes.marching_cubes(sdf, 0)
```
Slightly better topology than binary occupancy, but requires determining inside/outside via flood fill, which O-Voxel deliberately avoids. Only works for watertight objects.

**Custom dual contouring in Python (best quality fallback):**
Since you have `coords`, `dual_vertices`, and `intersected` tensors, you could reimplement the dual contouring quad generation in pure Python/NumPy—slow but correct. Build a dictionary mapping `(x,y,z)` tuples to indices, then for each voxel with an intersected x-edge, look up the 4 voxels at `(x,y,z)`, `(x,y-1,z)`, `(x,y,z-1)`, `(x,y-1,z-1)` (and similarly for y/z edges) to form quads. This bypasses the CUDA hashmap entirely and would confirm whether the hashmap is the failure point.

---

## Q5: No confirmed Colab success; the HF Space runs a fundamentally different build

### No public success cases exist

Extensive searching found **zero confirmed cases** of TRELLIS.2 producing clean GLB output on Google Colab. GitHub Issue #16 asks for a Colab example with no response. Three community Colab notebooks exist for TRELLIS **v1** (using CUDA 11.8 + xformers), but these target a completely different architecture (SLAT + FlexiCubes vs. O-Voxel).

### The HF Space uses a carefully controlled environment

The HuggingFace Space (`microsoft/TRELLIS.2`) runs on **ZeroGPU** (dynamically allocated A100s) with these critical differences from a typical Colab setup:

- **Pre-built CUDA wheels** for o_voxel, cumesh, flex_gemm, nvdiffrast, and nvdiffrec from `JeffreyXiang/Storages` (tag `Space_Wheels_251210`), compiled specifically for Python 3.10 / Linux x86_64 / CUDA 12.4
- **Pre-computed FlexGEMM autotune cache** (927KB `autotune_cache.json`) for A100, with `FLEX_GEMM_AUTOTUNE_CACHE_PATH` set
- **flash_attn_3 v3.0.0b1** (not flash_attn v2, which most local setups use)
- **Exact pinned versions**: PyTorch 2.6.0, Triton 3.2.0, trimesh 4.10.1, transformers 4.57.3

### Critical environment differences that cause failures

| Factor | HF Space | Typical Colab Build |
|--------|----------|-------------------|
| o_voxel | Pre-built wheel | Compiled from source (may differ) |
| FlexGEMM | Pre-built + autotune cache | Compiled from source, no cache → possible fallback to spconv |
| Sparse backend | FlexGEMM guaranteed | May silently fall back to spconv → **broken output** |
| flash_attn | v3 (3.0.0b1) | v2 (different attention kernels) |
| CUDA extensions | Known-good binaries | Compiled with potentially different flags |

The **single most likely cause** of the dust problem on Colab A100 is the sparse convolution backend. If FlexGEMM fails to initialize (missing autotune cache, Triton version mismatch, incorrect kernel selection), the pipeline silently falls back to spconv. Issue #99 documents that **spconv produces point-cloud/dust output instead of proper meshes** even when the rest of the pipeline runs without errors.

---

## Recommended action plan

The fastest path to clean GLB output on Colab A100 is to **replicate the exact HF Space environment**:

1. **Use the pre-built wheels** from `JeffreyXiang/Storages` instead of compiling from source. Install with `pip install <wheel_url>` for o_voxel, cumesh, flex_gemm, nvdiffrast, and flash_attn_3.
2. **Copy the FlexGEMM autotune cache** from the HF Space repository and set `FLEX_GEMM_AUTOTUNE_CACHE_PATH` before importing trellis2.
3. **Verify FlexGEMM is active**: After pipeline initialization, confirm that FlexGEMM (not spconv) is being used for sparse convolutions. Print import status of both packages.
4. **Check `intersected` tensor health**: If `intersected.any(dim=1).sum()` is much less than `coords.shape[0]`, the upstream VAE decoder is producing corrupted shape data—fix the sparse backend first.
5. **If the hashmap is the sole culprit**: Implement a pure-Python dual contouring fallback using dict-based neighbor lookup on `coords`/`dual_vertices`/`intersected` to bypass the CUDA hashmap entirely. This will be slow (~minutes vs. ~100ms) but will confirm the diagnosis and produce a correct mesh.
6. **For immediate texture needs**: Use `F.grid_sample` to extract per-vertex colors from `attrs` on your marching-cubes mesh, bypassing the broken `to_glb()` pipeline entirely.