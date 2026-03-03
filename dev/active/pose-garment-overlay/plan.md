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
| Test GPU | RTX 4070 Super | User's development hardware |

## Out of Scope
- Full cloth physics simulation (future work)
- Backend VTON model inference (separate task)
- Lower-body garment overlay (pants, skirts)
- Multi-person pose tracking
- Mobile/low-end GPU optimization (RTX 4070 Super baseline only)
