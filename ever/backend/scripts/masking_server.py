"""
Clothing Masking Gradio Server

Runs clothing_mask_v4 as a Gradio endpoint.
Input: rigged GLB → Output: masked GLB (upper clothing only visible)

Usage:
  python masking_server.py [--port 7861]

Backend connects via:
  MASKING_GRADIO_URL=http://localhost:7861
"""
import gradio as gr
import json, os, sys, shutil, tempfile, time, uuid
from pathlib import Path

# Add scripts dir to path
SCRIPT_DIR = Path(__file__).parent
sys.path.insert(0, str(SCRIPT_DIR))

def mask_clothing(input_file):
    """
    API contract (matches Trellis/UniRig pattern):
      Input:  rigged .glb file
      Output: (masked_glb_file, metadata_json, status_text)
    """
    t0 = time.time()
    meta = {
        "elapsed_seconds": 0,
        "output_size_bytes": 0,
        "keep_ratio": 0,
        "hide_ratio": 0,
        "unique_groups": 0,
        "voted_ratio": 0,
        "input_filename": "",
    }

    try:
        if input_file is None:
            return None, json.dumps(meta), "No file uploaded."

        input_path = Path(input_file)
        meta["input_filename"] = input_path.name

        if input_path.suffix.lower() != ".glb":
            return None, json.dumps(meta), f"Only .glb supported (got '{input_path.suffix}')."

        # Per-request workdir
        job_id = str(uuid.uuid4())[:8]
        job_dir = Path(tempfile.gettempdir()) / "masking_jobs" / job_id
        job_dir.mkdir(parents=True, exist_ok=True)

        output_path = job_dir / "masked.glb"
        debug_dir = job_dir / "debug"
        debug_dir.mkdir(exist_ok=True)

        # Run v4 masking
        from clothing_mask_v4 import main as _v4_main

        # Override sys.argv for v4
        orig_argv = sys.argv
        sys.argv = ["clothing_mask_v4.py", str(input_path), str(output_path), str(debug_dir)]

        try:
            _v4_main()
        finally:
            sys.argv = orig_argv

        if not output_path.exists():
            meta["elapsed_seconds"] = round(time.time() - t0, 1)
            return None, json.dumps(meta), "Masking failed: output not generated."

        # Read metrics from v4
        metrics_path = debug_dir / "metrics.json"
        if metrics_path.exists():
            with open(metrics_path) as f:
                v4_metrics = json.load(f)
            meta.update({
                "unique_groups": v4_metrics.get("unique_groups", 0),
                "voted_ratio": round(1 - v4_metrics.get("unvoted_ratio", 0), 4),
                "keep_ratio": round(v4_metrics.get("keep_groups", 0) / max(v4_metrics.get("unique_groups", 1), 1), 4),
                "hide_ratio": round(v4_metrics.get("hide_groups", 0) / max(v4_metrics.get("unique_groups", 1), 1), 4),
            })

        meta["elapsed_seconds"] = round(time.time() - t0, 1)
        meta["output_size_bytes"] = output_path.stat().st_size

        return str(output_path), json.dumps(meta), f"OK | {meta['elapsed_seconds']}s | {meta['output_size_bytes']//1024} KB | keep={meta['keep_ratio']*100:.0f}%"

    except Exception as e:
        import traceback
        meta["elapsed_seconds"] = round(time.time() - t0, 1)
        return None, json.dumps(meta), f"Error: {e}\n{traceback.format_exc()[-500:]}"


with gr.Blocks(title="Clothing Masking") as demo:
    gr.Markdown("# Clothing Masking: Upper-body Only\nUpload rigged GLB → get masked GLB (upper clothing visible)")
    with gr.Row():
        with gr.Column():
            inp = gr.File(label="Rigged GLB")
            btn = gr.Button("Mask", variant="primary")
        with gr.Column():
            out_file = gr.File(label="Masked GLB")
            out_meta = gr.Textbox(label="Metadata (JSON)", lines=3)
            out_status = gr.Textbox(label="Status", lines=2)
    btn.click(fn=mask_clothing, inputs=[inp], outputs=[out_file, out_meta, out_status], api_name="mask_clothing")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=7861)
    parser.add_argument("--share", action="store_true")
    args = parser.parse_args()

    demo.launch(server_port=args.port, share=args.share)
