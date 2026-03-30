"""
Clothing Masking FastAPI + ngrok Server

Runs clothing_mask_v4 as a FastAPI endpoint following COLAB_HTTP_CONTRACT.
Input: rigged GLB → Output: masked GLB (upper clothing only visible)

Usage:
  python masking_server.py [--port 7860]

Backend connects via:
  MASKING_API_URL=https://intercavernous-precocious-macie.ngrok-free.dev
  MASKING_API_KEY=ever-pipeline-2026
"""
import json, os, sys, shutil, tempfile, time, uuid, asyncio, threading
from pathlib import Path
from datetime import datetime, timezone

from fastapi import FastAPI, File, UploadFile, Header, HTTPException, Depends
from fastapi.responses import FileResponse, JSONResponse
import uvicorn

# Add scripts dir to path
SCRIPT_DIR = Path(__file__).parent
sys.path.insert(0, str(SCRIPT_DIR))

# ── Config ──
SERVICE_NAME = "masking"
SERVICE_INSTANCE_ID = str(uuid.uuid4())
STARTED_AT = datetime.now(timezone.utc).isoformat()
SERVER_PORT = int(os.environ.get("MASKING_PORT", 7860))
WORK_DIR = Path(tempfile.gettempdir()) / "masking_jobs"
WORK_DIR.mkdir(exist_ok=True)

NGROK_AUTH_TOKEN = os.environ.get("NGROK_AUTH_TOKEN", "3BeEtjEp78zxBxgwBMAI6CbVc7O_tHrGCseYiwm6o1yXDpbo")
NGROK_DOMAIN = os.environ.get("NGROK_DOMAIN", "intercavernous-precocious-macie.ngrok-free.dev")
API_KEY = os.environ.get("MASKING_API_KEY", "ever-pipeline-2026")

_tasks = {}
_gpu_lock = asyncio.Lock()


def _cleanup(ttl=21600):
    now = time.time()
    expired = [k for k, v in _tasks.items() if now - v.get("created_at", now) > ttl]
    for k in expired:
        job_dir = WORK_DIR / k
        shutil.rmtree(job_dir, ignore_errors=True)
        del _tasks[k]


async def _auth(x_api_key: str = Header(..., alias="X-API-Key")):
    if not API_KEY:
        return
    if x_api_key != API_KEY:
        raise HTTPException(401, "Invalid API key")


def _mask_clothing_sync(input_path: str, output_path: str, debug_dir: str) -> dict:
    """clothing_mask_v4를 동기 호출한다."""
    from clothing_mask_v4 import main as _v4_main

    orig_argv = sys.argv
    sys.argv = ["clothing_mask_v4.py", input_path, output_path, debug_dir]
    try:
        _v4_main()
    finally:
        sys.argv = orig_argv

    meta = {
        "elapsed_seconds": 0,
        "output_size_bytes": 0,
        "keep_ratio": 0,
        "hide_ratio": 0,
        "unique_groups": 0,
    }

    metrics_path = Path(debug_dir) / "metrics.json"
    if metrics_path.exists():
        with open(metrics_path) as f:
            v4_metrics = json.load(f)
        meta.update({
            "unique_groups": v4_metrics.get("unique_groups", 0),
            "keep_ratio": round(v4_metrics.get("keep_groups", 0) / max(v4_metrics.get("unique_groups", 1), 1), 4),
            "hide_ratio": round(v4_metrics.get("hide_groups", 0) / max(v4_metrics.get("unique_groups", 1), 1), 4),
        })

    out = Path(output_path)
    if out.exists():
        meta["output_size_bytes"] = out.stat().st_size

    return meta


# ── FastAPI app ──
app = FastAPI(title="Clothing Masking API", docs_url="/docs")


@app.get("/health")
async def health():
    try:
        import torch
        gpu_available = torch.cuda.is_available()
        gpu_name = torch.cuda.get_device_name(0) if gpu_available else "none"
        vram_used = round(torch.cuda.memory_allocated() / 1e9, 2) if gpu_available else 0
        vram_total = round(torch.cuda.get_device_properties(0).total_memory / 1e9, 2) if gpu_available else 0
    except Exception:
        gpu_name = "unknown"
        vram_used = 0
        vram_total = 0

    return {
        "status": "ok",
        "service": SERVICE_NAME,
        "service_instance_id": SERVICE_INSTANCE_ID,
        "started_at": STARTED_AT,
        "model_ready": True,
        "gpu": gpu_name,
        "vram_used_gb": vram_used,
        "vram_total_gb": vram_total,
        "active_tasks": sum(1 for v in _tasks.values() if v["status"] in ("queued", "running")),
    }


