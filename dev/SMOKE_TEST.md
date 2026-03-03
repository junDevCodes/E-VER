# Smoke Test Checklist

## Pre-Requisites
- Node.js 18+ installed
- npm installed
- Claude Code CLI installed

## 1. Build Verification (can run now)

```bash
npm run lint    # should pass with no errors
npm run build   # should produce dist/ folder
npm run test    # should print TODO and exit 0
```

## 2. Frontend Smoke Test (can run now)

```bash
npm run dev
```

1. Open http://localhost:5173
2. Allow camera access when prompted
3. Verify webcam feed appears (mirrored)
4. Verify debug overlay shows "Capture: XX fps" and "Render: XX fps"
5. Click "Upload Garment" and select any image
6. Verify garment overlay appears on the video feed
7. Toggle "Server Mode" — should show WS status as "disconnected" (expected without backend)

## 3. Hook Verification (requires Claude Code restart)

Hooks are loaded at session start. After installing, you must restart Claude Code.

### Test A: UserPromptSubmit Hook (Skill Auto-Hint)

1. Exit Claude Code completely
2. Re-open Claude Code in this project directory
3. Type this prompt: `pose segmentation 30fps websocket`
4. Expected: Before Claude responds, you should see output like:
   ```
   ── SKILL ACTIVATION CHECK ──
     Recommended skill: project-dev-guidelines
     Path: .claude/skills/project-dev-guidelines/SKILL.md
   ── END SKILL CHECK ──
   ```

### Test B: Stop Hook (Quality Gate)

1. Make a small intentional error in a source file (e.g., add `const x = 1;` as unused variable)
2. Ask Claude to "add a comment to App.tsx"
3. When Claude tries to stop, the hook should:
   - Detect uncommitted changes
   - Run `npm run lint` → fail on unused variable
   - Output error to stderr
   - Exit 2 → Claude enters self-fix loop
4. Claude should fix the lint error and try to stop again

### Test C: Stop Hook — No Changes

1. With no uncommitted changes, ask Claude a question (e.g., "what does this project do?")
2. Claude should stop normally (hook passes with exit 0)

## 4. Backend Smoke Test (requires Python)

```bash
cd services/inference
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

1. Check health: `curl http://localhost:8000/health` → `{"status":"ok"}`
2. In frontend, toggle "Server Mode" on
3. Debug overlay should show WS: connected, Send FPS, and RTT

## 5. Slash Commands Verification

In Claude Code:
- Type `/dev-docs my-feature` → should create `dev/active/my-feature/` with plan.md, context.md, tasks.md
- Type `/dev-docs-update` → should update the active task files
- Type `/build-and-fix` → should run lint/build/test and fix any errors
