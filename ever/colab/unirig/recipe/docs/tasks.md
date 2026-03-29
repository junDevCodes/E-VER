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
- [x] Phase 5: Notebook Cell F-H (pipeline + verify + HTTP task API)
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
