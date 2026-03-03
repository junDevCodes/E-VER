#!/usr/bin/env node
/**
 * Stop hook: #NoMessLeftBehind quality gate.
 *
 * Checks for uncommitted changes. If changes exist, runs lint/build/test.
 * On failure, exits with code 2 to block the stop and let Claude self-fix.
 * Tracks repeated failures to avoid infinite loops (max 3 attempts).
 */
"use strict";

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const MAX_ATTEMPTS = 3;
const CACHE_DIR = path.join(__dirname, "..", "cache");

function getSessionId(payload) {
  return payload.session_id || payload.sessionId || "default";
}

function getAttemptFile(sessionId) {
  return path.join(CACHE_DIR, `stop-hook-attempts-${sessionId}.json`);
}

function readAttempts(sessionId) {
  const file = getAttemptFile(sessionId);
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return { count: 0, lastError: "" };
  }
}

function writeAttempts(sessionId, data) {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
  fs.writeFileSync(getAttemptFile(sessionId), JSON.stringify(data, null, 2));
}

function run(cmd, label) {
  try {
    execSync(cmd, {
      cwd: path.join(__dirname, "..", ".."),
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 60000,
    });
    return { ok: true, label };
  } catch (err) {
    const stderr = err.stderr ? err.stderr.toString().slice(0, 500) : "";
    const stdout = err.stdout ? err.stdout.toString().slice(0, 500) : "";
    return { ok: false, label, error: stderr || stdout || "Unknown error" };
  }
}

async function main() {
  // Read stdin
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  let payload = {};
  try {
    payload = JSON.parse(input);
  } catch {
    // not JSON, proceed with defaults
  }

  const sessionId = getSessionId(payload);
  const stopHookActive = payload.stop_hook_active || false;

  // Check for changes
  const diffResult = run("git diff --stat", "git diff");
  const statusResult = run("git status --porcelain", "git status");

  const hasChanges =
    (diffResult.ok && diffResult.label === "git diff") ||
    (statusResult.ok && statusResult.label === "git status");

  // If no git or no changes, pass through
  let changes = "";
  try {
    changes = execSync("git status --porcelain", {
      cwd: path.join(__dirname, "..", ".."),
      encoding: "utf-8",
      timeout: 10000,
    }).trim();
  } catch {
    // No git — just pass
    process.exit(0);
  }

  if (!changes) {
    // No changes — clean exit
    // Reset attempt counter
    writeAttempts(sessionId, { count: 0, lastError: "" });
    process.exit(0);
  }

  // Track attempts for infinite loop prevention
  const attempts = readAttempts(sessionId);

  if (stopHookActive && attempts.count >= MAX_ATTEMPTS) {
    // Too many failures — warn user but still exit 2 so conversation stays open
    process.stderr.write(
      [
        "",
        "═══ #NoMessLeftBehind: MAX RETRIES REACHED ═══",
        `Failed ${MAX_ATTEMPTS} times on the same stop cycle.`,
        "",
        "Last error:",
        attempts.lastError.slice(0, 300),
        "",
        "ACTION REQUIRED: Please run these manually and fix issues:",
        "  npm run lint",
        "  npm run build",
        "  npm run test",
        "",
        "After fixing, send any message to resume.",
        "═══════════════════════════════════════════════",
        "",
      ].join("\n")
    );
    // Reset counter so next cycle starts fresh
    writeAttempts(sessionId, { count: 0, lastError: "" });
    process.exit(2);
  }

  // Run quality checks
  const checks = [
    run("npm run lint", "lint"),
    run("npm run build", "build"),
    run("npm run test", "test"),
  ];

  const failures = checks.filter((c) => !c.ok);

  if (failures.length === 0) {
    // All passed — reset counter
    writeAttempts(sessionId, { count: 0, lastError: "" });
    process.exit(0);
  }

  // Something failed
  const errorSummary = failures
    .map((f) => `[${f.label}] ${f.error}`)
    .join("\n\n");

  writeAttempts(sessionId, {
    count: attempts.count + 1,
    lastError: errorSummary,
  });

  process.stderr.write(
    [
      "",
      "═══ #NoMessLeftBehind: QUALITY GATE FAILED ═══",
      `Failed checks: ${failures.map((f) => f.label).join(", ")}`,
      `Attempt: ${attempts.count + 1}/${MAX_ATTEMPTS}`,
      "",
      errorSummary.slice(0, 800),
      "",
      "FIX the errors above then the stop hook will re-run automatically.",
      "═══════════════════════════════════════════════",
      "",
    ].join("\n")
  );

  process.exit(2);
}

main().catch(() => process.exit(0));
