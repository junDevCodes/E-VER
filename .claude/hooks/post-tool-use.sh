#!/usr/bin/env bash
# Hook: PostToolUse — track edited files for NoMessLeftBehind verification
# Single python invocation to minimize overhead (runs on EVERY tool call)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Use Python to resolve paths correctly on both Unix and Windows (MSYS)
cat | uv run python "$SCRIPT_DIR/_post_tool_use_impl.py" "$REPO_ROOT" 2>/dev/null || true

exit 0
