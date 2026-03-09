#!/usr/bin/env python3
"""PostToolUse hook implementation — track edited files."""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path


def main():
    if len(sys.argv) < 2:
        sys.exit(0)

    # Resolve repo root from argument (handles MSYS /c/ paths via Python)
    repo_root = Path(sys.argv[1]).resolve()
    log_file = repo_root / ".claude" / "_edited_files.log"

    try:
        d = json.load(sys.stdin)
    except Exception:
        sys.exit(0)

    tool = d.get("tool_name", "")
    if tool not in ("Edit", "Write", "NotebookEdit"):
        sys.exit(0)

    inp = d.get("tool_input", {})
    fp = inp.get("file_path", inp.get("notebook_path", ""))
    if not fp:
        sys.exit(0)

    entry = json.dumps({
        "ts": datetime.now(timezone.utc).isoformat(),
        "tool": tool,
        "file": fp,
    })
    log_file.parent.mkdir(parents=True, exist_ok=True)
    with open(log_file, "a", encoding="utf-8") as f:
        f.write(entry + "\n")


if __name__ == "__main__":
    main()
