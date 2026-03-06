#!/usr/bin/env bash
set -e
export PATH="$HOME/.local/bin:$PATH"
source "$HOME/ar-vton-venv/bin/activate"

INFER="/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104/services/inference"
PROJ="/mnt/c/Users/SSAFY/Desktop/gitlab/3DTest/S14P21M104"

mkdir -p "${INFER}/test_output/preprocess"
mkdir -p "${INFER}/test_output/debug"

echo "=== Step 1: Preprocess garment ==="
python "${INFER}/preprocess_garment.py" "${PROJ}/image.jpg" "${INFER}/test_output/preprocess/image_clean.png"
