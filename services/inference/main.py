"""
AR-VTON Inference Server (MVP mock).

Run:
    cd services/inference
    pip install -r requirements.txt
    uvicorn main:app --reload --port 8000
"""

import io
import time

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from PIL import Image, ImageDraw, ImageFont

from vton_adapter import process_frame

app = FastAPI(title="AR-VTON Inference", version="0.1.0")


@app.get("/health")
async def health():
    return {"status": "ok"}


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
