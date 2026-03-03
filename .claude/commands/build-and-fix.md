# Build and Fix Loop

Run standard quality checks and fix errors iteratively.

## Instructions

1. Run checks in this order, stopping at the first failure:
   ```
   npm run lint
   npm run build
   npm run test
   ```

2. If a check fails:
   - Read the error output carefully
   - Identify the **single most impactful** error (don't try to fix everything at once)
   - Fix that one error
   - Re-run the failing check to verify the fix
   - Continue to the next check

3. Repeat until all 3 checks pass, OR you've done 5 fix iterations (then stop and report remaining issues).

4. After all checks pass, print a summary:
   ```
   BUILD STATUS: PASS
   - lint:  OK
   - build: OK
   - test:  OK
   Files modified: <list>
   ```

## Important

- Fix ONE error at a time — the biggest/most blocking one first
- Don't refactor or "improve" code that isn't broken
- If a test is flaky or unrelated to your changes, note it but don't spend time on it
- If lint rules conflict with functionality, prefer functionality (note the lint override)
