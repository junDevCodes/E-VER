# AR-VTON Prototype

Real-time AR virtual try-on prototype. Webcam captures user video, overlays garment images in real-time. Supports client-only mode (canvas overlay) and server mode (WebSocket + inference backend).

## Quick Commands

| Command | What it does |
|---------|-------------|
| `npm run dev` | Start frontend dev server (port 5173) |
| `npm run build` | Build frontend for production |
| `npm run lint` | Run ESLint on frontend |
| `npm run test` | Run tests (placeholder) |
| `npm run dev:full` | Start frontend + print backend instructions |

### Backend (requires Python)
```bash
cd services/inference
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

## Ports & Endpoints

| Service | Port | Notes |
|---------|------|-------|
| Frontend (Vite) | 5173 | Proxies /ws/* to backend |
| Backend (FastAPI) | 8000 | WebSocket: /ws/tryon |

## Dev Docs Workflow

- Start a task: `/dev-docs <task-name>` creates `dev/active/<task>/plan.md`, `context.md`, `tasks.md`
- Before context compaction or pausing: `/dev-docs-update` to persist state
- On completion: move task folder to `dev/done/`

## Architecture

```
apps/web/          → Vite + React + TS frontend
services/inference/ → FastAPI WebSocket backend (Python)
.claude/           → Hooks, skills, commands, settings
```

### Data Flow
1. Webcam → Canvas (30fps target)
2. Garment upload → overlay on canvas (client mode)
3. Canvas frame → WS → Backend → processed frame → Canvas (server mode, 15fps send cap)

## Performance Principles

- **30fps render target** on canvas
- **15fps send cap** to backend (configurable)
- Frame encoding: JPEG q=0.7 for WS transfer
- Measure: capture FPS, render FPS, send FPS, round-trip latency
- Future: keyframe + propagation strategy for model inference

## Conventions

- TypeScript strict mode, no `any`
- Adapter pattern for VTON processing (`types.ts:VtonProcessor`)
- Backend adapter in `vton_adapter.py:process_frame()`
- Use `/build-and-fix` after significant changes
