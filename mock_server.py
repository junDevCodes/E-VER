from __future__ import annotations

import argparse
import base64
import json
import os
import struct
import subprocess
import tempfile
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
import uvicorn


SERVICE_INSTANCE_ID = str(uuid.uuid4())
STARTED_AT = datetime.now(timezone.utc).isoformat()
SERVER_PORT = int(os.environ.get("MOCK_SERVER_PORT", os.environ.get("PORT", "7860")))
TASK_TTL_SECONDS = int(os.environ.get("MOCK_TASK_TTL_SECONDS", "21600"))

# 서비스별 처리 딜레이 (초). 실제 Colab 기준 총 ~13분.
# 테스트 시 MOCK_DELAY_SECONDS=5 로 전체 통일 가능.
_global_delay = os.environ.get("MOCK_DELAY_SECONDS")
SERVICE_DELAY_SECONDS = {
    "vton_flux": int(os.environ.get("MOCK_VTON_DELAY", _global_delay or "180")),
    "trellis": int(os.environ.get("MOCK_TRELLIS_DELAY", _global_delay or "240")),
    "unirig": int(os.environ.get("MOCK_UNIRIG_DELAY", _global_delay or "240")),
    "masking": int(os.environ.get("MOCK_MASKING_DELAY", _global_delay or "60")),
}

DEFAULT_API_KEY = os.environ.get("API_KEY", "ever-pipeline-2026")
SERVICE_API_KEYS = {
    "trellis": os.environ.get("TRELLIS_API_KEY", DEFAULT_API_KEY),
    "unirig": os.environ.get("UNIRIG_API_KEY", DEFAULT_API_KEY),
    "masking": os.environ.get("MASKING_API_KEY", DEFAULT_API_KEY),
    "vton_flux": os.environ.get("VTON_FLUX_API_KEY", DEFAULT_API_KEY),
}

DEFAULT_SERVICE_DOMAINS = {
    "trellis": "paragraphic-unchromatic-livia.ngrok-free.dev",
    "unirig": "luther-carposporic-harshly.ngrok-free.dev",
    "masking": "intercavernous-precocious-macie.ngrok-free.dev",
    "vton_flux": "ike-unwaived-cleo.ngrok-free.dev",
}
SERVICE_DOMAINS = {
    "trellis": os.environ.get(
        "TRELLIS_NGROK_DOMAIN", DEFAULT_SERVICE_DOMAINS["trellis"]
    ),
    "unirig": os.environ.get("UNIRIG_NGROK_DOMAIN", DEFAULT_SERVICE_DOMAINS["unirig"]),
    "masking": os.environ.get(
        "MASKING_NGROK_DOMAIN", DEFAULT_SERVICE_DOMAINS["masking"]
    ),
    "vton_flux": os.environ.get(
        "VTON_FLUX_NGROK_DOMAIN", DEFAULT_SERVICE_DOMAINS["vton_flux"]
    ),
}
HOST_TO_SERVICE = {
    domain.lower(): service for service, domain in SERVICE_DOMAINS.items() if domain
}
VALID_SERVICES = frozenset({"trellis", "unirig", "masking", "vton_flux"})
ALLOWED_API_KEYS = {value for value in SERVICE_API_KEYS.values() if value}

JPEG_BYTES = base64.b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q=="
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _cleanup_tasks() -> None:
    now = time.time()
    expired = [
        task_id
        for task_id, task in _tasks.items()
        if now - task["_created_at_ts"] > TASK_TTL_SECONDS
    ]
    for task_id in expired:
        del _tasks[task_id]


def _require_auth(request: Request) -> None:
    if not ALLOWED_API_KEYS:
        return
    api_key = request.headers.get("X-API-Key")
    if api_key not in ALLOWED_API_KEYS:
        raise HTTPException(status_code=401, detail="Invalid API key")


def _resolve_health_service(request: Request) -> str:
    explicit = request.query_params.get("service") or request.headers.get(
        "X-Mock-Service"
    )
    if explicit in VALID_SERVICES:
        return explicit

    host = (request.headers.get("host") or "").split(":", 1)[0].lower()
    return HOST_TO_SERVICE.get(host, "mock")


def _safe_int(value: Any, default: int) -> int:
    try:
        return int(str(value))
    except (TypeError, ValueError):
        return default


