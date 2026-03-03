# Performance & Latency Budget

## Target: 30fps Render (33ms per frame)

### Client-Only Mode Budget

| Stage | Budget | Notes |
|-------|--------|-------|
| Video frame capture | ~0ms | Browser handles via getUserMedia |
| Canvas draw (video) | 1-2ms | drawImage with mirror transform |
| Garment overlay | 1-2ms | drawImage with alpha |
| React state/render | <1ms | Minimal, outside hot path |
| **Total** | **~3-5ms** | **Well within 33ms budget** |

### Server Mode Budget (per round-trip)

| Stage | Budget | Actual (MVP) | Notes |
|-------|--------|-------------|-------|
| JPEG encode (client) | 3ms | 2-5ms | toBlob quality=0.7 |
| Network send | 2ms | 1-5ms | LAN; ~25KB JPEG |
| Server decode | 2ms | 1-3ms | PIL.Image.open |
| Processing | 5ms | <1ms | Echo mock |
| Server encode | 2ms | 1-3ms | PIL JPEG save |
| Network return | 2ms | 1-5ms | |
| Client decode + draw | 2ms | 1-3ms | |
| **Total** | **18ms** | **~10-25ms** | **Fits 30fps on LAN** |

### With Real Model (Future)

| Stage | Budget | Expected |
|-------|--------|----------|
| Model inference | N/A | 50-200ms (GPU) |
| **Strategy** | Keyframe every 5-10 frames | ~3-6fps inference |
| Propagation (between) | 5ms | Affine warp |

## Measurement Points

### What to Measure
1. **Capture FPS**: How many frames we get from getUserMedia
2. **Render FPS**: How many frames we draw to canvas
3. **Send FPS**: How many frames we send to server
4. **Round-trip time**: From send to receive (per frame)
5. **Processing time**: Server-side `process_frame()` duration

### How to Measure

**Client-side (already implemented):**
- `useFpsCounter` hook for capture/render FPS
- `useServerTryOn` tracks send FPS and RTT

**Server-side:**
- `time.perf_counter()` around `process_frame()` call
- Logged in debug overlay on returned frame

### Performance Regression Detection
- Before any change: note FPS/RTT numbers
- After change: compare
- Acceptable regression: <5% FPS drop
- Red flag: >10% FPS drop or >20ms RTT increase

## Optimization Playbook

### Quick Wins
1. Reduce JPEG quality (0.7 → 0.6)
2. Reduce resolution (640x480 → 320x240)
3. Skip frames (send every other frame)

### Medium Effort
4. Move encoding to Web Worker
5. Use OffscreenCanvas for rendering
6. Binary protocol instead of base64

### Heavy Lift
7. WebCodecs API for hardware-accelerated encode/decode
8. WebGPU for client-side inference
9. WASM model runtime (ONNX)
