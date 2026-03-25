"""flux2-tpose mock Gradio 서버.

계약: /convert(front_image, back_image, guidance, num_steps, seed, out_w, out_h)
      → (front_tpose_image, back_tpose_image | None, info_text)
"""

import json
import os
import struct
import tempfile
import time

import gradio as gr
from PIL import Image

WORK_DIR = tempfile.mkdtemp(prefix="flux_mock_")
DELAY = float(os.getenv("MOCK_DELAY_SECONDS", "1"))


def _create_dummy_image(name: str, color: str, w: int = 1536, h: int = 1024) -> str:
    path = os.path.join(WORK_DIR, f"{name}.png")
    Image.new("RGB", (w, h), color).save(path)
    return path


FRONT_TPOSE = _create_dummy_image("tpose_front", "#E8E8E8")
BACK_TPOSE = _create_dummy_image("tpose_back", "#D0D0D0")


def convert_to_tpose(
    front_image,
    back_image=None,
    guidance: float = 2.5,
    num_steps: int = 8,
    seed: int = 42,
    out_w: int = 1536,
    out_h: int = 1024,
) -> tuple:
    """mock T-pose 변환."""
    time.sleep(DELAY)

    back_result = BACK_TPOSE if back_image is not None else None
    mode = "Front + Back" if back_result else "Front only"
    info = (
        f"Mode: {mode} | Time: {DELAY:.1f}s | {out_w}x{out_h} | "
        f"Steps: {num_steps} | Seed: {seed}\nMOCK"
    )
    return FRONT_TPOSE, back_result, info


with gr.Blocks(title="flux2-tpose MOCK") as demo:
    with gr.Row():
        front_input = gr.Image(label="Front", type="filepath")
        back_input = gr.Image(label="Back (optional)", type="filepath")
        guidance = gr.Slider(1.0, 10.0, value=2.5, label="Guidance")
        num_steps = gr.Slider(4, 50, value=8, step=1, label="Steps")
        seed = gr.Number(value=42, label="Seed", precision=0)
        out_w = gr.Radio([1024, 1280, 1536], value=1536, label="Width")
        out_h = gr.Radio([768, 1024], value=1024, label="Height")
    with gr.Row():
        front_output = gr.Image(label="Front T-pose")
        back_output = gr.Image(label="Back T-pose")
        info_output = gr.Textbox(label="Info")

    gr.Button("Convert").click(
        fn=convert_to_tpose,
        inputs=[front_input, back_input, guidance, num_steps, seed, out_w, out_h],
        outputs=[front_output, back_output, info_output],
        api_name="convert",
    )

if __name__ == "__main__":
    print(f"[flux-mock] delay={DELAY}s, work_dir={WORK_DIR}")
    demo.launch(server_name="0.0.0.0", server_port=7860, quiet=True)
