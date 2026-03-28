import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, "..");
const sdkDir = path.resolve(frontendDir, "../sdk");
const tarballDir = path.resolve(sdkDir, ".tarballs");

function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

function extractTarballName(output) {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const tarballName = [...lines].reverse().find((line) => line.endsWith(".tgz"));
  if (tarballName) {
    return tarballName;
  }

  const tarballs = readdirSync(tarballDir)
    .filter((name) => name.endsWith(".tgz"))
    .map((name) => ({
      name,
      mtimeMs: statSync(path.resolve(tarballDir, name)).mtimeMs,
    }))
    .sort((left, right) => right.mtimeMs - left.mtimeMs);

  if (tarballs.length === 0) {
    throw new Error("pnpm pack output did not include a tarball name.");
  }

  return tarballs[0].name;
}

mkdirSync(tarballDir, { recursive: true });

console.log("[sdk:use-tarball] Building SDK...");
run("pnpm", ["build"], sdkDir);

console.log("[sdk:use-tarball] Packing SDK tarball...");
const packOutput = run("pnpm", ["pack", "--pack-destination", tarballDir], sdkDir);
const tarballName = extractTarballName(packOutput);
const tarballPath = path.resolve(tarballDir, tarballName);

console.log(`[sdk:use-tarball] Installing ${tarballName} into frontend...`);
run("pnpm", ["add", "--save-exact", tarballPath], frontendDir);

console.log(`[sdk:use-tarball] Frontend now uses file:${path.relative(frontendDir, tarballPath)}`);
