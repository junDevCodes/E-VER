# Frontend Real-Time Patterns

## getUserMedia Best Practices

```typescript
// Always specify constraints
const stream = await navigator.mediaDevices.getUserMedia({
  video: {
    facingMode: "user",     // selfie camera
    width: { ideal: 640 },  // don't go higher than needed
    height: { ideal: 480 },
    frameRate: { ideal: 30 },
  },
  audio: false,
});
```

- Request minimum resolution needed (640x480 is good for MVP)
- Higher resolution = more pixels to process = slower
- Always handle permission denial gracefully

## Canvas Rendering Pipeline

### Mirror Transform
```typescript
ctx.save();
ctx.translate(canvas.width, 0);
ctx.scale(-1, 1);
ctx.drawImage(video, 0, 0);
ctx.restore();
```

### Render Loop Patterns

**Option A: setInterval (current)**
- Predictable timing
- Won't exceed target FPS
- May miss frames if tab is backgrounded

**Option B: requestAnimationFrame + throttle**
- Synced to display refresh
- More efficient when tab is visible
- Needs manual throttling to target FPS

**Option C: OffscreenCanvas in Worker (future)**
- Moves rendering off main thread
- Best for heavy processing
- More complex setup

## FPS Measurement

```typescript
// Count frames per second window
let frames = 0;
let lastTime = performance.now();

function tick() {
  frames++;
  const now = performance.now();
  if (now - lastTime >= 1000) {
    const fps = Math.round(frames * 1000 / (now - lastTime));
    frames = 0;
    lastTime = now;
    // update display
  }
}
```

## Frame Encoding for WebSocket

```typescript
// JPEG is much smaller than PNG for photos
canvas.toBlob(
  (blob) => { ws.send(blob); },
  "image/jpeg",
  0.7  // quality: 0.6-0.8 is the sweet spot
);
```

| Quality | ~Size (640x480) | Visual |
|---------|----------------|--------|
| 0.5 | ~15KB | Noticeable artifacts |
| 0.7 | ~25KB | Good balance |
| 0.9 | ~50KB | Near-lossless |
| PNG | ~400KB | Exact, but huge |

## Rate Limiting Sends

```typescript
const MIN_SEND_INTERVAL = 1000 / MAX_SEND_FPS;
let lastSend = 0;

function maybeSend(canvas: HTMLCanvasElement) {
  const now = performance.now();
  if (now - lastSend < MIN_SEND_INTERVAL) return;
  lastSend = now;
  sendFrame(canvas);
}
```

## Web Worker Considerations (Future)

For heavy client-side processing (MediaPipe, TF.js):
1. Use `OffscreenCanvas` to avoid main thread jank
2. Transfer frames via `postMessage` with `Transferable`
3. Worker runs model inference, returns results
4. Main thread composites and displays

```typescript
// Main thread
const offscreen = canvas.transferControlToOffscreen();
worker.postMessage({ canvas: offscreen }, [offscreen]);

// Worker
self.onmessage = (e) => {
  const canvas = e.data.canvas;
  const ctx = canvas.getContext("2d");
  // render loop in worker...
};
```
