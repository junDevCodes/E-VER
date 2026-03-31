"""
4개 GPU 서비스 Mock 서버 — 실제 처리 시간 시뮬레이션.

총 파이프라인 ~12분:
  VTON FLUX  : ~3분 (analyze 30s + generate 150s)
  Trellis    : ~4분
  UniRig     : ~2.5분
  Masking    : ~2.5분

Usage:
  python mock_gpu_pipeline.py

각 서비스 포트:
  VTON FLUX : 7861
  Trellis   : 7862
  UniRig    : 7863
  Masking   : 7864
"""

import asyncio
import json
import struct
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response
import uvicorn

API_KEY = "ever-pipeline-2026"

# ── 서비스별 처리 시간 (초) ──
DELAYS = {
    "vton_flux_analyze": 30,
    "vton_flux_generate": 150,
    "trellis": 240,
    "unirig": 150,
    "masking": 150,
}


def _check_auth(x_api_key: str | None) -> None:
    if x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized")


def _make_glb_bytes(size: int = 1024) -> bytes:
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    return header + (b"\x00" * max(0, size - len(header)))


def _make_jpeg_bytes() -> bytes:
    return b"\xff\xd8\xff\xe0" + b"\x00" * 500 + b"\xff\xd9"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _create_mock_service(
    service_name: str,
    submit_endpoint: str,
    submit_field: str,
    delay_key: str,
    output_bytes_fn,
    media_type: str,
    vram_total: float = 40.0,
):
    app = FastAPI(title=f"Mock {service_name}")
    tasks: dict[str, dict] = {}
    instance_id = str(uuid.uuid4())
    started_at = _now()

    @app.get("/health")
    async def health():
        return {
            "status": "ok",
            "service": service_name,
            "service_instance_id": instance_id,
            "started_at": started_at,
            "model_ready": True,
            "gpu": f"Mock GPU ({service_name})",
            "vram_used_gb": 0,
            "vram_total_gb": vram_total,
            "active_tasks": sum(1 for t in tasks.values() if t["status"] in ("queued", "running")),
        }

    @app.post(f"/{submit_endpoint}", status_code=202)
    async def submit(
        x_api_key: str | None = Header(None, alias="X-API-Key"),
        **kwargs,
    ):
        _check_auth(x_api_key)
        task_id = str(uuid.uuid4())
        tasks[task_id] = {
            "task_id": task_id,
            "status": "queued",
            "created_at": _now(),
            "started_at": None,
            "completed_at": None,
            "error": None,
            "service_instance_id": instance_id,
            "_output_bytes": None,
            "_media_type": media_type,
        }
        asyncio.create_task(_process(task_id, tasks, delay_key, output_bytes_fn))
        return JSONResponse(
            status_code=202,
            content={
                "task_id": task_id,
                "status": "queued",
                "status_url": f"/tasks/{task_id}",
                "result_url": f"/tasks/{task_id}/result",
            },
        )

    @app.get("/tasks/{task_id}")
    async def get_task(task_id: str, x_api_key: str | None = Header(None, alias="X-API-Key")):
        _check_auth(x_api_key)
        if task_id not in tasks:
            raise HTTPException(status_code=404, detail="Task not found")
        t = tasks[task_id]
        resp = {
            "task_id": t["task_id"],
            "status": t["status"],
            "created_at": t["created_at"],
            "started_at": t["started_at"],
            "completed_at": t["completed_at"],
            "error": t["error"],
            "service_instance_id": t["service_instance_id"],
        }
        if t["status"] == "completed" and t["_output_bytes"]:
            resp["result"] = {
                "filename": f"output.{'glb' if 'gltf' in media_type else 'jpg'}",
                "media_type": media_type,
                "download_url": f"/tasks/{task_id}/result",
                "size_bytes": len(t["_output_bytes"]),
            }
        return resp

    @app.get("/tasks/{task_id}/result")
    async def get_result(task_id: str, x_api_key: str | None = Header(None, alias="X-API-Key")):
        _check_auth(x_api_key)
        if task_id not in tasks:
            raise HTTPException(status_code=404, detail="Task not found")
        t = tasks[task_id]
        if t["status"] != "completed":
            raise HTTPException(status_code=409, detail=f"Task not ready: {t['status']}")
        return Response(content=t["_output_bytes"], media_type=t["_media_type"])

    return app


