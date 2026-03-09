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

### Auto Context Preservation
- 대화가 길어져서 컨텍스트 압축이 임박하면, `dev/active/`에 활성 작업이 있을 경우 반드시 `/dev-docs-update`를 먼저 실행하고 사용자에게 알려라
- 압축 전에 현재 진행 상황, 변경 파일, 다음 할 일을 문서에 저장해야 이후 세션에서 이어갈 수 있다
- 컨텍스트 압축 후 사용자가 메시지를 보내면, `dev/active/`에 활성 작업이 있을 경우 해당 작업의 `context.md`와 `tasks.md`를 먼저 읽고 나서 작업을 이어가라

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

---

# Harness Infrastructure (from infra/colab-harness)

## Session Resume

If `.claude/_resume_state.md` exists, it contains critical context from a previous `/fresh-start`.
**Read it FIRST before responding to any user message.**

## SSOT (Single Source of Truth)

Every recipe under `recipes/<recipe>/` has a docs triad:

| File | Purpose |
|------|---------|
| `docs/plan.md` | Goal, scope, approach |
| `docs/context.md` | Architecture, dependencies, key decisions |
| `docs/tasks.md` | Ordered task checklist |

## Standard Commands

| Command | Description |
|---------|-------------|
| `uv run python scripts/make_context_pack.py` | Rebuild context pack |
| `uv run python scripts/smoke_test.py` | Run basic compile + import checks |

## Hooks

- **SessionStart** → `session-start.sh` → rebuilds context pack
- **UserPromptSubmit** → `userprompt-submit.sh` → skill auto-suggestion
- **PostToolUse** → `post-tool-use.sh` → tracks edited files
- **Stop** → `stop.sh` → code validation + context pack refresh

## Skills

| Skill | Trigger | Description |
|-------|---------|-------------|
| `/recipe-authoring` | recipe, template, SSOT | Create/modify recipes and docs |
| `/session-end` | session end, handoff | Wrap up: docs + memory + commit + push |
| `/pre-compact` | compact, context full | Persist context before auto-compact |
| `/fresh-start` | clear, fresh start | Save to SSOT + /clear for clean restart |

## Sub-Agents (`.claude/agents/`)

| Agent | Role |
|-------|------|
| `code-reviewer` | Code review, consistency |
| `compat-debugger` | Install/package conflicts |
| `plan-architect` | SSOT docs creation |
