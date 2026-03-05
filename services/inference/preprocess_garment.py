#!/usr/bin/env python3
"""
Preprocess garment image for Hunyuan3D:
1. Remove background (rembg)
2. Inpaint logo/graphic area with surrounding garment color (cv2 inpaint)
3. Place on white background
4. Output clean image ready for 3D generation

This prevents logos/graphics from being interpreted as separate objects
or causing holes in the generated 3D mesh.

Usage:
    python preprocess_garment.py [input_image] [output_image]
"""
import sys
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
BASE_OUTPUT = SCRIPT_DIR / "test_output"
PREPROCESS_DIR = BASE_OUTPUT / "preprocess"
DEBUG_DIR = BASE_OUTPUT / "debug"
PREPROCESS_DIR.mkdir(parents=True, exist_ok=True)
DEBUG_DIR.mkdir(parents=True, exist_ok=True)

input_path = Path(sys.argv[1]) if len(sys.argv) > 1 else SCRIPT_DIR.parent.parent / "cloth.jpg"
output_path = Path(sys.argv[2]) if len(sys.argv) > 2 else PREPROCESS_DIR / "cloth_clean.png"

assert input_path.exists(), f"Input not found: {input_path}"

print("=" * 60)
print(" Garment Preprocessing for 3D Generation")
print(f" Input: {input_path.name}")
print("=" * 60)

# Step 1: Remove background
print("\n[1] Removing background...")
t0 = time.time()

from rembg import remove, new_session
session = new_session("u2net")
img = Image.open(str(input_path)).convert("RGB")
rgba = remove(img, session=session, alpha_matting=False)
alpha = np.array(rgba)[:, :, 3]
garment_mask = alpha > 127  # True = garment area

print(f"  Done in {time.time() - t0:.1f}s")
print(f"  Garment pixels: {garment_mask.sum():,} / {garment_mask.size:,}")

# Step 2: Detect logo/graphic region
print("\n[2] Detecting logo/graphic region...")
t0 = time.time()

img_rgb = np.array(img)
img_lab = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2LAB)

# Get garment-only pixels
garment_pixels_lab = img_lab[garment_mask]

# The garment is mostly one color (black hoodie).
# Logo/graphic pixels differ significantly from the dominant color.
# Use L channel (lightness) and a/b channels to detect outliers.
median_lab = np.median(garment_pixels_lab, axis=0)

# Distance from median color in LAB space
diff = np.zeros(img_lab.shape[:2], dtype=np.float32)
diff[garment_mask] = np.sqrt(np.sum((garment_pixels_lab.astype(np.float32) - median_lab) ** 2, axis=1))

# Threshold: pixels that are significantly different from the dominant garment color
# For a black hoodie with a colorful logo, threshold ~30 in LAB space works well
threshold = 30.0
logo_mask = (diff > threshold) & garment_mask

# Clean up: morphological operations to get a solid logo region
kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
logo_mask_uint8 = logo_mask.astype(np.uint8) * 255
logo_mask_uint8 = cv2.morphologyEx(logo_mask_uint8, cv2.MORPH_CLOSE, kernel, iterations=2)
logo_mask_uint8 = cv2.morphologyEx(logo_mask_uint8, cv2.MORPH_DILATE, kernel, iterations=1)

logo_pixel_count = (logo_mask_uint8 > 0).sum()
print(f"  Logo pixels detected: {logo_pixel_count:,}")
print(f"  Logo area: {logo_pixel_count / garment_mask.sum() * 100:.1f}% of garment")
print(f"  Done in {time.time() - t0:.1f}s")

# Save logo mask for debugging
cv2.imwrite(str(DEBUG_DIR / "debug_logo_mask.png"), logo_mask_uint8)

# Step 3: Inpaint logo area with garment color
print("\n[3] Inpainting logo area...")
t0 = time.time()

# Use cv2 inpaint (Telea method) to fill logo area with surrounding color
inpainted = cv2.inpaint(
    cv2.cvtColor(img_rgb, cv2.COLOR_RGB2BGR),
    logo_mask_uint8,
    inpaintRadius=20,
    flags=cv2.INPAINT_TELEA,
)
inpainted_rgb = cv2.cvtColor(inpainted, cv2.COLOR_BGR2RGB)

print(f"  Done in {time.time() - t0:.1f}s")

# Step 4: Composite on white background
print("\n[4] Compositing on white background...")

# Use original alpha mask to composite garment on white
white_bg = np.full_like(img_rgb, 255)
alpha_f = (alpha / 255.0)[:, :, np.newaxis]
result = (inpainted_rgb * alpha_f + white_bg * (1 - alpha_f)).astype(np.uint8)

# Save result
result_img = Image.fromarray(result)
result_img.save(str(output_path))
print(f"  Saved: {output_path}")

# Also save intermediate for comparison
Image.fromarray(inpainted_rgb).save(str(DEBUG_DIR / "debug_inpainted.png"))

print(f"\n{'=' * 60}")
print(f" DONE — Clean garment image ready for 3D generation")
print(f" Output: {output_path}")
print(f"{'=' * 60}")
