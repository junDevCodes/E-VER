# Dev Docs: Initialize Task Documentation

Create development documentation for a new task to preserve context across sessions.

## Instructions

1. Ask the user for a task name if not provided as argument: $ARGUMENTS
2. Create the directory `dev/active/$TASK_NAME/` with these 3 files:

### plan.md
- Goal: What are we trying to achieve?
- Approach: High-level strategy
- Key decisions: Architecture choices, trade-offs
- Out of scope: What we're NOT doing

### context.md
- Current state: What exists right now?
- Key files: List of files relevant to this task (with paths)
- Dependencies: External deps, APIs, or services involved
- Environment notes: Any env-specific setup needed

### tasks.md
- Checklist of concrete steps (use `- [ ]` / `- [x]` format)
- Group by phase if needed (Phase 1: Setup, Phase 2: Implementation, etc.)
- Include verification steps (e.g., "Run lint", "Test in browser")

3. Print a summary of what was created.

## Example

```
/dev-docs add-pose-estimation
```

Creates:
```
dev/active/add-pose-estimation/
  plan.md
  context.md
  tasks.md
```
