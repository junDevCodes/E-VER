# Context: Pose-Garment Overlay

## Current State
- MediaPipe PoseLandmarker is integrated (`usePoseEstimation.ts`) with GPU delegate, 33 landmarks, EMA smoothing (alpha=0.7)
- Two overlay modes exist:
  - **2D Legacy** (`TryOnViewLegacy.tsx`): Fixed center placement, no pose tracking
  - **3D AR** (`TryOnView.tsx` + `ARScene`): Pose-driven overlay via `GarmentOverlay2D` and `GarmentMesh3D`
- `GarmentOverlay2D.tsx`: 4-point anchor (shoulders 11/12 + hips 23/24), EMA alpha=0.5, visibility threshold=0.3
- `GarmentMesh3D.tsx`: 12x16 subdivided quad, bilinear interpolation, curvature=0.12
- Coordinate transform: `landmarkToWorld()` with AR_FOV=50deg, mirror-X for selfie view
- Test hardware: **RTX 4070 Super**
- **Mock Video 모드 추가 완료**: 웹캠 없는 PC에서 `video.mp4`로 테스트 가능

## Recent Work: Mock Video Mode
- `useWebcam.ts`에 `mockVideoSrc` 옵션 추가 (video file ↔ webcam 전환)
- `arStore.ts`에 `mockVideo` 상태 + `toggleMockVideo` 액션 추가
- `TryOnView.tsx` / `TryOnViewLegacy.tsx` — error 시에도 `<video>` 항상 렌더 (ref 안정성)
- `App.tsx`에 "Mock Video" 체크박스 UI 추가
- `apps/web/public/mock-video.mp4` 정적 서빙 (.gitignore에 추가)
- 버그 수정: error early return → video ref null 문제 → overlay로 변경

## Key Files

### Frontend - Core Pipeline
| File | Purpose |
|------|---------|
| `apps/web/src/components/TryOnView.tsx` | Main 3D render view, ARScene integration |
| `apps/web/src/components/TryOnViewLegacy.tsx` | 2D canvas overlay (no pose) |
| `apps/web/src/components/ar/ARScene.tsx` | Three.js scene setup |
| `apps/web/src/components/ar/GarmentOverlay2D.tsx` | Pose-driven 2D garment positioning in 3D space |
| `apps/web/src/components/ar/GarmentMesh3D.tsx` | Deformable 3D mesh garment |
| `apps/web/src/components/ar/PoseDriver.tsx` | Runs MediaPipe, updates pose ref |

### Frontend - Utilities
| File | Purpose |
|------|---------|
| `apps/web/src/hooks/usePoseEstimation.ts` | MediaPipe PoseLandmarker setup + EMA smoothing |
| `apps/web/src/hooks/useWebcam.ts` | Webcam / mock video source hook |
| `apps/web/src/lib/coordinateTransform.ts` | Landmark -> Three.js world coords |
| `apps/web/src/lib/torsoMesh.ts` | Subdivided quad mesh geometry creation |
| `apps/web/src/lib/emaFilter.ts` | Exponential Moving Average filter |
| `apps/web/src/lib/boneMap.ts` | Kalidokit pose -> VRM bone mapping |

### Frontend - State & Types
| File | Purpose |
|------|---------|
| `apps/web/src/stores/arStore.ts` | Zustand store (renderMode, garment, debug flags, mockVideo) |
| `apps/web/src/types.ts` | VtonProcessor, FrameStats, VRMBoneName |

### Backend (reference only)
| File | Purpose |
|------|---------|
| `services/inference/vton_adapter.py` | Mock frame processor (future real model) |

## Dependencies
- `@mediapipe/tasks-vision` ^0.10.32 -- Pose estimation
- `@react-three/fiber` ^9.5.0 -- React Three.js bindings
- `@react-three/drei` ^10.7.7 -- Three.js helpers
- `three` ^0.183.2 -- 3D rendering
- `kalidokit` ^1.1.5 -- Pose-to-bone conversion
- `zustand` ^5.0.11 -- State management

