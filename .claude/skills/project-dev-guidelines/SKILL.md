# Project Dev Guidelines: AR-VTON Real-Time Prototype

## Purpose
Guide Claude to build and maintain the AR virtual try-on prototype with correct performance patterns, debugging practices, and architectural decisions.

## When to Load
This skill activates when working on:
- Real-time video/webcam processing
- Garment overlay or virtual try-on features
- WebSocket streaming between client and server
- FPS/latency optimization
- Pose estimation or segmentation integration
- Canvas/WebGL rendering pipeline

## Architecture Overview

```
┌─────────────┐     WS/JPEG      ┌──────────────┐
│  Browser     │ ──────────────►  │  Inference    │
│  (React+TS)  │ ◄──────────────  │  (FastAPI)    │
│              │   processed frame│              │
│  Webcam ──►  │                  │  vton_adapter │
│  Canvas ──►  │                  │  (pluggable)  │
│  Overlay     │                  │              │
└─────────────┘                  └──────────────┘
```

**Two modes:**
1. **Client-only** (default): Garment overlaid on canvas directly. No server needed.
2. **Server mode**: Frames sent via WebSocket, processed by backend, returned.

## Key Interfaces

- Frontend adapter: `apps/web/src/types.ts` → `VtonProcessor` interface
- Backend adapter: `services/inference/vton_adapter.py` → `process_frame()`

## Resources (load as needed)

| Resource | When to load |
|----------|-------------|
| [ar-vton-architecture.md](resources/ar-vton-architecture.md) | Architectural decisions, data flow design |
| [frontend-realtime.md](resources/frontend-realtime.md) | Webcam, canvas, FPS, worker patterns |
| [backend-inference.md](resources/backend-inference.md) | WebSocket server, frame encoding, GPU |
| [perf-latency-budget.md](resources/perf-latency-budget.md) | 30fps budget breakdown, measurement |
| [troubleshooting.md](resources/troubleshooting.md) | Common errors and fixes |

## Critical Rules

1. **Never block the render loop.** Heavy processing goes to Web Workers or the server.
2. **Always measure.** Every pipeline change must be validated with FPS/latency metrics.
3. **JPEG for transport, not PNG.** Use quality 0.6-0.8 for WS frames.
4. **Rate-limit sends.** Client should cap WS sends to MAX_SEND_FPS (default 15).
5. **Adapter pattern.** New processing backends implement `VtonProcessor` (frontend) or `process_frame()` (backend). Don't scatter processing logic.
6. **Test with debug overlay.** Always verify FPS/latency numbers in the debug overlay before and after changes.

## File Map

```
apps/web/
  src/
    App.tsx              → Main app shell, garment upload, mode toggle
    components/
      TryOnView.tsx      → Core render loop, canvas, overlay logic
      DebugOverlay.tsx   → FPS/latency display
    hooks/
      useWebcam.ts       → getUserMedia wrapper
      useFpsCounter.ts   → FPS measurement
      useServerTryOn.ts  → WebSocket client
    types.ts             → VtonProcessor interface, FrameStats

services/inference/
  main.py              → FastAPI app, WS endpoint
  vton_adapter.py      → Pluggable frame processor (mock → real model)
```