async def _process(task_id, tasks, delay_key, output_bytes_fn):
    t = tasks[task_id]
    t["status"] = "running"
    t["started_at"] = _now()
    delay = DELAYS[delay_key]
    print(f"  [{delay_key}] {task_id[:8]} processing ({delay}s)...")
    await asyncio.sleep(delay)
    t["_output_bytes"] = output_bytes_fn()
    t["status"] = "completed"
    t["completed_at"] = _now()
    print(f"  [{delay_key}] {task_id[:8]} completed")


# ── VTON FLUX (특수: /analyze는 동기) ──

vton_app = _create_mock_service(
    "vton_flux", "generate", "person_image",
    "vton_flux_generate", _make_jpeg_bytes, "image/jpeg", 80.0,
)


@vton_app.post("/analyze")
async def vton_analyze(
    x_api_key: str | None = Header(None, alias="X-API-Key"),
    person_image: UploadFile = File(...),
):
    _check_auth(x_api_key)
    delay = DELAYS["vton_flux_analyze"]
    print(f"  [vton_flux_analyze] processing ({delay}s)...")
    await asyncio.sleep(delay)
    return {
        "body_type": "average",
        "recommended_size": "M",
        "fit_score": 0.85,
        "prompt": "a person wearing a white t-shirt, regular fit",
        "fit_results": {"chest": "good", "waist": "good", "hip": "good"},
    }


@vton_app.post("/recognize")
async def vton_recognize(
    x_api_key: str | None = Header(None, alias="X-API-Key"),
    garment_image: UploadFile = File(...),
):
    _check_auth(x_api_key)
    await asyncio.sleep(5)
    return {
        "category_name": "top",
        "category_id": 4,
        "attributes": {"sleeve": "long", "neckline": "crew"},
    }


# ── 나머지 3개 서비스 ──

trellis_app = _create_mock_service(
    "trellis", "generate", "image",
    "trellis", _make_glb_bytes, "model/gltf-binary", 40.0,
)

unirig_app = _create_mock_service(
    "unirig", "auto_rig", "input_glb",
    "unirig", lambda: _make_glb_bytes(2048), "model/gltf-binary", 40.0,
)

masking_app = _create_mock_service(
    "masking", "mask_clothing", "input_glb",
    "masking", lambda: _make_glb_bytes(2048), "model/gltf-binary", 6.0,
)


def _run(app, port):
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="warning")


if __name__ == "__main__":
    services = [
        ("VTON FLUX", vton_app, 7861),
        ("Trellis", trellis_app, 7862),
        ("UniRig", unirig_app, 7863),
        ("Masking", masking_app, 7864),
    ]

    print("=" * 60)
    print("  Mock GPU Pipeline Server")
    print("  API Key: ever-pipeline-2026")
    print()
    for name, _, port in services:
        print(f"  {name:12s} : http://localhost:{port}")
    print()
    print("  Processing times:")
    for k, v in DELAYS.items():
        print(f"    {k:25s} : {v}s ({v//60}m {v%60}s)")
    print(f"    {'TOTAL (sequential)':25s} : {sum(DELAYS.values())}s ({sum(DELAYS.values())//60}m)")
    print("=" * 60)

    print("\n.env 설정:")
    print(f'  VTON_FLUX_API_URL=http://localhost:7861')
    print(f'  TRELLIS_API_URL=http://localhost:7862')
    print(f'  UNIRIG_API_URL=http://localhost:7863')
    print(f'  MASKING_API_URL=http://localhost:7864')
    print(f'  VTON_FLUX_API_KEY=ever-pipeline-2026')
    print(f'  TRELLIS_API_KEY=ever-pipeline-2026')
    print(f'  UNIRIG_API_KEY=ever-pipeline-2026')
    print(f'  MASKING_API_KEY=ever-pipeline-2026')
    print()

    threads = []
    for name, app, port in services:
        t = threading.Thread(target=_run, args=(app, port), daemon=True)
        t.start()
        threads.append(t)
        print(f"  [OK] {name} started on :{port}")

    print("\nAll mock services running. Press Ctrl+C to stop.\n")

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nShutting down...")
