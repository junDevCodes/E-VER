#!/bin/bash

set -euo pipefail

# 의류 GLB 최적화/리깅 실행 스크립트
# 사용법: ./run_rig.sh [input.glb] [output.glb] [target_faces] [category]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"

INPUT="${1:-$PROJECT_ROOT/data/assets/glb/sample_garment.glb}"
OUTPUT="${2:-$PROJECT_ROOT/data/assets/rigged/sample_garment_rigged.glb}"
TARGET_FACES="${3:-5000}"
CATEGORY="${4:-dress}"

echo "=== AR-VTON Optimize + Rig ==="
echo "Input:  $INPUT"
echo "Output: $OUTPUT"
echo "Target faces: $TARGET_FACES"
echo "Category: $CATEGORY"

if [ ! -f "$INPUT" ]; then
    echo "ERROR: 입력 GLB를 찾을 수 없습니다: $INPUT"
    exit 1
fi

if [ -n "${BLENDER_PATH:-}" ] && command -v "$BLENDER_PATH" >/dev/null 2>&1; then
    BLENDER="$(command -v "$BLENDER_PATH")"
elif [ -n "${BLENDER_PATH:-}" ] && [ -f "$BLENDER_PATH" ]; then
    BLENDER="$BLENDER_PATH"
elif command -v blender >/dev/null 2>&1; then
    BLENDER="blender"
else
    BLENDER=""

    for base_dir in "/mnt/c/Program Files/Blender Foundation" "/c/Program Files/Blender Foundation"; do
        for version in 4.4 4.3 4.2 4.1 4.0; do
            candidate="$base_dir/Blender $version/blender.exe"
            if [ -f "$candidate" ]; then
                BLENDER="$candidate"
                break 2
            fi
        done
    done

    if [ -z "$BLENDER" ]; then
        for version in 4.4 4.3 4.2 4.1 4.0; do
            candidate="C:/Program Files/Blender Foundation/Blender $version/blender.exe"
            if [ -f "$candidate" ]; then
                BLENDER="$candidate"
                break
            fi
        done
    fi
fi

if [ -z "$BLENDER" ]; then
    echo "ERROR: Blender를 찾을 수 없습니다. Blender 4.0+ 설치 후 다시 실행하세요."
    echo "Fallback: frontend/src/lib/rigging/simpleSkinning.ts 를 사용하세요."
    exit 1
fi

echo "Blender: $BLENDER"

mkdir -p "$(dirname "$OUTPUT")"

"$BLENDER" --background --python "$SCRIPT_DIR/optimize_and_rig_proximity.py" -- --input "$INPUT" --output "$OUTPUT" --target-faces "$TARGET_FACES" --category "$CATEGORY"

if [ ! -s "$OUTPUT" ]; then
    echo "ERROR: 출력 GLB가 생성되지 않았거나 비어 있습니다: $OUTPUT"
    exit 1
fi

echo "=== Optimize + Rig complete! ==="
echo "Output: $OUTPUT"