def _safe_json_object(raw: Any) -> dict[str, Any]:
    if raw is None:
        return {}
    try:
        value = json.loads(str(raw))
    except (TypeError, ValueError, json.JSONDecodeError):
        return {}
    return value if isinstance(value, dict) else {}


def _pick_recommended_size(size_names: list[str]) -> str | None:
    preferred = ["M", "L", "S", "FREE", "ONE", "ONE_SIZE"]
    upper_names = {name.upper(): name for name in size_names}
    for candidate in preferred:
        if candidate in upper_names:
            return upper_names[candidate]
    if not size_names:
        return None
    return size_names[len(size_names) // 2]


def _build_glb_bytes(*, include_skinning: bool, include_vertex_color: bool) -> bytes:
    attributes: dict[str, int] = {"POSITION": 0}
    if include_skinning:
        attributes["JOINTS_0"] = 1
        attributes["WEIGHTS_0"] = 2
    if include_vertex_color:
        attributes["COLOR_0"] = 3

    document: dict[str, Any] = {
        "asset": {
            "version": "2.0",
            "generator": "ever-mock-server",
        },
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "meshes": [
            {
                "name": "mock_mesh",
                "primitives": [{"attributes": attributes, "mode": 4}],
            }
        ],
        "nodes": [{"name": "mesh_node", "mesh": 0}],
    }

    if include_skinning:
        document["nodes"][0]["skin"] = 0
        document["nodes"].append({"name": "root_joint"})
        document["skins"] = [{"name": "mock_skin", "joints": [1]}]

    json_bytes = json.dumps(document, ensure_ascii=True, separators=(",", ":")).encode(
        "utf-8"
    )
    padding = b" " * ((4 - (len(json_bytes) % 4)) % 4)
    json_chunk = json_bytes + padding

    header = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(json_chunk))
    chunk_header = struct.pack("<I4s", len(json_chunk), b"JSON")
    return header + chunk_header + json_chunk


TRELLIS_GLB_BYTES = _build_glb_bytes(include_skinning=False, include_vertex_color=False)
RIGGED_GLB_BYTES = _build_glb_bytes(include_skinning=True, include_vertex_color=False)
MASKED_GLB_BYTES = _build_glb_bytes(include_skinning=True, include_vertex_color=True)

_tasks: dict[str, dict[str, Any]] = {}


def _build_task_response(
    task_id: str, filename: str, media_type: str, metadata: dict[str, Any] | None = None
) -> dict[str, Any]:
    now_iso = _utc_now_iso()
    result: dict[str, Any] = {
        "filename": filename,
        "media_type": media_type,
        "download_url": f"/tasks/{task_id}/result",
        "size_bytes": 0,
    }
    if metadata:
        result["metadata"] = metadata

    task = {
        "task_id": task_id,
        "status": "completed",
        "created_at": now_iso,
        "started_at": now_iso,
        "completed_at": now_iso,
        "error": None,
        "service_instance_id": SERVICE_INSTANCE_ID,
        "result": result,
    }
    return task


