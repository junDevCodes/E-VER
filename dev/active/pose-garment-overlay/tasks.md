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

## Completed (Session 35)
- [x] RSWT Phase 2: libigl + robust_laplacian + biharmonic inpainting
- [x] PyMeshLab cleanup (272K→117K, debris 제거)
- [x] fast_simplification proxy decimate (117K→21K, 50K faces)
- [x] RSWT Stage 1: trimesh closest-point-on-surface + 법선필터(75°)
- [x] RSWT Stage 2: biharmonic inpainting (t=0.03, ~1.5초)
- [x] Proxy→cleaned mesh 바리센트릭 전송 + BFS zero-fill
- [x] Spike artifact 해결: cleaned mesh(117K)로 export, debris 제거
- [x] 팔 각도 자동 매칭: sleeve→body 역회전 (bind pose application)
- [x] 범용 Y 정렬: upper-body-only overlap 1D search
- [x] pip 복구 + igl, robust_laplacian, fast_simplification, rtree 설치
- [x] Viewer v3: GLB 선택 드롭다운 (RSWT vs VNORPROJ)
- [x] 5개 리서치(research/) + 5개 리서치(armResearch/) 정독

## Next: 의류 핏 & 품질 개선
- [ ] 옷 크기/두께 부족 (뒤에서 보면 아바타 노출) → TRELLIS2 생성 한계 or 스케일 보정
- [ ] Armpit tearing 추가 개선 (파트 마스킹: sleeve→arm, torso→spine)
- [ ] 다양한 의류 형태 테스트 (티셔츠, 자켓 등)
- [ ] DQS custom shader (Three.js, optional)
- [ ] Hood collapse 개선 (neck/head weight 분리)
