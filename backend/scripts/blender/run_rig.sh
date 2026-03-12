#!/bin/bash

set -euo pipefail

# 의류 GLB 최적화/리깅 실행 스크립트
# 사용법: ./run_rig.sh [input.glb] [output.glb] [target_faces]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"

INPUT="${1:-$PROJECT_ROOT/assets/glb/sample_garment.glb}"
OUTPUT="${2:-$PROJECT_ROOT/assets/rigged/sample_garment_rigged.glb}"
TARGET_FACES="${3:-12000}"

echo "=== AR-VTON Optimize + Rig ==="
echo "Input:  $INPUT"
echo "Output: $OUTPUT"
echo "Target faces: $TARGET_FACES"

if [ ! -f "$INPUT" ]; then
    echo "ERROR: 입력 GLB를 찾을 수 없습니다: $INPUT"
    exit 1
fi

if command -v blender >/dev/null 2>&1; then
    BLENDER="blender"
else
    BLENDER=""
    for version in 4.4 4.3 4.2 4.1 4.0; do
        candidate="/c/Program Files/Blender Foundation/Blender $version/blender.exe"
        if [ -f "$candidate" ]; then
            BLENDER="$candidate"
            break
        fi
    done
fi

if [ -z "$BLENDER" ]; then
    echo "ERROR: Blender를 찾을 수 없습니다. Blender 4.0+ 설치 후 다시 실행하세요."
    echo "Fallback: frontend/src/lib/rigging/simpleSkinning.ts 를 사용하세요."
    exit 1
fi

echo "Blender: $BLENDER"

mkdir -p "$(dirname "$OUTPUT")"

"$BLENDER" --background --python "$SCRIPT_DIR/optimize_and_rig_proximity.py" -- --input "$INPUT" --output "$OUTPUT" --target-faces "$TARGET_FACES"

if [ ! -s "$OUTPUT" ]; then
    echo "ERROR: 출력 GLB가 생성되지 않았거나 비어 있습니다: $OUTPUT"
    exit 1
fi

echo "=== Optimize + Rig complete! ==="
echo "Output: $OUTPUT"
