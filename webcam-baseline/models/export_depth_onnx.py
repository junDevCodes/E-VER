#!/usr/bin/env python3
"""Export Depth Anything V2 Metric Indoor Small to ONNX for browser deployment.

Usage:
    pip install torch transformers onnx onnxruntime onnxscript
    python export_depth_onnx.py

Output:
    ./depth-anything-v2-metric-indoor-small.onnx  (≈50 MB)

The exported model accepts [1, 3, 518, 518] float32 input (ImageNet-normalized)
and returns [1, 1, 518, 518] float32 metric depth in meters.
"""

import argparse
import sys
from pathlib import Path


def export_via_optimum(output_path: str) -> None:
    """Export using HuggingFace Optimum (preferred method)."""
    from optimum.onnxruntime import ORTModelForDepthEstimation

    model_id = "depth-anything/Depth-Anything-V2-Metric-Indoor-Small-hf"
    print(f"[1/3] Loading model: {model_id}")
    model = ORTModelForDepthEstimation.from_pretrained(
        model_id, export=True
    )
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    print(f"[2/3] Saving ONNX to: {out}")
    model.save_pretrained(out.parent)
    # Optimum saves as model.onnx in the directory; rename if needed
    optimum_out = out.parent / "model.onnx"
    if optimum_out.exists() and optimum_out != out:
        optimum_out.rename(out)
    print(f"[3/3] Done: {out} ({out.stat().st_size / 1e6:.1f} MB)")


def export_via_torch(output_path: str) -> None:
    """Export using PyTorch + manual ONNX export (fallback)."""
    import torch
    from transformers import AutoModelForDepthEstimation

    model_id = "depth-anything/Depth-Anything-V2-Metric-Indoor-Small-hf"
    print(f"[1/4] Loading model: {model_id}")
    model = AutoModelForDepthEstimation.from_pretrained(model_id)
    model.eval()

    print("[2/4] Creating dummy input (1, 3, 518, 518)")
    dummy = torch.randn(1, 3, 518, 518)

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    print(f"[3/4] Exporting to ONNX: {out}")

    # PyTorch >= 2.6 requires dynamo=False for legacy TorchScript export,
    # otherwise it requires onnxscript. Try dynamo=False first.
    try:
        torch.onnx.export(
            model,
            dummy,
            str(out),
            input_names=["pixel_values"],
            output_names=["predicted_depth"],
            dynamic_axes={
                "pixel_values": {0: "batch"},
                "predicted_depth": {0: "batch"},
            },
            opset_version=17,
            dynamo=False,
        )
    except TypeError:
        # Older PyTorch without dynamo parameter
        torch.onnx.export(
            model,
            dummy,
            str(out),
            input_names=["pixel_values"],
            output_names=["predicted_depth"],
            dynamic_axes={
                "pixel_values": {0: "batch"},
                "predicted_depth": {0: "batch"},
            },
            opset_version=17,
        )
    print(f"[4/4] Done: {out} ({out.stat().st_size / 1e6:.1f} MB)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        default="./depth-anything-v2-metric-indoor-small.onnx",
        help="Output ONNX file path",
    )
    parser.add_argument(
        "--method",
        choices=["optimum", "torch"],
        default="optimum",
        help="Export method (default: optimum)",
    )
    args = parser.parse_args()

    if args.method == "optimum":
        try:
            export_via_optimum(args.output)
        except ImportError:
            print("optimum not installed, falling back to torch export")
            export_via_torch(args.output)
    else:
        export_via_torch(args.output)


if __name__ == "__main__":
    main()
