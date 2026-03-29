#!/usr/bin/env bash
# trellis2 — 노트북은 .ipynb로 직접 관리
# Colab에서 trellis2.ipynb를 열고 순서대로 실행한다.
set -euo pipefail

RECIPE_DIR="$(cd "$(dirname "$0")" && pwd)"
NOTEBOOK="$RECIPE_DIR/../trellis2.ipynb"

if [ -f "$NOTEBOOK" ]; then
  echo "[OK] Notebook exists: $NOTEBOOK"
  echo "[INFO] Open this notebook in Google Colab and run all cells."
else
  echo "[ERROR] Notebook not found: $NOTEBOOK"
  exit 1
fi
