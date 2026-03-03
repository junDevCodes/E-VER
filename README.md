# AR-VTON: Real-Time Virtual Try-On Prototype

Webcam-based virtual try-on MVP. Upload a garment image, see it overlaid on your live video feed.

## 1-Minute Quick Start

### Frontend Only (no server needed)

```bash
npm install --prefix apps/web
npm run dev
```

Open http://localhost:5173 — allow camera access, upload a garment image.

### Full Stack (frontend + backend)

**Terminal 1 — Frontend:**
```bash
npm run dev
```

**Terminal 2 — Backend (requires Python 3.10+):**
```bash
cd services/inference
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Toggle "Server Mode" in the UI to route frames through the backend.

## Ports

| Service | Port |
|---------|------|
| Frontend (Vite) | 5173 |
| Backend (FastAPI) | 8000 |

## Environment Variables

Copy `.env.example` to `.env` and adjust as needed.

## Project Structure

```
apps/web/              → React + TypeScript frontend
services/inference/    → Python FastAPI backend (mock)
.claude/               → Claude Code harness (hooks, skills, commands)
dev/                   → Task documentation (dev-docs workflow)
```

## Available Scripts

| Script | Command |
|--------|---------|
| Dev server | `npm run dev` |
| Build | `npm run build` |
| Lint | `npm run lint` |
| Test | `npm run test` |
