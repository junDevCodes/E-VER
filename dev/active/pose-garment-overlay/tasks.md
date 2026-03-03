# Tasks: Pose-Garment Overlay

## Completed
- [x] Mock Video 모드 구현 (useWebcam mockVideoSrc, arStore, UI 토글)
- [x] Mock Video ref null 버그 수정 (error early return → overlay 변경)

## Phase 1: Audit & Baseline Measurement
- [ ] Run app on RTX 4070 Super, record baseline FPS (capture, render, pose)
- [ ] Test current GarmentOverlay2D tracking quality -- note drift, jitter, scaling issues
- [ ] Test current GarmentMesh3D deformation quality -- note mesh artifacts
- [ ] Document current EMA parameters and their observed effect
- [ ] Screenshot/record overlay accuracy at rest, during slow movement, during fast movement

## Phase 2: Improve 2D Pose-Garment Alignment
- [ ] Review and tune scaling multipliers in `GarmentOverlay2D.tsx` (width=1.4, height=1.25)
- [ ] Add z-depth based perspective scaling (closer shoulder = larger side)
- [ ] Tune EMA alpha (test 0.3, 0.5, 0.7, 0.8) -- find best jitter/lag balance
- [ ] Improve fallback behavior when landmarks drop below visibility threshold
- [ ] Test with different garment images (t-shirt, jacket, long-sleeve)
- [ ] Verify render FPS stays >=30fps after changes

## Phase 3: Improve 3D Deformable Mesh
- [ ] Review `torsoMesh.ts` grid resolution (12x16) -- test if higher helps quality
- [ ] Tune curvature parameter (0.12) for natural body shape
- [ ] Tune cloth_offset (0.06) to prevent z-fighting across camera distances
- [ ] Improve vertex interpolation at mesh edges (check for stretching)
- [ ] Test with different body sizes and poses (arms up, turned, leaning)
- [ ] Verify render FPS stays >=30fps after changes

## Phase 4: Edge Cases & Robustness
- [ ] Handle partial body visibility (one shoulder off-screen)
- [ ] Handle pose loss / re-acquisition (smooth transition, no snapping)
- [ ] Test rapid movement -- ensure overlay tracks without excessive delay
- [ ] Test with different lighting conditions (affects pose estimation)
- [ ] Handle garment aspect ratio variations gracefully
- [ ] Verify debug overlay shows accurate metrics (poseMs, boneMs)

## Phase 5: Verification
- [ ] Run full FPS test on RTX 4070 Super -- all metrics >= targets
- [ ] Visual quality check -- overlay alignment in various poses
- [ ] Run `npm run lint` -- no errors
- [ ] Run `npm run build` -- clean build
- [ ] Update MEMORY.md with tuned parameters and findings

## Next Step
사용자가 "실제 기능 구현"을 요청 — 프론트엔드 오버레이 튜닝이 아닌, 실제 VTON 추론 파이프라인(백엔드 모델 연동) 구현이 필요할 수 있음. 사용자에게 확인 필요.
