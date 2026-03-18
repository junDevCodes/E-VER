# Context: Weight Transfer Pipeline

## Current State (Session 34: 2026-03-17)

### 세션 34 핵심 진전

1. **Blender headless weight extraction (re-export 없이)**
   - blender_weights.py → garment_weights.npz (272K verts, 100% coverage, 3.6 bones/vert)
   - blender_inject.py: NPZ weights + 원본 geometry → GLB (mesh re-export 안 함 → bind pose 보존)
   - bone name 매핑: NPZ 126개 = avatar skin.joints 126개 **완벽 1:1 매칭** (리매핑 불필요)

2. **Voxel skeleton sleeve detection (detect_sleeves.py)**
   - trimesh voxelize → skimage.skeletonize → graph branch analysis
   - 결과: sleeve 29.2° below horizontal, body arm 40.7° → **delta 11.5° 자동 감지**
   - sleeve_detection.json으로 저장 → blender_weights.py가 읽어서 arm FK 적용

3. **Avatar arm matching in Blender**
   - blender_weights.py: sleeve_detection.json 읽기 → l_uparm/r_uparm ±11.5° 회전
   - matched pose에서 Data Transfer (VNORPROJ 74.3% + NEAREST fallback 100%)
   - pose clear → weight만 npz dump

4. **Viewer 개선**
   - vton_viewer.html v2: SkinnedMesh + bone sliders (l_uparm, r_uparm, spine, neck)
   - clothing을 scene root + identity bindMatrix로 배치 (body_world 아래 X)
   - Y +0.12m shift로 hoodie 어깨선 → body 어깨 높이 정렬

### 남은 문제들

1. **Drop-shoulder 비율 불일치**: hoodie 어깨 seam이 body shoulder보다 12cm 낮음. Y shift로 완화했지만 근본적으로 TRELLIS2 생성 비율이 avatar와 다름
2. **Armpit tearing 개선**: Blender VNORPROJ weights가 KDTree보다 훨씬 나음, 하지만 bone 크게 움직이면 여전히 약간 tearing
3. **Weight 품질 한계**: implicit biharmonic diffusion (RSWT Phase 2)로 추가 개선 가능

### 10가지 실패 교훈 (이번 세션)

| 시도 | 결과 | 교훈 |
|------|------|------|
| Python KDTree k=8 dist=0.15 | 39.8% confident, 심한 tearing | nearest vertex ≠ nearest surface |
| Region whitelist (hard) | 날카로운 경계 → tearing 악화 | 경계에서 blend 필요, hard cut X |
| Soft whitelist (0.1x) | 경계 완화 but 여전히 tearing | whitelist 자체가 문제 |
| Laplacian 8회 α=0.5 | 2cm 전이폭, 10cm 필요 | explicit smoothing은 √n 한계 |
| clothing under body_world + bodyBindMatrix | 위치 왜곡 | body_world scale=0.01이 clothing에도 적용 |
| align_clothing torso width 추정 | 5.5x scale 폭발 | percentile 기반 추정 불안정 |
| vertex inflation (body surface 밖으로 밀기) | 옷 폴리곤 찌그러짐 | mesh deformation = 기하 파괴 |
| PCA on whole clothing | sleeve/torso 구분 불가 | 분리 후 PCA만 유효 |
| arm span 기준 scale | 어깨 안 맞음 | drop-shoulder hoodie는 arm span ≠ shoulder |
| Python 정렬 vs Blender 정렬 불일치 | 어깨 위치 계속 안 맞음 | Blender 좌표 그대로 쓰는 게 정답 |

## Key Files

| File | Purpose |
|------|---------|
| `services/inference/weight_transfer.py` | v5: Python-only weight transfer (KDTree, arm matching, alignment) |
| `services/inference/blender_weights.py` | v2: Blender headless (arm matching + VNORPROJ + npz dump) |
| `services/inference/blender_inject.py` | NPZ weights → 원본 geometry → GLB (re-export 없이) |
| `services/inference/detect_sleeves.py` | Voxel skeleton sleeve direction detection |
| `services/inference/check_avatar.py` | Avatar GLB debug utility |
| `services/inference/test_output/render/vton_viewer.html` | Skinned viewer v2 (bone sliders) |
| `services/inference/test_output/render/rigged_avatar.glb` | 원본 아바타 (re-export 금지!) |
| `services/inference/test_output/render/garment_weights.npz` | Blender VNORPROJ weights |
| `services/inference/test_output/render/sleeve_detection.json` | Sleeve angle detection result |

## Session 35: RSWT Phase 2 완료

### 구현된 파이프라인 (`rswt_transfer.py`)
1. **PyMeshLab cleanup**: 272K→117K (non-manifold, duplicate, debris 제거)
2. **fast_simplification proxy**: 117K→21K (50K faces)
3. **Arm pose matching**: body arm verts → sleeve angle 회전 (RSWT 정확도 향상)
4. **RSWT Stage 1**: trimesh closest-point-on-surface + 법선 75° → confident 37%
5. **RSWT Stage 2**: robust_laplacian + biharmonic inpainting (t=0.03, 1.5초)
6. **Proxy→cleaned**: 바리센트릭 전송 + BFS zero-fill (zero-weight 0개 달성)
7. **Top-4 clamp**: noise floor 0.05 → renormalize
8. **Bind pose application**: clothing sleeve → body arm 역회전 (시각적 정렬)
9. **범용 Y 정렬**: upper-body-only overlap 1D search (모든 상의류 대응)
10. **Export**: cleaned 117K mesh + bind-posed verts → GLB

### 핵심 성과
- 스파이크 아티팩트 제거 (cleaned mesh export, debris 제거)
- 팔 각도 자동 매칭 (~18° delta 보정)
- 범용 정렬 로직 (hoodie/t-shirt/jacket 대응)
- pip 복구 → igl, robust_laplacian, rtree, fast_simplification 설치 성공

### 남은 문제
1. **옷 두께/크기 부족**: TRELLIS2 hoodie가 아바타보다 얇아 뒤에서 body 노출
   - 원인: TRELLIS2 생성 mesh 자체가 얇음 (Z extent 0.287 → scaled 0.374, body 0.395)
   - 옵션: Z 비균등 스케일 (의류 변형), 더 두꺼운 TRELLIS 프롬프트, mesh inflation
2. **Armpit tearing**: biharmonic으로 개선됐지만 일부 잔존
   - 파트 마스킹 (sleeve→arm, torso→spine) 추가하면 개선 예상
3. **Hood collapse**: 목/머리 weight 경쟁
