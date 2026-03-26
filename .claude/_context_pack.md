# Context Pack

**Active Recipe**: `unirig`
**Generated**: auto

## Recipe Docs

### plan.md

```
# UniRig: Automatic 3D Mesh Rigging (condacolab redesign)

## Goal
Colab notebook that takes a static textured GLB and outputs a rigged GLB
with humanoid skeleton + per-vertex skinning weights.

## Use Case
SAM 3D Objects / Trellis 2 output (clothed human figurine) -> UniRig -> rigged GLB
-> drive with webcam pose tracking.

## Scope
- Input: self-contained GLB (textures embedded, any pose)
- Output: rigged GLB with skins, JOINTS_0, WEIGHTS_0 (UV/texture preserved via merge)
- 3-step pipeline: skeleton prediction -> skinning weights -> merge

## Key Decision: condacolab isolation

Direct pip on Colab base Python 3.12 FAILED:
- spconv-cu126 pip installs but import triggers cumm JIT build failure
  (missing tensorview/pybind_utils.h headers)
- Same error on both Colab 2026.01 (torch 2.9/cu126) and 2026.04 (torch 2.10/cu128)
- UniRig GitHub issue #69 confirms: no fix, maintainers have not responded
- trellis2-work hit identical issue and solved it with condacolab

Solution: condacolab isolated conda environment (proven pattern from trellis2)

## Runtime Spec

| Item | Value | Reason |
|------|-------|--------|
| Colab runtime | **2025.07** | condacolab fails on Python 3.12 (2026.01) |
| GPU | **A100** | sm_80, cu124 native, upstream aligned |
| condacolab | 0.1.x branch | PREFIX=/usr/local, kernel restart |
| Python (conda) | 3.11 | UniRig requirement, bpy cp311 wheels exist |
| torch | 2.6.0+cu124 | spconv-cu124 wheel exists for this combo |
| spconv | spconv-cu124 | PyPI wheel, no JIT build needed |
| numpy | 1.26.4 | UniRig pin, safe in conda isolation |
| bpy | 4.2.0 | cp311 wheel likely available |
| flash-attn | SDPA shim | Build-free, torch native SDPA |

## Approach
1. Cell A: GPU check (A100 required)
2. Cell B: condacolab install -> kernel restart
3. Cell C: Verify conda + install torch 2.6.0+cu124 + spconv-cu124
4. Cell D: Clone UniRig + install deps (bpy, PyG, flash-attn shim, numpy 1.26.4)
5. Cell E: Download HuggingFace checkpoints
6. Cell F: Upload GLB + 3-step pipeline (skeleton -> skin -> merge)
7. Cell G: Verify rigged GLB + download
8. Cell H: Gradio endpoint
```

### context.md

```
# Context: UniRig Auto-Rigging (condacolab)

## Architecture
```
Input GLB (textured, static, self-contained)
  -> extract.sh: bpy loads GLB, samples 65K surface points (REQUIRES bpy)
  -> Stage 1: Skeleton (OPT-125M + Skeleton Tree Tokenization)
  -> Stage 2: Skinning (Point Transformer V3 + Bone-Point Cross Attention)
     PTv3 uses spconv SparseUNet internally (REQUIRES spconv)
  -> Stage 3: Merge (bpy: skin.fbx + original.glb -> rigged.glb)
