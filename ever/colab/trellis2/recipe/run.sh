#!/usr/bin/env bash
# Run trellis2 recipe — generates Colab notebook
set -euo pipefail

RECIPE_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$RECIPE_DIR/../.." && pwd)"

echo "[run] Recipe: trellis2"
echo "[run] Generating Colab notebook..."
python "$REPO_ROOT/tools/generate_notebook.py" trellis2
echo "[run] Done. Check outputs/notebooks/trellis2.ipynb"
