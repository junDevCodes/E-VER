#!/usr/bin/env python3
"""
Create proper silhouette mask from garment photo for Design2Cloth.

D2C expects: white silhouette on black background (512x512).
This script uses rembg to extract the garment alpha channel,
then creates a binary mask where garment=white, background=black.

Usage:
    python create_mask.py <input_image> [output_path]
"""
import sys
from pathlib import Path
import cv2
import numpy as np
from rembg import remove, new_session
from PIL import Image

input_path = Path(sys.argv[1])
output_path = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("test_output") / f"{input_path.stem}_mask_v2.png"
output_path.parent.mkdir(exist_ok=True)

assert input_path.exists(), f"Input not found: {input_path}"

print(f"Input: {input_path}")

# Load image
img_pil = Image.open(str(input_path)).convert("RGB")
print(f"  Size: {img_pil.size}")

# Use rembg to get RGBA (alpha = garment mask)
print("  Running rembg (u2net)...")
session = new_session("u2net")
result = remove(img_pil, session=session, alpha_matting=False)

# Extract alpha channel as the silhouette mask
alpha = np.array(result)[:, :, 3]  # RGBA → alpha
print(f"  Alpha range: {alpha.min()} ~ {alpha.max()}")
print(f"  Non-zero alpha pixels: {np.count_nonzero(alpha)}")

# Threshold alpha to binary mask
mask = (alpha > 127).astype(np.uint8) * 255
print(f"  Binary mask white pixels: {np.count_nonzero(mask)} / {mask.size}")

# Resize to 512x512 (same as D2C sample data)
mask_resized = cv2.resize(mask, (512, 512), interpolation=cv2.INTER_NEAREST)

# Save as 3-channel for D2C (it reads BGR)
mask_3ch = cv2.merge([mask_resized, mask_resized, mask_resized])
cv2.imwrite(str(output_path), mask_3ch)
print(f"  Saved: {output_path} ({mask_resized.shape})")

# Verify shape profile
white = mask_resized > 127
rows = np.any(white, axis=1)
cols = np.any(white, axis=0)
if rows.any() and cols.any():
    rmin, rmax = np.where(rows)[0][[0, -1]]
    cmin, cmax = np.where(cols)[0][[0, -1]]
    w = cmax - cmin
    h = rmax - rmin
    print(f"  Bounding box: ({cmin},{rmin})→({cmax},{rmax}), W={w}, H={h}, W/H={w/h:.2f}")
    for q in [0.0, 0.25, 0.5, 0.75, 1.0]:
        row = rmin + int(q * h)
        if row < 512:
            row_data = white[row, :]
            if row_data.any():
                left = np.where(row_data)[0][0]
                right = np.where(row_data)[0][-1]
                print(f"    {q*100:.0f}%: width={right-left}")
            else:
                print(f"    {q*100:.0f}%: no white")
