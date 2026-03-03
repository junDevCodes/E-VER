# AR-VTON Architecture

## System Overview

The AR virtual try-on system has two processing paths:

### Client-Only Path (Default)
```
Webcam → Video Element → Canvas (draw mirrored) → Garment Overlay → Display
```
- No network latency
- Limited to simple overlay (position/scale)
- Future: MediaPipe pose in browser for better placement

### Server Path
```
Webcam → Canvas → JPEG encode → WebSocket → Server
Server: decode → process_frame() → encode → WebSocket → Client
Client: decode → draw on canvas → Display
```
- Full model inference possible (GPU on server)
- Added latency: encode + transfer + decode + inference

## Data Flow Design

### Frame Pipeline
1. **Capture**: `getUserMedia` → `<video>` element (browser manages buffering)
2. **Render**: `requestAnimationFrame` or `setInterval` at TARGET_FPS
3. **Draw**: Canvas 2D context, mirror transform for selfie view
4. **Overlay**: Draw garment image with alpha blending (client mode)
5. **Send**: `canvas.toBlob('image/jpeg', quality)` → WebSocket (server mode)
6. **Receive**: Server returns processed JPEG → decode → draw

### Garment Management
- User uploads garment image via `<input type="file">`
- Stored as object URL in React state
- Loaded into `Image` element for canvas drawing
- Future: multiple garments, category selection, size calibration

## Keyframe / Propagation Strategy (Future)

For expensive model inference:
1. Run full VTON inference every N frames (keyframes)
2. Between keyframes, warp/propagate the result using optical flow
3. Reduces server load from 30fps to ~5fps of full inference

### Implementation Notes
- Keyframe interval: adaptive based on motion detection
- Propagation: affine transform based on pose delta
- Fallback: if propagation error > threshold, force new keyframe

## Extension Points

| Component | Interface | Location |
|-----------|-----------|----------|
| Frontend processor | `VtonProcessor` | `apps/web/src/types.ts` |
| Backend processor | `process_frame()` | `services/inference/vton_adapter.py` |
| Pose estimation | Future: `PoseEstimator` | TBD |
| Segmentation | Future: `SegmentationProvider` | TBD |

## Model Integration Roadmap

1. **Phase 1 (current)**: Mock/echo — validate pipeline
2. **Phase 2**: MediaPipe pose → better garment placement (client-side)
3. **Phase 3**: Server-side model (CatVTON/IDM-VTON) for keyframes
4. **Phase 4**: Keyframe + propagation for real-time feel