## Environment Notes
- GPU: **RTX 4070 Super** (CUDA, ~12GB VRAM)
- Browser: Chrome (WebGPU/WebGL2)
- MediaPipe runs on GPU delegate (WASM + WebGL)
- Webcam: 640x480 default resolution
- Target: 30fps render, pose estimation per-frame
- Frontend dev server: `npm run dev` (port 5173)

## Session 8: D2C Module Test (RTX 4050 Laptop)

### Environment
- **Hardware**: RTX 4050 Laptop GPU, WSL2 Ubuntu 22.04
- **Python**: 3.10 venv at `services/inference/.venv`
- **PyTorch**: 2.7.1+cu118, CUDA available

### Key Finding: D2C Input Format
- **D2C expects white silhouette on black background** (binary mask, e.g. `dress.png` = 512x512, 2 unique values: 0 and 255)
- **Real photos (cloth.jpg) produce the same mesh as the sample dress** (chamfer=0.024 ≈ identical)
- **Proper alpha-based silhouette mask produces a different mesh** (chamfer=0.075 from dress)

### rembg Mask Preprocessing Fix
- **Problem**: `converter.py` did `rgba.convert("RGB")` — transparent pixels become black, black garments merge with background
- **Fix**: Extract alpha channel from rembg RGBA output → threshold to binary mask → white silhouette on black background
- **Tested with**: `u2net` model (general bg removal); config uses `u2net_cloth_seg`
- **File modified**: `services/inference/garment_converter/converter.py` lines 251-275

### Benchmark (RTX 4050, cloth_mask_v2.png)
| Step | Time | % |
|------|------|---|
| Load checkpoint | 5.2s | 2% |
| StyleGAN2 patch | 3.6s | 1% |
| Model init | 3.6s | 1% |
| Preprocess | 37s | 14% |
| Encode latent | 1.0s | 0.4% |
| Mesh N=128 | 72s | 26% |
| Mesh N=256 | 125s | 45% |
| Open3D smooth | 23s | 8% |
| **Total** | **~270s** | |

### Mesh Quality Notes
- Mesh output IS different with proper mask but shape accuracy is limited
- D2C was trained primarily on dresses/skirts — hoodie shapes may not be well-represented
- dress_shape.npy (10D body shape vector) is used for all garments

### Test Scripts Created
- `services/inference/test_d2c_standalone.py` — 8-step standalone test
- `services/inference/test_d2c_bench.py` — benchmark with per-step timing
- `services/inference/create_mask.py` — alpha-based silhouette mask creation
- `services/inference/compare_meshes.py` / `compare_final.py` — mesh comparison utilities

## Session 9: Hunyuan3D-2 + Texture Pipeline (RTX 4050 Laptop)

### D2C 최종 결론
- D2C는 T-pose 실루엣 마스크로 학습됨 (W/H≈1.9, 팔 포함)
- 일반 사진 front-view 실루엣(W/H≈1.0)과 형식 불일치 → 후디를 넣어도 치마 형상 출력
- **D2C는 현재 파이프라인에 부적합 → Hunyuan3D-2mini-Turbo로 대체**

### Hunyuan3D-2mini-Turbo (3D 메시 생성)
- **용도**: 2D 이미지 → 3D shape-only 메시 (텍스처 없음)
- **추론**: 43.7초 (diffusion 5 steps ~3s + volume decoding ~35s)
- **VRAM**: 4.14 GB peak (RTX 4050 6GB OK)
- **출력**: 261K verts, 522K faces, W/H=0.887 (후디 형상 정확!)
- **모델**: `tencent/Hunyuan3D-2mini` + `hunyuan3d-dit-v2-mini-turbo` subfolder
- **설치**: `vendor/hunyuan3d-2` (pip install -e .), `hy3dgen==2.0.2`
- **캐시**: `~/.cache/huggingface/hub/models--tencent--Hunyuan3D-2mini/` (~5GB)

