"""COLAB_HTTP_CONTRACT.md를 따르는 4개 mock GPU 서비스.

GPU 없이 백엔드 오케스트레이션을 검증할 수 있다.
각 서비스는 /health, POST submit, GET /tasks/{id}, GET /tasks/{id}/result를 제공한다.
"""

from __future__ import annotations

import struct
import uuid
from datetime import datetime, timezone

from fastapi import FastAPI, Header, HTTPException, UploadFile, File, Form
from fastapi.responses import Response

SERVICE_INSTANCE_ID = str(uuid.uuid4())
API_KEY = "test-api-key"


def _check_auth(x_api_key: str | None) -> None:
    if x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Unauthorized")


def _make_glb_bytes(size: int = 256) -> bytes:
    """유효한 GLB magic bytes를 가진 테스트 바이너리."""
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    return header + (b"\x00" * max(0, size - len(header)))


def _make_jpeg_bytes() -> bytes:
    """최소 유효 JPEG 헤더를 가진 테스트 바이너리."""
    return b"\xff\xd8\xff\xe0" + b"\x00" * 100 + b"\xff\xd9"


# 서비스별 task 저장소
_tasks: dict[str, dict] = {}


def _create_task(service: str, output_bytes: bytes, media_type: str) -> dict:
    task_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    _tasks[task_id] = {
        "task_id": task_id,
        "status": "completed",
        "service": service,
        "created_at": now,
        "started_at": now,
        "completed_at": now,
        "service_instance_id": SERVICE_INSTANCE_ID,
        "result": {
            "filename": f"output.{'glb' if 'gltf' in media_type else 'jpg'}",
            "media_type": media_type,
            "download_url": f"/tasks/{task_id}/result",
            "size_bytes": len(output_bytes),
        },
        "_output_bytes": output_bytes,
        "_media_type": media_type,
    }
    return _tasks[task_id]


# ── Trellis Mock ──────────────────────────────────────────────────

trellis_app = FastAPI(title="Mock Trellis")


@trellis_app.get("/health")
async def trellis_health(x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    return {
        "status": "ok",
        "service": "trellis",
        "service_instance_id": SERVICE_INSTANCE_ID,
        "model_ready": True,
        "gpu": "Mock GPU",
        "vram_used_gb": 0,
        "vram_total_gb": 40,
        "active_tasks": 0,
    }


@trellis_app.post("/generate", status_code=202)
async def trellis_generate(
    x_api_key: str | None = Header(None),
    image: UploadFile = File(...),
):
    _check_auth(x_api_key)
    task = _create_task("trellis", _make_glb_bytes(), "model/gltf-binary")
    return {
        "task_id": task["task_id"],
        "status": "queued",
        "status_url": f"/tasks/{task['task_id']}",
        "result_url": f"/tasks/{task['task_id']}/result",
    }


@trellis_app.get("/tasks/{task_id}")
async def trellis_task_status(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return {k: v for k, v in task.items() if not k.startswith("_")}


@trellis_app.get("/tasks/{task_id}/result")
async def trellis_task_result(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return Response(content=task["_output_bytes"], media_type=task["_media_type"])


# ── UniRig Mock ───────────────────────────────────────────────────

unirig_app = FastAPI(title="Mock UniRig")


@unirig_app.get("/health")
async def unirig_health(x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    return {
        "status": "ok",
        "service": "unirig",
        "service_instance_id": SERVICE_INSTANCE_ID,
        "model_ready": True,
        "gpu": "Mock GPU",
        "vram_used_gb": 0,
        "vram_total_gb": 40,
        "active_tasks": 0,
    }


@unirig_app.post("/auto_rig", status_code=202)
async def unirig_auto_rig(
    x_api_key: str | None = Header(None),
    input_glb: UploadFile = File(...),
):
    _check_auth(x_api_key)
    # Rigged GLB: 원본에 skins/joints 메타데이터가 있는 것으로 가정
    task = _create_task("unirig", _make_glb_bytes(512), "model/gltf-binary")
    return {
        "task_id": task["task_id"],
        "status": "queued",
        "status_url": f"/tasks/{task['task_id']}",
        "result_url": f"/tasks/{task['task_id']}/result",
    }


@unirig_app.get("/tasks/{task_id}")
async def unirig_task_status(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return {k: v for k, v in task.items() if not k.startswith("_")}


@unirig_app.get("/tasks/{task_id}/result")
async def unirig_task_result(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return Response(content=task["_output_bytes"], media_type=task["_media_type"])


# ── Masking Mock ──────────────────────────────────────────────────

masking_app = FastAPI(title="Mock Masking")


@masking_app.get("/health")
async def masking_health(x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    return {
        "status": "ok",
        "service": "masking",
        "service_instance_id": SERVICE_INSTANCE_ID,
        "model_ready": True,
        "gpu": "Mock GPU",
        "vram_used_gb": 0,
        "vram_total_gb": 16,
        "active_tasks": 0,
    }


@masking_app.post("/mask_clothing", status_code=202)
async def masking_mask(
    x_api_key: str | None = Header(None),
    input_glb: UploadFile = File(...),
):
    _check_auth(x_api_key)
    task = _create_task("masking", _make_glb_bytes(512), "model/gltf-binary")
    return {
        "task_id": task["task_id"],
        "status": "queued",
        "status_url": f"/tasks/{task['task_id']}",
        "result_url": f"/tasks/{task['task_id']}/result",
    }


@masking_app.get("/tasks/{task_id}")
async def masking_task_status(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return {k: v for k, v in task.items() if not k.startswith("_")}


@masking_app.get("/tasks/{task_id}/result")
async def masking_task_result(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return Response(content=task["_output_bytes"], media_type=task["_media_type"])


# ── VTON Mock ─────────────────────────────────────────────────────

vton_app = FastAPI(title="Mock VTON FLUX")


@vton_app.get("/health")
async def vton_health(x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    return {
        "status": "ok",
        "service": "vton_flux",
        "service_instance_id": SERVICE_INSTANCE_ID,
        "model_ready": True,
        "gpu": "Mock GPU",
        "vram_used_gb": 0,
        "vram_total_gb": 40,
        "active_tasks": 0,
    }


@vton_app.post("/generate", status_code=202)
async def vton_generate(
    x_api_key: str | None = Header(None),
    person_image: UploadFile = File(...),
):
    _check_auth(x_api_key)
    task = _create_task("vton_flux", _make_jpeg_bytes(), "image/jpeg")
    return {
        "task_id": task["task_id"],
        "status": "queued",
        "status_url": f"/tasks/{task['task_id']}",
        "result_url": f"/tasks/{task['task_id']}/result",
    }


@vton_app.post("/analyze")
async def vton_analyze(
    x_api_key: str | None = Header(None),
    person_image: UploadFile = File(...),
):
    _check_auth(x_api_key)
    return {
        "body_type": "average",
        "fit_score": 0.85,
        "prompt": "a person wearing a white t-shirt",
    }


@vton_app.get("/tasks/{task_id}")
async def vton_task_status(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return {k: v for k, v in task.items() if not k.startswith("_")}


@vton_app.get("/tasks/{task_id}/result")
async def vton_task_result(task_id: str, x_api_key: str | None = Header(None)):
    _check_auth(x_api_key)
    if task_id not in _tasks:
        raise HTTPException(status_code=404)
    task = _tasks[task_id]
    return Response(content=task["_output_bytes"], media_type=task["_media_type"])
