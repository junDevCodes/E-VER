"""TRELLIS.2 mock Gradio 서버.

계약: /generate(input_image, seed, randomize_seed, steps, ss_guidance,
               slat_guidance, tex_guidance, decimation_target, texture_size)
      → (glb_file_path, metadata_dict)
"""

import json
import os
import struct
import tempfile
import time

import gradio as gr

WORK_DIR = tempfile.mkdtemp(prefix="trellis_mock_")
DELAY = float(os.getenv("MOCK_DELAY_SECONDS", "1"))


def _create_dummy_glb(path: str) -> str:
    """최소 유효 GLB 2.0 파일을 생성한다."""
    gltf = json.dumps({
        "asset": {"version": "2.0", "generator": "e2e-mock"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
        "accessors": [{
            "bufferView": 0, "componentType": 5126,
            "count": 3, "type": "VEC3",
            "max": [1, 1, 0], "min": [0, 0, 0],
        }],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 36}],
        "buffers": [{"byteLength": 36}],
    }).encode("utf-8")
    # 4-byte 정렬
    while len(gltf) % 4 != 0:
        gltf += b" "
    # 삼각형 1개 (3 vertices)
    bin_data = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    total = 12 + 8 + len(gltf) + 8 + len(bin_data)
    with open(path, "wb") as f:
        f.write(b"glTF")
        f.write(struct.pack("<II", 2, total))
        f.write(struct.pack("<II", len(gltf), 0x4E4F534A))
        f.write(gltf)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942))
        f.write(bin_data)
    return path


DUMMY_GLB = _create_dummy_glb(os.path.join(WORK_DIR, "mock_garment.glb"))
_COUNTER = 0


def generate(
    input_image,
    seed: int = 0,
    randomize_seed: bool = True,
    steps: int = 12,
    ss_guidance: float = 7.5,
    slat_guidance: float = 7.5,
    tex_guidance: float = 1.0,
    decimation_target: int = 300000,
    texture_size: int = 2048,
) -> tuple:
    """mock 3D 생성."""
    global _COUNTER
    _COUNTER += 1
    time.sleep(DELAY)

    metadata = {
        "raw_vertices": 1000,
        "raw_faces": 2000,
        "decimation_target": int(decimation_target),
        "texture_size": int(texture_size),
        "export_file_size_kb": os.path.getsize(DUMMY_GLB) // 1024,
        "elapsed_seconds": round(DELAY, 1),
        "seed": int(seed) if not randomize_seed else _COUNTER,
        "steps": int(steps),
    }
    return DUMMY_GLB, metadata


with gr.Blocks(title="TRELLIS.2 MOCK") as demo:
    with gr.Row():
        input_image = gr.Image(label="Input", type="filepath")
        seed = gr.Number(value=0, label="Seed")
        randomize_seed = gr.Checkbox(value=True, label="Randomize")
        steps = gr.Slider(1, 50, value=12, step=1, label="Steps")
        ss_guidance = gr.Slider(0, 20, value=7.5, label="SS Guidance")
        slat_guidance = gr.Slider(0, 20, value=7.5, label="SLAT Guidance")
        tex_guidance = gr.Slider(0, 10, value=1.0, label="Tex Guidance")
        decimation_target = gr.Number(value=300000, label="Decimation")
        texture_size = gr.Number(value=2048, label="Texture Size")
    with gr.Row():
        glb_output = gr.File(label="GLB")
        meta_output = gr.JSON(label="Metadata")

    gr.Button("Generate").click(
        fn=generate,
        inputs=[
            input_image, seed, randomize_seed, steps,
            ss_guidance, slat_guidance, tex_guidance,
            decimation_target, texture_size,
        ],
        outputs=[glb_output, meta_output],
        api_name="generate",
    )

if __name__ == "__main__":
    print(f"[trellis-mock] delay={DELAY}s, work_dir={WORK_DIR}")
    demo.launch(server_name="0.0.0.0", server_port=7860, quiet=True)
