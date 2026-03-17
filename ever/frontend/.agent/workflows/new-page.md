---
description: Scaffolds a new standard Page with Route Group formatting.
---

# New Page Workflow

Run this workflow whenever the user requests a new generic page (e.g. `/profile`, `/settings`).

## Steps

1. Identify the intended route group. Is it `(main)` with a Sidebar, or something custom like `team`?
2. Create the target page folder inside the Next.js `app/` directory.

// turbo
3. Scaffold an empty placeholder `page.tsx` that exports a default functional component `[Name]Page` that returns a semantic `<main>` inside a `<div>`.

// turbo
4. Identify any components needed for this page and immediately scaffold an empty `components/[name]/` directory.

// turbo
5. Update `components/common/constants.ts` by appending the new route to the `LINKS` object if the user intends it to be visible in the Sidebar or top Navigation. Update the imports where appropriate.

## Post-Completion
Notify the user that the route has been generated and ask exactly which UI components should be built next.