```

## Why condacolab is Required

### Direct pip on Colab base FAILED (both 2026.01 and 2026.04)
| Attempt | Error | Root Cause |
|---------|-------|------------|
| spconv-cu126 import | cumm JIT build: `tensorview/pybind_utils.h not found` | cumm wheel lacks prebuilt .so, JIT compile fails |
| spconv-cu124 fallback | Same cumm JIT error | cumm version is global, same broken build |
| cumm-cu126 preinstall | Already installed (0.7.11), still JIT fails | cumm __init__.py ALWAYS tries JIT build |

**UniRig GitHub #69**: "Can we get rid of spconv?" — no maintainer response.
**trellis2-work**: Hit identical issue, solved with condacolab.

### condacolab Strategy (from trellis2 proven pattern)
- **condacolab 0.1.x**: Miniforge at `/usr/local`, wrapper replaces system Python
- **Runtime 2025.07**: Python 3.11 required (condacolab fails on 3.12)
- **A100 GPU**: sm_80, cu124 native (spconv-cu124 wheel exists)
- **Kernel restart**: Required after condacolab.install()
- **`_UNIRIG_PYTHON` env var**: Store verified conda Python path for subprocess

## Dependency Matrix (conda env)

| Package | Version | Source | Notes |
|---------|---------|--------|-------|
| python | 3.11 | conda | UniRig requirement |
| torch | 2.6.0+cu124 | pip (pytorch index) | A100 native |
| torchvision | 0.21.0+cu124 | pip (pytorch index) | |
| spconv-cu124 | latest | pip | PyPI wheel, NO JIT |
| numpy | 1.26.4 | pip | UniRig pin, isolated |
| bpy | 4.2.0 | pip | cp311 wheel |
| flash-attn | SDPA shim | in-notebook code | Build-free |
| torch_scatter | latest | PyG wheels | torch 2.6.0+cu124 |
| torch_cluster | latest | PyG wheels | torch 2.6.0+cu124 |
| transformers | 4.51.3 | pip | UniRig pin, isolated |
| open3d | latest | pip | |
| trimesh | latest | pip | |
| einops | latest | pip | |
| omegaconf | latest | pip | |
| timm | latest | pip | |

## bpy Strategy
- `pip install bpy==4.2.0` in conda env (Python 3.11 -> cp311 wheel likely exists)
- bpy is HARD REQUIREMENT: extract.py imports bpy at top level
- No Blender portable fallback (extract.py needs torch+spconv in same process)

## flash-attn Strategy
- DO NOT attempt to build flash-attn (fails on Colab)
- SDPA monkey-patch: inject fake flash_attn module -> torch.nn.functional.scaled_dot_product_attention
- Same pattern as trellis2's xformers shim
... (39 more lines)

```

### tasks.md

```
# Tasks: UniRig Auto-Rigging (condacolab redesign)

## v1 (direct pip) — FAILED
- [x] Research UniRig architecture, dependencies, API
- [x] Cross-reference 5 auto-rigging research documents
- [x] Create recipe + SSOT docs + notebook (direct pip approach)
- [x] Review round 1-3: bpy, flash-attn, GLB-only, fail-fast
- [x] Test on Colab 2026.01: spconv FAILED (cumm JIT build error)
- [x] Test on Colab 2025.07: spconv FAILED (same cumm error)
- [x] Root cause: cumm __init__.py always JIT builds, headers missing
- [x] Decision: condacolab isolation required (same as trellis2)

## v2 (condacolab) — CURRENT
- [x] Read trellis2 context.md for condacolab patterns/pitfalls
- [x] Plan condacolab redesign (6 phases)
- [x] Update recipe docs (plan, context, tasks)
- [x] Phase 2: Notebook Cell A-B (GPU check + condacolab install)
- [x] Phase 3: Notebook Cell C (conda verify + torch + spconv)
- [x] Phase 4: Notebook Cell D-E (UniRig clone + deps + checkpoints)
- [x] Phase 5: Notebook Cell F-H (pipeline + verify + Gradio)
- [x] Phase 6: Commit + push
- [x] Audit notebook against upstream UniRig launch scripts and flash-attn imports
- [x] Patch notebook for `_UNIRIG_PYTHON` propagation, fail-fast verification, and Cell G import safety
- [x] Sync recipe metadata and notebook manifest with condacolab v2 notebook
- [x] Harden flash-attn shim against stale `flash_attn.py` shadowing in site-packages
- [x] Patch skeleton model config to avoid Hugging Face `flash_attention_2` metadata check
- [x] Test on Colab 2025.07 + A100: spconv import
- [x] Test on Colab 2025.07 + A100: bpy import
- [x] Test on Colab 2025.07 + A100: full pipeline end-to-end (139s, 52 joints, textures preserved)
- [x] Test skinning quality on clothed humanoid mesh (decimated_clothing_v4.glb → 58MB rigged GLB, 6/6 PASS)
- [x] Fix flash_attn .dist-info metadata for importlib.metadata
- [x] Fix torch 2.6 weights_only: add_safe_globals([Box]) for skin checkpoint
- [x] Fix MHA shim: Wq/Wkv/out_proj parameter names matching checkpoint
- [x] Fix config patch idempotency (flash_attention_2 → eager)
- [x] Weight sync for co-located vertices (anti-fragmentation)
- [x] Rigging demo page (Three.js, Korean joint labels, UniRig bone mapping)
- [x] Rigging quality research (5-source synthesis: PSD, DDM, weight smoothing, RSWT)
- [x] Alpha masking for clothing-only visibility (threshold tuning needed)
- [x] Vertex welding with UV preservation (current decimation breaks UV)
- [x] Webcam sync integration (MediaPipe → 52-joint bone mapping)
- [ ] clothing_mask_v3 버그: 머리 세모 안 잡힘 (skeleton joint 위치 기반으로 변경)
- [ ] clothing_mask_v3 버그: 팔 파편 (SegFormer skin label 2x hide 가중치)
- [ ] clothing_mask_v3 성능: voting 루프 numpy vectorize
- [ ] vton_demo: restDir GLB에서 실제 추출 (A/T-pose 오프셋 보정)
- [ ] 팀 코드 (humanParsing) 통합 테스트
```

