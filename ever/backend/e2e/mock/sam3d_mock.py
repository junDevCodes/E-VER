"""SAM3D body-avatar mock Gradio 서버.

계약: /generate(input_photo)
      → (glb_file | None, metadata_dict | None, status_text)
"""

import json
import os
import struct
import tempfile
import time

import gradio as gr

WORK_DIR = tempfile.mkdtemp(prefix="sam3d_mock_")
DELAY = float(os.getenv("MOCK_DELAY_SECONDS", "2"))


def _create_dummy_glb(path: str) -> str:
    """skin 정보를 포함하지 않는 최소 유효 GLB (avatar placeholder)."""
    gltf = json.dumps({
        "asset": {"version": "2.0", "generator": "e2e-mock-sam3d"},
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
    while len(gltf) % 4 != 0:
        gltf += b" "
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


DUMMY_GLB = _create_dummy_glb(os.path.join(WORK_DIR, "mock_avatar.glb"))


def generate(input_image) -> tuple:
    """mock avatar 생성."""
    time.sleep(DELAY)

    size_kb = os.path.getsize(DUMMY_GLB) // 1024 or 1
    metadata = {
        "shape_params": [0.0] * 45,
        "vertices": 18439,
        "glb_vertices": 19455,
        "joints": 126,
        "skinning_verified": True,
        "method": "personalized",
        "elapsed_seconds": round(DELAY, 1),
        "file_size_kb": size_kb,
        "shape_applied": True,
        "bones_repositioned": True,
        "glb_position_verified": True,
        "glb_bbox_diff": 0.0,
        "glb_centroid_diff": 0.01,
        "matched_fbx": "lod1.fbx",
        "vertex_hash": "e2emock00000",
        "mhr_tail_l2": 1.0,
    }
    status = (
        f"Inference: {DELAY:.1f}s | Total: {DELAY:.1f}s\n"
        f"Vertices: 18439 (GLB: 19455) | Joints: 126 | Skins: PASS\n"
        "MOCK"
    )
    return DUMMY_GLB, metadata, status


with gr.Blocks(title="SAM3D MOCK") as demo:
    with gr.Row():
        input_image = gr.Image(label="Input Photo", type="numpy")
        run_btn = gr.Button("Generate Avatar", variant="primary")
    with gr.Row():
        output_file = gr.File(label="Rigged GLB")
        output_status = gr.Textbox(label="Status", lines=5)
        metadata_output = gr.JSON(label="Metadata", visible=False)

    run_btn.click(
        fn=generate,
        inputs=[input_image],
        outputs=[output_file, metadata_output, output_status],
        api_name="generate",
    )

if __name__ == "__main__":
    print(f"[sam3d-mock] delay={DELAY}s, work_dir={WORK_DIR}")
    demo.queue(max_size=1)
    demo.launch(server_name="0.0.0.0", server_port=7860, quiet=True)
