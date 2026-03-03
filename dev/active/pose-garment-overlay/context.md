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

## Recent Changes
```
 .gitignore                                  |   1 +
 apps/web/src/App.tsx                        |  11 +-
 apps/web/src/components/TryOnView.tsx       |  46 +++++----
 apps/web/src/components/TryOnViewLegacy.tsx |  39 +++----
 apps/web/src/hooks/useWebcam.ts             |  56 +++++++++-
 apps/web/src/stores/arStore.ts              |   4 +
```
