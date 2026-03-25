import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const version = process.argv[2];

if (!version) {
  console.error("Usage: pnpm run sdk:use-version -- <version>");
  process.exit(1);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, "..");

console.log(`[sdk:use-version] Installing @ssafy-mhk/e-ver@${version}...`);
execFileSync("pnpm", ["add", "--save-exact", `@ssafy-mhk/e-ver@${version}`], {
  cwd: frontendDir,
  stdio: "inherit",
});
