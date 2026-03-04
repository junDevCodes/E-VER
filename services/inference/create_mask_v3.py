#!/usr/bin/env python3
"""
Create properly formatted silhouette mask for Design2Cloth.

D2C sample data format:
  - 512x512 image
  - White silhouette centered, occupying ~10-40% of image area
  - Adequate black padding around silhouette

This script:
  1. rembg to extract alpha mask
  2. Crop to bounding box
  3. Resize to fit within center region (with padding)
  4. Output 512x512 binary mask matching D2C format

Usage:
    python create_mask_v3.py <input_image> [output_path]
"""
import sys
from pathlib import Path
import cv2
import numpy as np
from rembg import remove, new_session
from PIL import Image

input_path = Path(sys.argv[1])
output_path = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("test_output") / f"{input_path.stem}_mask_v3.png"
output_path.parent.mkdir(exist_ok=True)

assert input_path.exists(), f"Input not found: {input_path}"
print(f"Input: {input_path}")

# 1. Load and run rembg
img_pil = Image.open(str(input_path)).convert("RGB")
print(f"  Original size: {img_pil.size}")

print("  Running rembg (u2net)...")
session = new_session("u2net")
rgba = remove(img_pil, session=session, alpha_matting=False)
alpha = np.array(rgba)[:, :, 3]

# 2. Binary mask from alpha
binary = (alpha > 127).astype(np.uint8) * 255
print(f"  Raw mask white pixels: {np.count_nonzero(binary)} / {binary.size}")

# 3. Crop to bounding box of white region
coords = np.where(binary > 0)
if len(coords[0]) == 0:
    print("ERROR: No white pixels in mask!")
    sys.exit(1)

y_min, y_max = coords[0].min(), coords[0].max()
x_min, x_max = coords[1].min(), coords[1].max()
cropped = binary[y_min:y_max+1, x_min:x_max+1]
print(f"  Cropped: {cropped.shape[1]}x{cropped.shape[0]}")

# 4. Resize to fit in center of 512x512 with padding
# Target: silhouette should occupy ~40-50% of image height/width
# (similar to dress.png which has BBox 224x219 in 512x512 = ~43%)
OUTPUT_SIZE = 512
TARGET_RATIO = 0.45  # silhouette takes up 45% of image dimension

crop_h, crop_w = cropped.shape[:2]
max_dim = max(crop_h, crop_w)

# Scale so max dimension = TARGET_RATIO * OUTPUT_SIZE
target_px = int(TARGET_RATIO * OUTPUT_SIZE)
scale = target_px / max_dim
new_w = int(crop_w * scale)
new_h = int(crop_h * scale)

resized = cv2.resize(cropped, (new_w, new_h), interpolation=cv2.INTER_AREA)
print(f"  Resized: {new_w}x{new_h} (scale={scale:.3f})")

# 5. Place centered on 512x512 black canvas
canvas = np.zeros((OUTPUT_SIZE, OUTPUT_SIZE), dtype=np.uint8)
y_offset = (OUTPUT_SIZE - new_h) // 2
x_offset = (OUTPUT_SIZE - new_w) // 2
canvas[y_offset:y_offset+new_h, x_offset:x_offset+new_w] = resized

# Re-threshold after resize (interpolation may create gray pixels)
canvas = (canvas > 127).astype(np.uint8) * 255

# 6. Save as 3-channel
mask_3ch = cv2.merge([canvas, canvas, canvas])
cv2.imwrite(str(output_path), mask_3ch)

# 7. Verify
white_count = np.count_nonzero(canvas)
total = OUTPUT_SIZE * OUTPUT_SIZE
coords_out = np.where(canvas > 0)
y_min_o, y_max_o = coords_out[0].min(), coords_out[0].max()
x_min_o, x_max_o = coords_out[1].min(), coords_out[1].max()
bbox_w = x_max_o - x_min_o
bbox_h = y_max_o - y_min_o
cx = (x_min_o + x_max_o) // 2
cy = (y_min_o + y_max_o) // 2

print(f"\n=== Output: {output_path} ===")
print(f"  Size: {OUTPUT_SIZE}x{OUTPUT_SIZE}")
print(f"  White: {white_count}/{total} ({white_count/total*100:.1f}%)")
print(f"  BBox: ({x_min_o},{y_min_o})->({x_max_o},{y_max_o}) W={bbox_w} H={bbox_h}")
print(f"  BBox W/H: {bbox_w/bbox_h:.2f}")
print(f"  Center: ({cx}, {cy})")
print(f"  BBox/Image ratio: W={bbox_w/OUTPUT_SIZE:.2f} H={bbox_h/OUTPUT_SIZE:.2f}")

# Compare with reference
print(f"\n  Reference (dress.png):")
print(f"    White: 9.8%, BBox W=224 H=219, Center=(257,221)")