@app.post("/mask_clothing", dependencies=[Depends(_auth)])
async def submit_mask_clothing(input_glb: UploadFile = File(...)):
    _cleanup()
    task_id = str(uuid.uuid4())
    job_dir = WORK_DIR / task_id
    job_dir.mkdir(parents=True)

    input_path = job_dir / "input.glb"
    input_path.write_bytes(await input_glb.read())

    _tasks[task_id] = {
        "status": "queued",
        "created_at": time.time(),
        "input_path": str(input_path),
        "output_path": None,
        "error": None,
    }

    asyncio.create_task(_run_masking(task_id))

    return JSONResponse(status_code=202, content={
        "task_id": task_id,
        "status": "queued",
        "status_url": f"/tasks/{task_id}",
        "result_url": f"/tasks/{task_id}/result",
    })


async def _run_masking(task_id):
    task = _tasks[task_id]
    async with _gpu_lock:
        task["status"] = "running"
        task["started_at_run"] = time.time()
        try:
            input_path = task["input_path"]
            job_dir = WORK_DIR / task_id
            output_path = str(job_dir / "masked.glb")
            debug_dir = str(job_dir / "debug")
            os.makedirs(debug_dir, exist_ok=True)

            # OpenGL OffscreenRenderer는 메인 스레드에서만 동작하므로
            # to_thread 대신 직접 호출한다 (blocking이지만 GPU lock으로 직렬화됨)
            meta = _mask_clothing_sync(input_path, output_path, debug_dir)

            if not Path(output_path).exists():
                task["status"] = "failed"
                task["error"] = "Masking failed: output not generated"
            else:
                task["output_path"] = output_path
                task["metadata"] = meta
                task["status"] = "completed"

            task["completed_at"] = time.time()
        except Exception as e:
            task["status"] = "failed"
            task["error"] = str(e)[:500]
            task["completed_at"] = time.time()


@app.get("/tasks/{task_id}", dependencies=[Depends(_auth)])
async def get_task(task_id: str):
    if task_id not in _tasks:
        raise HTTPException(404, "Task not found")
    t = _tasks[task_id]
    resp = {
        "task_id": task_id,
        "status": t["status"],
        "created_at": datetime.fromtimestamp(t["created_at"], tz=timezone.utc).isoformat(),
        "started_at": datetime.fromtimestamp(t["started_at_run"], tz=timezone.utc).isoformat() if t.get("started_at_run") else None,
        "completed_at": datetime.fromtimestamp(t["completed_at"], tz=timezone.utc).isoformat() if t.get("completed_at") else None,
        "error": t.get("error"),
        "service_instance_id": SERVICE_INSTANCE_ID,
    }
    if t["status"] == "completed" and t.get("output_path"):
        p = Path(t["output_path"])
        resp["result"] = {
            "filename": p.name,
            "media_type": "model/gltf-binary",
            "download_url": f"/tasks/{task_id}/result",
            "size_bytes": p.stat().st_size if p.exists() else 0,
        }
    return resp


@app.get("/tasks/{task_id}/result", dependencies=[Depends(_auth)])
async def get_result(task_id: str):
    if task_id not in _tasks:
        raise HTTPException(404, "Task not found")
    t = _tasks[task_id]
    if t["status"] != "completed" or not t.get("output_path"):
        raise HTTPException(409, f"Task not ready: {t['status']}")
    p = Path(t["output_path"])
    if not p.exists():
        raise HTTPException(410, "Result file no longer available")
    return FileResponse(p, media_type="model/gltf-binary", filename=f"masked_{task_id[:8]}.glb")


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=SERVER_PORT)
    parser.add_argument("--no-ngrok", action="store_true")
    args = parser.parse_args()

    if not args.no_ngrok and NGROK_AUTH_TOKEN:
        try:
            from pyngrok import ngrok
            ngrok.set_auth_token(NGROK_AUTH_TOKEN)
            if NGROK_DOMAIN:
                public_url = ngrok.connect(addr=args.port, proto="http", domain=NGROK_DOMAIN).public_url
            else:
                public_url = ngrok.connect(args.port, "http").public_url
            print(f"\n{'='*60}")
            print(f"  Masking API Server")
            print(f"  Public URL: {public_url}")
            print(f"  Health: {public_url}/health")
            print(f"  Docs: {public_url}/docs")
            print(f"  Instance: {SERVICE_INSTANCE_ID}")
            print(f"{'='*60}\n")
        except Exception as e:
            print(f"ngrok failed: {e}, running locally only")
    else:
        print(f"Running on http://0.0.0.0:{args.port} (no ngrok)")

    uvicorn.run(app, host="0.0.0.0", port=args.port, log_level="info")