## Uncommitted Changes (IN PROGRESS)

```
M .claude/CLAUDE.md
 M .claude/_context_pack.md
 M outputs/notebooks/unirig.ipynb
?? .cache_unirig/
?? compositResearch/
?? recipes/sam3d-body-avatar/avatar_static.glb
?? research/codex.txt
```

Changed files:
```
.claude/CLAUDE.md              | 14 +++++++++-----
 .claude/_context_pack.md       | 14 +++++++++-----
 outputs/notebooks/unirig.ipynb |  8 ++++++++
 3 files changed, 26 insertions(+), 10 deletions(-)
```

## Resume State (from /fresh-start)

## Uncommitted Changes
- `scripts/postprocess_rigged.py` — UV V축 flipud 추가 (alpha mask 방향 수정)
- `.claude/CLAUDE.md`, `_context_pack.md` — 자동 생성 파일, 내용 변경 없음

## Current Work
**VTON 웹캠 데모 Phase 1 수정 완료, Phase 2 대기 중**

### 완료된 것
- UniRig Colab 파이프라인 전체 검증 (flash_attn shim, MHA, Box, 139초 E2E)
- 리깅 데모 페이지 (Three.js, 한글 관절 라벨, UniRig 52-bone 매핑)
- Weight sync (co-located vertex, 파편화 방지)
- 투명화 v3 (multi-view SegFormer + vertex projection, 97% coverage, 47초)
- VTON 데모 Phase 1 (GLB visibility fix, X mirror, landmark 시각화)
- MHR 126→UniRig 52 스켈레톤 매핑 테이블

### 검수 결과 (미수정 버그)
Phase 2에서 수정할 항목:
1. clothing_mask_v3.py: 머리 세모 안 잡힘 → skeleton joint 위치 기반으로 변경
2. clothing_mask_v3.py: 팔 파편 → SegFormer skin label에 2x hide 가중치
3. clothing_mask_v3.py: voting 루프 vectorize (960K×16 Python loop 느림)
4. vton_demo.html: restDir 하드코딩 → GLB에서 실제 추출 또는 A/T-pose 오프셋

## Next Steps
1. Phase 2: clothing_mask_v3.py 버그 수정 (머리/팔/성능)
2. VTON 데모: restDir GLB 추출 + 웹캠 실제 테스트
3. 팀 코드 (humanParsing repo) 통합 테스트

## Key Files
- scripts/vton_demo.html — VTON 웹캠 데모
- scripts/clothing_mask_v3.py — 투명화 v3 (multi-view SegFormer)
- scripts/postprocess_rigged.py — Weight sync 후처리
- scripts/skeleton_mapping.json — MHR↔UniRig 매핑
- scripts/rigging_demo.html — 리깅 테스트 데모

## Notes
- 브랜치: prototype/sam3Dbody
- 팀 웹캠 코드: C:\Users\SSAFY\Desktop\gitlab\humanParsing\S14P21M104\ever\frontend\lib\ar\
- Trellis 메쉬 83% duplicate vertex (per-face UV) — weight 수정 시 co-located sync 필수
- pyrender headless 서버: http://localhost:9090/
