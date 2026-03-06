# Pose-Garment Overlay

## Goal
Improve the real-time garment overlay so it tracks the user's body accurately using MediaPipe pose landmarks. The garment should scale, rotate, and position itself to match the user's torso in both 2D (canvas) and 3D (Three.js) modes, running at 30fps on an RTX 4070 Super.

## Approach

### Phase 1: Audit & Baseline
- Measure current overlay accuracy and FPS on RTX 4070 Super
- Identify gaps between existing pose-driven overlay (`GarmentOverlay2D`, `GarmentMesh3D`) and desired behavior
- Document landmark confidence thresholds and smoothing parameters

### Phase 2: Improve 2D Pose-Garment Alignment
- Enhance `GarmentOverlay2D.tsx` anchor-point system (currently 4-point: shoulders + hips)
- Tune scaling multipliers (currently 1.4x width, 1.25x height) for better fit
- Add perspective correction based on shoulder depth difference (z-axis)
- Improve EMA smoothing (current alpha=0.5) — test range 0.3-0.8 for jitter vs latency tradeoff

### Phase 3: Improve 3D Deformable Mesh
- Tune `torsoMesh.ts` parameters (12x16 grid, curvature=0.12, cloth_offset=0.06)
- Improve bilinear interpolation for natural draping
- Test body curvature depth effect with different body types
- Ensure z-fighting avoidance is robust

### Phase 4: Edge Cases & Robustness
- Handle partial visibility (e.g., one shoulder off-screen)
- Graceful fallback when pose confidence < threshold (0.3)
- Handle rapid movement without excessive lag
- Test with various garment aspect ratios (t-shirt, jacket, dress)

## Key Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Pose engine | MediaPipe PoseLandmarker (GPU) | Already integrated, runs on-device, good accuracy |
| Smoothing | EMA filter | Simple, low-latency, already in place |
| 3D mesh approach | Subdivided quad (torsoMesh) | Good balance of deformability and performance |
| Coordinate transform | landmarkToWorld() with 50deg FOV | Matches Three.js camera setup |
| Test GPU | RTX 4050 Laptop | User's dev hardware (WSL2) |
| 3D model research | Colab RTX PRO 6000 94GB | 사용자가 더 좋은 모델 리서치 중 |
| T-pose conversion | Flux2 4B Klein | 사용자가 직접 테스트 완료, 품질 OK |
| Mesh inflation | inflate_mesh.py (cosine profile) | Hunyuan3D 단일뷰 깊이 부족 보완 |
| Teammate pose tracking | humanParsing/webcam-baseline | MediaPipe + BodyScale API |

### Phase 5 (추가): T-pose 3D Pipeline
- T-pose 이미지 → preprocess → Hunyuan3D → inflate → composite texture → Blender rig → GLB
- 전체 파이프라인 완료, 프론트엔드 로딩 확인
- 납작한 메시 문제: inflate_mesh.py로 후처리 (근본 해결은 더 좋은 3D 모델)

### Phase 6 (추가): 3D 생성 모델 업그레이드
- Hunyuan3D-2mv (멀티뷰) 또는 Trellis/TripoSR 등 더 좋은 모델로 교체
- Colab 94GB GPU에서 추론 → GLB 다운로드 → 로컬 리깅+프론트엔드
- 사용자가 심층 리서치 프롬프트를 받아 외부 도구로 리서치 수행 중

## Out of Scope
- Full cloth physics simulation (future work)
- Backend VTON model inference (separate task)
- Lower-body garment overlay (pants, skirts)
- Multi-person pose tracking
- Mobile/low-end GPU optimization
