"""
VTON processing adapter.

This module provides a single entry point for frame processing.
Replace the mock implementation with a real model (SwiftTry, CatVTON, etc.)
when ready.

Interface contract:
    process_frame(frame_bytes, garment_bytes, meta) -> bytes
"""

from typing import Any


def process_frame(
    frame_bytes: bytes,
    garment_bytes: bytes | None,
    meta: dict[str, Any] | None = None,
) -> bytes:
    """
    Process a single video frame for virtual try-on.

    Args:
        frame_bytes: Input frame as JPEG/PNG bytes.
        garment_bytes: Garment image bytes (None if not set yet).
        meta: Optional metadata dict (frame_id, pose data, etc.)

    Returns:
        Processed frame as JPEG/PNG bytes.

    TODO:
        - Load a VTON model (SwiftTry / CatVTON / IDM-VTON).
        - Run pose estimation (MediaPipe / OpenPose).
        - Run garment warping + blending.
        - Return the composited frame.
    """
    # MVP: echo the input frame unchanged
    return frame_bytes
