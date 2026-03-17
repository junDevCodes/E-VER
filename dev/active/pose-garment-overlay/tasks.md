# Tasks: Weight Transfer Pipeline

## Completed (Session 33)
- [x] Deep research 3개 병렬: pose mismatch, Blender bind pose, reverse approach
- [x] weight_transfer.py v5: avatar-native (126-joint, no VRM)
- [x] Avatar GLB 좌표계 완전 분석
- [x] Static mesh 테스트: scene root 배치 성공

## Completed (Session 34)
- [x] Python KDTree weight transfer (100% coverage, but tearing)
- [x] Blender headless weight extraction (VNORPROJ → npz, NO re-export)
- [x] Bone name mapping 검증 (NPZ 126 = avatar 126 exact match)
- [x] blender_inject.py: NPZ → original geometry → GLB
- [x] Voxel skeleton sleeve detection (detect_sleeves.py)
- [x] Sleeve angle 자동 감지: 29.2° (body 40.7°, delta 11.5°)
- [x] Blender arm matching: ±11.5° FK rotation before Data Transfer
- [x] Viewer v2: SkinnedMesh + bone sliders
- [x] Y +0.12m shoulder align shift
- [x] 10개 외부 리서치 정독 + 분석 (research/ + armResearch/)
- [x] Blender Z-up → Y-up 좌표 변환 (옷 geometry)

## In Progress: Weight Quality 개선
- [ ] RSWT Phase 2 구현 (libigl cotmatrix + biharmonic inpainting)
- [ ] PyMeshLab 전처리 (non-manifold repair, decimate to proxy)
- [ ] Proxy 25K에서 solve → 272K 바리센트릭 전송
- [ ] implicit biharmonic diffusion (t=0.02~0.05) 테스트

## Next: 미세 조정
- [ ] Drop-shoulder 비율 보정 (hoodie 어깨 ↔ body 어깨)
- [ ] Armpit/hood/waist corrective blend
- [ ] Bone slider tearing 추가 개선
- [ ] 다양한 의류 형태 테스트 (티셔츠, 자켓 등)
- [ ] DQS custom shader (Three.js, optional)
