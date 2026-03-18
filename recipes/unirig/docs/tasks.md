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
- [ ] Phase 2: Notebook Cell A-B (GPU check + condacolab install)
- [ ] Phase 3: Notebook Cell C (conda verify + torch + spconv)
- [ ] Phase 4: Notebook Cell D-E (UniRig clone + deps + checkpoints)
- [ ] Phase 5: Notebook Cell F-H (pipeline + verify + Gradio)
- [ ] Phase 6: Commit + push
- [ ] Test on Colab 2025.07 + A100: spconv import
- [ ] Test on Colab 2025.07 + A100: bpy import
- [ ] Test on Colab 2025.07 + A100: full pipeline end-to-end
- [ ] Test skinning quality on clothed humanoid mesh