def _create_task(
    service: str,
    *,
    payload: bytes,
    media_type: str,
    filename: str,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    task_id = str(uuid.uuid4())
    task = _build_task_response(task_id, filename, media_type, metadata)
    delay = SERVICE_DELAY_SECONDS.get(service, 0)
    now = time.time()
    task["service"] = service
    task["result"]["size_bytes"] = len(payload)
    task["_output_bytes"] = payload
    task["_media_type"] = media_type
    task["_created_at_ts"] = now
    task["_ready_at"] = now + delay
    # 딜레이가 0이면 즉시 completed, 아니면 running 상태로 시작
    if delay > 0:
        task["status"] = "running"
        task["completed_at"] = None
    if service == "vton_flux":
        task["image_url"] = f"/tasks/{task_id}/image"
    _tasks[task_id] = task
    return task


def _public_task(task: dict[str, Any]) -> dict[str, Any]:
    return {
        key: value
        for key, value in task.items()
        if not key.startswith("_") and key != "service"
    }


def _infer_category_from_name(filename: str) -> tuple[str, str]:
    lowered = filename.lower()
    if "dress" in lowered:
        return "dress", "dress"
    if "jacket" in lowered or "outer" in lowered or "coat" in lowered:
        return "jacket", "outer"
    if "pants" in lowered or "bottom" in lowered or "jean" in lowered:
        return "pants", "bottom"
    return "shirts", "top"


def _build_analyze_payload(form_data: dict[str, Any]) -> dict[str, Any]:
    garment = _safe_json_object(form_data.get("garment_json"))
    size_mapping = (
        garment.get("sizes") if isinstance(garment.get("sizes"), dict) else {}
    )
    size_names = [str(size_name) for size_name in size_mapping.keys()]
    recommended_size = _pick_recommended_size(size_names)

    gender = str(form_data.get("gender") or "male")
    operation = str(form_data.get("operation") or "replace")
    category_id = str(garment.get("category_id") or "shirts")
    nickname = str(garment.get("nickname") or category_id)

    base_prompt = (
        f"studio catalog photo, full body, {gender} model wearing {nickname}, "
        f"clean background, operation {operation}"
    )
    prompts = {
        size_name: f"{base_prompt}, size {size_name}" for size_name in size_names
    }
    fit_results = {
        size_name: {
            "fit_score": 0.92,
            "summary": f"Mock fit evaluation for size {size_name}",
        }
        for size_name in size_names
    }

    return {
        "body_type": "balanced",
        "fit_score": 0.92,
        "recommended_size": recommended_size,
        "prompt": prompts.get(recommended_size) or base_prompt,
        "prompts": prompts,
        "fit_results": fit_results,
        "category_id": category_id,
        "nickname": nickname,
        "operation": operation,
    }


def _response_for_task(task: dict[str, Any]) -> Response:
    headers = {
        "Content-Disposition": f'attachment; filename="{task["result"]["filename"]}"',
    }
    return Response(
        content=task["_output_bytes"], media_type=task["_media_type"], headers=headers
    )


app = FastAPI(title="Mock GPU Pipeline Server", docs_url="/docs")


@app.get("/")
async def root() -> dict[str, Any]:
    return {
        "status": "ok",
        "message": "Mock GPU pipeline server",
        "service_domains": SERVICE_DOMAINS,
    }


@app.get("/health")
async def health(request: Request) -> dict[str, Any]:
    _require_auth(request)
    _cleanup_tasks()
    service = _resolve_health_service(request)
    active_tasks = sum(
        1
        for task in _tasks.values()
        if task["status"] in {"queued", "waiting_gpu", "running"}
        and (service == "mock" or task.get("service") == service)
    )
    return {
        "status": "ok",
        "service": service,
        "service_instance_id": SERVICE_INSTANCE_ID,
        "started_at": STARTED_AT,
        "model_ready": True,
        "gpu": "Mock GPU",
        "vram_used_gb": 0.0,
        "vram_total_gb": 40.0,
        "active_tasks": active_tasks,
    }


@app.post("/generate")
async def generate(request: Request) -> JSONResponse:
    _require_auth(request)
    _cleanup_tasks()
    form = await request.form()

    if form.get("person_image") is not None:
        prompt = str(form.get("prompt") or "a person wearing a mock garment")
        width = _safe_int(form.get("width"), 768)
        height = _safe_int(form.get("height"), 1024)
        task = _create_task(
            "vton_flux",
            payload=JPEG_BYTES,
            media_type="image/jpeg",
            filename="vton_output.jpg",
            metadata={
                "prompt": prompt,
                "width": width,
                "height": height,
            },
        )
    elif form.get("image") is not None:
        task = _create_task(
            "trellis",
            payload=TRELLIS_GLB_BYTES,
            media_type="model/gltf-binary",
            filename="trellis_output.glb",
            metadata={
                "seed": _safe_int(form.get("seed"), 0),
                "randomize_seed": str(form.get("randomize_seed") or "true").lower()
                == "true",
                "steps": _safe_int(form.get("steps"), 12),
                "decimation_target": _safe_int(form.get("decimation_target"), 100000),
                "texture_size": _safe_int(form.get("texture_size"), 2048),
            },
        )
    else:
        raise HTTPException(
            status_code=400,
            detail="Unknown /generate request. Expected multipart field 'image' or 'person_image'.",
        )

    return JSONResponse(
        status_code=202,
        content={
            "task_id": task["task_id"],
            "status": "queued",
            "status_url": f"/tasks/{task['task_id']}",
            "result_url": f"/tasks/{task['task_id']}/result",
        },
    )


@app.post("/auto_rig")
async def auto_rig(request: Request) -> JSONResponse:
    _require_auth(request)
    _cleanup_tasks()
    form = await request.form()
    if form.get("input_glb") is None:
        raise HTTPException(
            status_code=400, detail="Missing multipart field 'input_glb'."
        )

    task = _create_task(
        "unirig",
        payload=RIGGED_GLB_BYTES,
        media_type="model/gltf-binary",
        filename="rigged_output.glb",
        metadata={
            "joint_count": 1,
            "merge_ok": True,
            "output_size_bytes": len(RIGGED_GLB_BYTES),
        },
    )
    return JSONResponse(
        status_code=202,
        content={
            "task_id": task["task_id"],
            "status": "queued",
            "status_url": f"/tasks/{task['task_id']}",
            "result_url": f"/tasks/{task['task_id']}/result",
        },
    )


@app.post("/mask_clothing")
async def mask_clothing(request: Request) -> JSONResponse:
    _require_auth(request)
    _cleanup_tasks()
    form = await request.form()
    if form.get("input_glb") is None:
        raise HTTPException(
            status_code=400, detail="Missing multipart field 'input_glb'."
        )

    task = _create_task(
        "masking",
        payload=MASKED_GLB_BYTES,
        media_type="model/gltf-binary",
        filename="masked_output.glb",
        metadata={
            "keep_ratio": 1.0,
            "hide_ratio": 0.0,
            "unique_groups": 1,
            "output_size_bytes": len(MASKED_GLB_BYTES),
        },
    )
    return JSONResponse(
        status_code=202,
        content={
            "task_id": task["task_id"],
            "status": "queued",
            "status_url": f"/tasks/{task['task_id']}",
            "result_url": f"/tasks/{task['task_id']}/result",
        },
    )


@app.post("/analyze")
async def analyze(request: Request) -> dict[str, Any]:
    _require_auth(request)
    form = await request.form()
    if form.get("person_image") is None:
        raise HTTPException(
            status_code=400, detail="Missing multipart field 'person_image'."
        )
    return _build_analyze_payload(dict(form))


@app.post("/recognize")
async def recognize(request: Request) -> dict[str, Any]:
    _require_auth(request)
    form = await request.form()
    garment_image = form.get("garment_image")
    if garment_image is None:
        raise HTTPException(
            status_code=400, detail="Missing multipart field 'garment_image'."
        )

    filename = getattr(garment_image, "filename", "mock_garment.jpg")
    category_id, category_name = _infer_category_from_name(filename)
    nickname = os.path.splitext(os.path.basename(filename))[0] or "mock_garment"
    return {
        "category_id": category_id,
        "category_name": category_name,
        "nickname": nickname,
        "attributes": {
            "color": "white",
            "pattern": "solid",
            "material": "cotton",
        },
    }


@app.get("/tasks/{task_id}")
async def get_task(task_id: str, request: Request) -> dict[str, Any]:
    _require_auth(request)
    _cleanup_tasks()
    task = _tasks.get(task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    # 딜레이 경과 시 completed로 전환
    if task["status"] == "running" and time.time() >= task.get("_ready_at", 0):
        task["status"] = "completed"
        task["completed_at"] = _utc_now_iso()
    return _public_task(task)


@app.get("/tasks/{task_id}/result")
async def get_task_result(task_id: str, request: Request) -> Response:
    _require_auth(request)
    _cleanup_tasks()
    task = _tasks.get(task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    # 딜레이 경과 시 completed로 전환
    if task["status"] == "running" and time.time() >= task.get("_ready_at", 0):
        task["status"] = "completed"
        task["completed_at"] = _utc_now_iso()
    if task["status"] != "completed":
        raise HTTPException(status_code=409, detail=f"Task not ready: {task['status']}")
    return _response_for_task(task)


@app.get("/tasks/{task_id}/image")
async def get_task_image(task_id: str, request: Request) -> Response:
    _require_auth(request)
    _cleanup_tasks()
    task = _tasks.get(task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.get("service") != "vton_flux":
        raise HTTPException(
            status_code=404, detail="Image result not available for this task"
        )
    return _response_for_task(task)


# 서비스별 ngrok 계정 (도메인 + auth token)
NGROK_ACCOUNTS = {
    "vton_flux": {
        "domain": "ike-unwaived-cleo.ngrok-free.dev",
        "auth_token": "38mG9NPH30DNOguu7Uk0hm3sB4f_jHawPbZqXhC7Bmgp3PK3",
    },
    "trellis": {
        "domain": "paragraphic-unchromatic-livia.ngrok-free.dev",
        "auth_token": "3BeCsWCZLhRbQsTz3FK5UNxMsYH_7CgReqZ2JdpDwMEBkcC18",
    },
    "unirig": {
        "domain": "luther-carposporic-harshly.ngrok-free.dev",
        "auth_token": "3BeCvjmnLzzADIi8vgdKc19ycID_2Gb5morRojfpfePkUTLxZ",
    },
    "masking": {
        "domain": "intercavernous-precocious-macie.ngrok-free.dev",
        "auth_token": "3BeEtjEp78zxBxgwBMAI6CbVc7O_tHrGCseYiwm6o1yXDpbo",
    },
}

_ngrok_procs: list[subprocess.Popen] = []


def _find_ngrok_binary() -> str | None:
    """pyngrok이 설치한 ngrok 바이너리를 찾는다."""
    try:
        from pyngrok.conf import PyngrokConfig
        path = PyngrokConfig().ngrok_path
        if os.path.exists(path):
            return path
    except Exception:
        pass
    # PATH에서 검색
    for cmd in ("ngrok", "ngrok.exe"):
        for d in os.environ.get("PATH", "").split(os.pathsep):
            full = os.path.join(d, cmd)
            if os.path.isfile(full):
                return full
    return None


def _start_ngrok_tunnels(port: int) -> list[tuple[str, str]]:
    """4개 서비스 도메인에 대해 각각 별도 ngrok 프로세스로 터널을 생성한다."""
    ngrok_bin = _find_ngrok_binary()
    if not ngrok_bin:
        print("ngrok binary not found. Install pyngrok: pip install pyngrok")
        return []

    tunnels: list[tuple[str, str]] = []
    for service, account in NGROK_ACCOUNTS.items():
        domain = account["domain"]
        token = account["auth_token"]

        cfg_path = os.path.join(tempfile.gettempdir(), f"ngrok_mock_{service}.yml")
        with open(cfg_path, "w") as f:
            f.write(f"version: 2\nauthtoken: {token}\n")

        try:
            proc = subprocess.Popen(
                [ngrok_bin, "http", str(port), "--domain", domain, "--config", cfg_path],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            _ngrok_procs.append(proc)
            tunnels.append((service, f"https://{domain}"))
            print(f"  {service}: pid={proc.pid} -> https://{domain}")
            time.sleep(2)
        except Exception as exc:
            print(f"  {service}: FAILED - {exc}")

    # 프로세스 생존 확인
    time.sleep(2)
    alive = 0
    for service, url in tunnels:
        proc = _ngrok_procs[tunnels.index((service, url))]
        if proc.poll() is None:
            alive += 1
        else:
            print(f"  WARNING: {service} tunnel died (rc={proc.returncode})")

    print(f"  {alive}/{len(tunnels)} tunnels alive")
    return tunnels


def main() -> None:
    parser = argparse.ArgumentParser(description="Mock GPU pipeline server")
    parser.add_argument("--port", type=int, default=SERVER_PORT)
    parser.add_argument("--no-ngrok", action="store_true")
    parser.add_argument("--host", type=str, default="127.0.0.1",
                        help="bind host (default: 127.0.0.1)")
    args = parser.parse_args()

    print("=" * 72)
    print("  Mock GPU Pipeline Server")
    print(f"  Local: http://{args.host}:{args.port}")
    print(f"  Instance: {SERVICE_INSTANCE_ID}")
    print(f"  Delays: {SERVICE_DELAY_SECONDS}")

    if not args.no_ngrok:
        print("  Starting ngrok tunnels...")
        tunnels = _start_ngrok_tunnels(args.port)
        if not tunnels:
            print("  ngrok failed; running locally only")
    else:
        print("  ngrok: skipped (--no-ngrok)")

    print("=" * 72)
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
