#!/usr/bin/env bash
# Install dependencies for trellis2 recipe
# NOTE: This is for local/reference use only.
# Colab execution uses the notebook manifest (condacolab + staged install).
# See notebook_manifest.yaml for the actual Colab install sequence.
set -euo pipefail

RECIPE_DIR="$(cd "$(dirname "$0")" && pwd)"
REQ_FILE="${1:-requirements_opt1.txt}"

echo "[install] Recipe: trellis2"
echo "[install] NOTE: For Colab, use the generated notebook instead."
echo "[install] Installing from $REQ_FILE ..."
pip install -q -r "$RECIPE_DIR/$REQ_FILE"
echo "[install] Done."
