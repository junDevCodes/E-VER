# Context: Pose-Garment Overlay

## Current State
- MediaPipe PoseLandmarker is integrated (`usePoseEstimation.ts`) with GPU delegate, 33 landmarks, EMA smoothing (alpha=0.7)
- Two overlay modes exist:
  - **2D Legacy** (`TryOnViewLegacy.tsx`): Fixed center placement, no pose tracking
  - **3D AR** (`TryOnView.tsx` + `ARScene`): Pose-driven overlay via `GarmentOverlay2D` and `GarmentMesh3D`
- `GarmentOverlay2D.tsx`: 4-point anchor (shoulders 11/12 + hips 23/24), EMA alpha=0.5, visibility threshold=0.3
- `GarmentMesh3D.tsx`: 12x16 subdivided quad, bilinear interpolation, curvature=0.12
- Coordinate transform: `landmarkToWorld()` with AR_FOV=50deg, mirror-X for selfie view
- Test hardware: **RTX 4050 Laptop** (WSL2)
- **Mock Video 모드 추가 완료**: 웹캠 없는 PC에서 `video.mp4`로 테스트 가능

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

### Backend - 3D Pipeline
| File | Purpose |
|------|---------|
| `services/inference/preprocess_garment.py` | rembg + LAB logo mask + cv2 inpaint |
| `services/inference/test_hunyuan3d.py` | 2D -> 3D mesh (Hunyuan3D-2mini-Turbo) |
| `services/inference/test_tier2_texture.py` | StableMaterials LCM PBR generation |
| `services/inference/test_composite_texture.py` | PBR base + logo front-projection |
| `services/inference/blender_rig.py` | Blender headless bone heat rigging |
| `services/inference/analyze_mesh.py` | Mesh vertex distribution analysis |
| `services/inference/garment_converter/auto_rigger.py` | Python-only rigging (ABANDONED, Blender 대체) |
| `services/inference/garment_converter/glb_exporter.py` | GLB export with skinning |

### Test Files
| File | Purpose |
|------|---------|
| `services/inference/test_output/render/test_bone_viewer.html` | Three.js bone rotation tester |
| `services/inference/test_output/render/rigged_garment_blender.glb` | Blender-rigged output |
| `services/inference/test_output/render/composite_cloth.glb` | Source mesh (134K verts) |

## Dependencies
- `@mediapipe/tasks-vision` ^0.10.32 -- Pose estimation
- `@react-three/fiber` ^9.5.0 -- React Three.js bindings
- `@react-three/drei` ^10.7.7 -- Three.js helpers
- `three` ^0.183.2 -- 3D rendering
- `kalidokit` ^1.1.5 -- Pose-to-bone conversion
- `zustand` ^5.0.11 -- State management
- Blender 3.0.1 (WSL2) -- Headless rigging
- Hunyuan3D-2mini-Turbo -- 3D mesh generation
- StableMaterials -- PBR texture generation

## Session 13: Blender Bone Heat Rigging (2026-03-05)

### 리깅 파이프라인 구축 완료
1. **Blender bpy headless** 방식 채택 (리서치 결과 최적)
2. `blender_rig.py` 스크립트 작성:
   - GLB import → remove_doubles(0.002) → decimate 20K
   - 18-bone VRM armature (절대 좌표)
   - bone heat automatic weights
   - Export rigged GLB

### 해결한 문제들
- **bone heat 실패**: 3,443개 disconnected components → remove_doubles로 134K→98K verts로 연결 → bone heat 성공
- **Blender edit_bones 버그**: OBJECT mode에서 edit_bones 접근 시 0 반환 → 명시적 모드 관리
- **뼈 위치 부정확**: 정규화 스케일링으로 인한 오차 → analyze_mesh.py로 실제 소매 중심선 측정 → BONES_ABSOLUTE 절대 좌표로 전환

### 소매 중심선 분석 결과 (Blender Z-up 좌표)
```
Left sleeve (X < -0.3):
  Z [0.24, 0.41]: center (-0.393, 0.075, 0.305) — shoulder
  Z [0.06, 0.24]: center (-0.456, 0.058, 0.140) — upper arm
  Z [-0.12, 0.06]: center (-0.507, 0.029, -0.031) — mid arm
  Z [-0.29, -0.12]: center (-0.535, 0.007, -0.205) — elbow
  Z [-0.47, -0.29]: center (-0.568, -0.012, -0.379) — forearm
  Z [-0.64, -0.47]: center (-0.574, -0.051, -0.554) — lower forearm
  Z [-0.82, -0.64]: center (-0.554, -0.068, -0.731) — wrist
  Z [-1.00, -0.82]: center (-0.523, -0.086, -0.892) — cuff
```

### 현재 상태
- Bone heat 성공: 41K weighted assignments, 모든 18개 뼈에 가중치 배정
- 소매 뼈가 실제 소매 안으로 배치됨
- 남은 이슈: 팔-몸통 경계에서 약간의 연결감 (arms-down pose의 구조적 한계)

### 방향 전환 결정
- **Flux2 4B Klein**으로 의류 사진 → T-pose 변환 후 3D 생성하면 리깅 문제 근본 해결
- 사용자가 Flux 직접 테스트 완료, 품질 충분하다고 확인
- Flux T-pose 변환은 별도 레포에서 구성 (다른 에이전트에 프롬프트 제공 완료)

## Environment Notes
- GPU: **RTX 4050 Laptop** (6GB VRAM, WSL2)
- Blender: 3.0.1 headless in WSL2
- Browser: Chrome (WebGPU/WebGL2)
- MediaPipe runs on GPU delegate (WASM + WebGL)
- Frontend dev server: `npm run dev` (port 5173)
- Bone viewer: `python -m http.server 8888` in test_output/render/
