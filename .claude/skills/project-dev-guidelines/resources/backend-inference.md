# Backend Inference Server

## WebSocket Design

### Endpoint: `/ws/tryon`

**Protocol:**
1. Client connects
2. Client sends binary frame (JPEG bytes)
3. Server processes and returns binary frame (JPEG bytes)
4. Repeat until disconnect

**No JSON framing in hot path.** Binary-only for minimum overhead.

### Message Flow
```
Client                          Server
  │                               │
  │──── JPEG frame bytes ────────►│
  │                               │── decode
  │                               │── process_frame()
  │                               │── encode
  │◄──── JPEG result bytes ───────│
  │                               │
```

## Frame Encoding Bottlenecks

| Stage | Typical Time | Notes |
|-------|-------------|-------|
| Client JPEG encode | 2-5ms | `canvas.toBlob` is async |
| Network transfer | 1-10ms | LAN vs. remote |
| Server JPEG decode | 1-3ms | PIL/OpenCV |
| Model inference | 50-500ms | Depends on model + GPU |
| Server JPEG encode | 1-3ms | PIL quality=80 |
| Network return | 1-10ms | |
| Client decode + draw | 1-3ms | |

**Total without model: ~10-30ms (achievable at 30fps)**
**Total with model: ~60-530ms (need keyframe strategy)**

## Adapter Pattern

```python
# vton_adapter.py — swap implementation here
def process_frame(
    frame_bytes: bytes,
    garment_bytes: bytes | None,
    meta: dict | None = None,
) -> bytes:
    # Current: echo
    # Future: model inference
    return frame_bytes
```

### Adding a Real Model

1. Create `models/` directory
2. Implement model loading in adapter init
3. Convert frame_bytes → tensor → model → tensor → bytes
4. Handle GPU memory management
5. Implement batch processing if beneficial

## Scaling Considerations

### Single Client (MVP)
- One WebSocket connection
- Sequential frame processing
- No queuing needed

### Multiple Clients (Future)
- Connection manager with client IDs
- Frame queue per client
- GPU sharing / batching across clients
- Consider separate process per GPU

## Health Check

```
GET /health → {"status": "ok"}
```

Use for:
- Load balancer health probes
- Frontend connection status
- Monitoring