### Fabric Diffusion 텍스처 테스트
- Hunyuan3D 메시 + Fabric Diffusion(InstructPix2Pix) 결합 테스트
- **추론**: 8.2초 (20 steps), VRAM 2.74 GB
- **문제**: 로고/프린트가 반복 패턴으로 변환됨, 반짝거리는 질감
- **결론**: 범용 텍스처 적용 방식으로 전환 필요

### Tier 1: CLIP + ambientCG PBR 텍스처
- **FashionCLIP** (ViT-B/32) zero-shot 소재 분류 → fleece (7.8%)
- **ambientCG** CC0 PBR 라이브러리에서 Fabric041 (fleece) 다운로드
- **색상 추출**: rembg로 옷 영역 분리 → K-means → RGB(15,15,12) 검정
- **색조 변환**: HSV color shift로 PBR diffuse에 적용
- **결과**: `tier1_cloth_fleece.glb` (7.3 MB), roughness 0.84
- **속도**: 분류 <1초, VRAM <1GB

### Tier 2: StableMaterials LCM PBR 생성
- **프롬프트**: "fleece sweatshirt fabric texture, soft brushed surface, matte"
- **추론**: 9.6초 (LCM 4 steps), VRAM 3.52 GB peak
- **출력**: 512x512 PBR 5종 (basecolor, normal, roughness, height, metallic)
- **결과**: `tier2_cloth_fleece.glb` (6.0 MB), roughness 0.80
- **모델**: `gvecchio/StableMaterials` + `unet_lcm` subfolder

### 공통 메시 후처리
- xatlas UV unwrapping (자동)
- fast-simplification: 522K → 200K faces
- Open3D Laplacian smoothing (3 iterations, lambda=0.5)
- PBR Material: metallicFactor=0.0, roughnessFactor=0.80-0.95

### 검증된 모델 기술 스펙 요약
| 모델 | 용도 | 추론 시간 | VRAM | 비고 |
|------|------|----------|------|------|
| Hunyuan3D-2mini-Turbo | 2D→3D mesh | 43.7s | 4.14GB | shape-only |
| Fabric Diffusion | 사진→텍스처 | 8.2s | 2.74GB | 로고 문제 |
| CLIP+ambientCG (Tier1) | 소재분류+PBR | <1s | <1GB | 빠르고 안정 |
| StableMaterials (Tier2) | AI PBR 생성 | 9.6s | 3.52GB | 고품질 |

### 새로 생성된 파일
```
services/inference/test_hunyuan3d.py          — Hunyuan3D 단독 테스트
services/inference/test_hunyuan3d_fabric.py   — Hunyuan3D + Fabric Diffusion
services/inference/test_tier1_texture.py      — CLIP + ambientCG 텍스처
services/inference/test_tier2_texture.py      — StableMaterials PBR 생성
services/inference/test_d2c_multitype.py      — D2C 다중 소재 테스트
services/inference/create_mask_v3.py          — 패딩/센터링 마스크
services/inference/compare_all.py             — 메시 비교 유틸
services/inference/.gitignore                 — test_output/, datasets/ 등 제외
```

## Recent Changes
```
 .gitignore                                  |   1 +
 apps/web/src/App.tsx                        |  11 +-
 apps/web/src/components/TryOnView.tsx       |  46 +++++----
 apps/web/src/components/TryOnViewLegacy.tsx |  39 +++----
 apps/web/src/hooks/useWebcam.ts             |  56 +++++++++-
 apps/web/src/stores/arStore.ts              |   4 +
 services/inference/garment_converter/converter.py | rembg alpha mask + padding fix
 services/inference/.gitignore               | new — exclude test_output, datasets, texture_library
 services/inference/test_hunyuan3d.py        | new — Hunyuan3D-2mini-Turbo test
 services/inference/test_hunyuan3d_fabric.py | new — Hunyuan3D + Fabric Diffusion
 services/inference/test_tier1_texture.py    | new — CLIP + ambientCG PBR
 services/inference/test_tier2_texture.py    | new — StableMaterials LCM
 services/inference/test_d2c_multitype.py    | new — D2C multi-type test
 services/inference/create_mask_v3.py        | new — padded mask creation
 services/inference/compare_all.py           | new — mesh comparison
```
