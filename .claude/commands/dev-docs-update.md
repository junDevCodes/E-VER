# Dev Docs: Update Active Task Documentation

Persist current working state into dev docs before context compaction or session end.

## Instructions

1. Find the current active task in `dev/active/`. If multiple exist, ask which one to update.
2. Update **context.md**:
   - Refresh "Current state" with what has changed
   - Update "Key files" with any new or modified file paths
   - Add any new discoveries or blockers
3. Update **tasks.md**:
   - Check off completed items `- [x]`
   - Add any new tasks discovered during work
   - Note the "Next step" clearly at the top or bottom
4. Optionally update **plan.md** if the approach has changed.
5. Run `git diff --stat` and append the list of changed files to context.md under a "## Recent Changes" section.
6. Print a summary of what was updated.

## When to Use

- Before a long pause or session end
- When Claude warns about context window limits
- After completing a major milestone within a task
- Before running `/dev-docs` for a new task (to close out the current one)
