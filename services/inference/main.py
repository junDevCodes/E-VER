"""
AR-VTON Inference Server.

Run (local):
    cd services/inference
    pip install -r requirements.txt
    uvicorn main:app --reload --port 8000

Run (network, for remote frontend):
    uvicorn main:app --host 0.0.0.0 --port 8000

Endpoints:
    GET  /health               → Health check
    POST /api/convert-garment  → 2D garment image → rigged 3D GLB
    WS   /ws/tryon             → Real-time frame processing (legacy)
"""

import io
import logging
import os
import socket
import time

from fastapi import FastAPI, File, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from PIL import Image, ImageDraw, ImageFont

from vton_adapter import process_frame

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="AR-VTON Inference", version="0.3.0")

# CORS — allow all origins for cross-machine dev (frontend PC ↔ backend laptop)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def _log_network_info():
    """Log network info so users can find the backend URL."""
    hostname = socket.gethostname()
    try:
        local_ip = socket.gethostbyname(hostname)
    except socket.gaierror:
        local_ip = "unknown"
    port = os.getenv("UVICORN_PORT", "8000")
    logger.info("=== AR-VTON Backend ===")
    logger.info("  Hostname : %s", hostname)
    logger.info("  Local IP : %s", local_ip)
    logger.info("  Endpoint : http://%s:%s", local_ip, port)
    logger.info("  Health   : http://%s:%s/health", local_ip, port)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/api/convert-garment")
async def convert_garment(image: UploadFile = File(...)):
    """
    Convert a 2D garment image to a rigged 3D GLB model.

    Pipeline:
    1. 2D→3D mesh conversion (Design2Cloth or TripoSR fallback)
    2. Texture extraction (Fabric Diffusion or simple projection)
    3. Auto-rigging (VRM skeleton bone weight transfer)
    4. GLB export

    Returns: application/octet-stream (binary GLB)
    """
    t0 = time.perf_counter()

    # Read uploaded image
    image_bytes = await image.read()
    pil_image = Image.open(io.BytesIO(image_bytes)).convert("RGB")

    logger.info(
        "Received garment image: %dx%d (%d bytes)",
        pil_image.width,
        pil_image.height,
        len(image_bytes),
    )

    try:
        # Step 1: 2D → 3D mesh
        from garment_converter.converter import get_converter

        converter = get_converter()
        mesh_result = converter.convert(pil_image)
        logger.info(
            "Mesh conversion done: %d vertices, %d faces",
            len(mesh_result.vertices),
            len(mesh_result.faces),
        )

        # Step 2: Texture extraction
        from garment_converter.texture_extractor import extract_texture

        tex_result = extract_texture(pil_image, mesh_result)
        logger.info("Texture extraction done")

        # Step 3: Auto-rigging
        from garment_converter.auto_rigger import auto_rig_garment

        rigged = auto_rig_garment(mesh_result)
        logger.info("Auto-rigging done: %d bones", len(rigged.skeleton.bone_names))

        # Step 4: GLB export
        from garment_converter.glb_exporter import export_glb

        glb_bytes = export_glb(
            rigged,
            diffuse_texture=tex_result.diffuse,
            normal_texture=tex_result.normal,
        )

        elapsed = time.perf_counter() - t0
        logger.info("GLB export done: %d bytes in %.2fs", len(glb_bytes), elapsed)

        return Response(
            content=glb_bytes,
            media_type="model/gltf-binary",
            headers={
                "Content-Disposition": "attachment; filename=garment.glb",
                "X-Processing-Time-Ms": str(int(elapsed * 1000)),
            },
        )

    except Exception as e:
        logger.exception("Garment conversion failed")
        return Response(
            content=f'{{"error": "{str(e)}"}}',
            media_type="application/json",
            status_code=500,
        )


@app.websocket("/ws/tryon")
async def ws_tryon(ws: WebSocket):
    """
    Receives JPEG/PNG frames from the client.
    Returns processed frames (currently: echo with debug overlay).
    """
    await ws.accept()
    frame_count = 0

    try:
        while True:
            data = await ws.receive_bytes()
            t0 = time.perf_counter()

            # Use the pluggable adapter (currently a mock)
            result_bytes = process_frame(
                frame_bytes=data,
                garment_bytes=None,
                meta={"frame_id": frame_count},
            )

            elapsed_ms = (time.perf_counter() - t0) * 1000

            # Draw debug info on the result frame
            img = Image.open(io.BytesIO(result_bytes))
            draw = ImageDraw.Draw(img)
            try:
                font = ImageFont.load_default()
            except Exception:
                font = None
            text = f"Server frame #{frame_count}  proc={elapsed_ms:.1f}ms"
            draw.text((10, 10), text, fill=(0, 255, 0), font=font)

            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=80)

            await ws.send_bytes(buf.getvalue())
            frame_count += 1

    except WebSocketDisconnect:
        pass
