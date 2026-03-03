#!/usr/bin/env node
/**
 * UserPromptSubmit hook: Skill auto-hint.
 *
 * Reads the user prompt from stdin JSON, checks against skill-rules.json,
 * and outputs activation hints to stdout (injected into context).
 */
"use strict";

const fs = require("fs");
const path = require("path");

async function main() {
  // Read stdin (hook payload)
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    // Not valid JSON — nothing to do
    process.exit(0);
  }

  const prompt = (payload.prompt || payload.user_message || "").toLowerCase();
  if (!prompt) {
    process.exit(0);
  }

  // Load skill rules
  const rulesPath = path.join(
    __dirname,
    "..",
    "skills",
    "skill-rules.json"
  );
  if (!fs.existsSync(rulesPath)) {
    process.exit(0);
  }

  let rules;
  try {
    rules = JSON.parse(fs.readFileSync(rulesPath, "utf-8"));
  } catch {
    process.exit(0);
  }

  const matched = [];

  for (const rule of rules.skills || []) {
    let hit = false;

    // Keyword matching
    if (rule.keywords) {
      for (const kw of rule.keywords) {
        if (prompt.includes(kw.toLowerCase())) {
          hit = true;
          break;
        }
      }
    }

    // Intent pattern matching (regex)
    if (!hit && rule.intentPatterns) {
      for (const pat of rule.intentPatterns) {
        try {
          if (new RegExp(pat, "i").test(prompt)) {
            hit = true;
            break;
          }
        } catch {
          // invalid regex — skip
        }
      }
    }

    if (hit) {
      matched.push(rule);
    }
  }

  if (matched.length === 0) {
    process.exit(0);
  }

  // Output activation hints
  const lines = ["── SKILL ACTIVATION CHECK ──"];
  for (const rule of matched) {
    lines.push(`  Recommended skill: ${rule.name}`);
    if (rule.skillPath) {
      lines.push(`  Path: ${rule.skillPath}`);
    }
    if (rule.resources && rule.resources.length > 0) {
      lines.push(`  Resources: ${rule.resources.join(", ")}`);
    }
  }
  lines.push("");
  lines.push(
    "ACTION: Load the recommended skill via Skill tool BEFORE answering."
  );
  lines.push("── END SKILL CHECK ──");

  process.stdout.write(lines.join("\n") + "\n");
}

main().catch(() => process.exit(0));
