import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageJsonPath = path.join(projectRoot, "package.json");
const distDir = path.join(projectRoot, "dist");
const esmPath = path.join(distDir, "index.es.js");
const umdPath = path.join(distDir, "index.umd.js");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function main() {
  const packageJson = readJson(packageJsonPath);
  const rootExport = packageJson.exports?.["."];

  assert(rootExport?.import === "./dist/index.es.js", "패키지 import 엔트리가 dist ESM을 가리켜야 합니다.");
  assert(rootExport?.types === "./dist/index.d.ts", "패키지 types 엔트리가 dist 선언 파일을 가리켜야 합니다.");
  assert(rootExport?.require === undefined, "현재 SDK는 ESM 전용이어야 하므로 require 엔트리를 노출하면 안 됩니다.");
  assert(packageJson.main === "./dist/index.es.js", "main 엔트리는 ESM 번들을 가리켜야 합니다.");
  assert(fs.existsSync(esmPath), "dist/index.es.js 파일이 없습니다.");
  assert(fs.existsSync(umdPath), "dist/index.umd.js 파일이 없습니다.");

  const esm = fs.readFileSync(esmPath, "utf8");
  const umd = fs.readFileSync(umdPath, "utf8");
  assert(esm.includes("resolvePoseTrackingConfidence"), "ESM 번들에 resolvePoseTrackingConfidence export가 누락되었습니다.");
  assert(esm.includes("EverFittingScene"), "ESM 번들에 EverFittingScene export가 누락되었습니다.");
  assert(umd.includes("resolvePoseTrackingConfidence"), "UMD 번들에 resolvePoseTrackingConfidence가 포함되어야 합니다.");
  assert(!umd.includes("t.reduce((e,t)=>e+(t.visibility??0),0)/t.length"), "UMD 번들에 구형 전신 평균 visibility 로직이 남아 있습니다.");
  assert(!umd.includes("meanVisibility:o?.meanVisibility??b"), "UMD 번들에 구형 meanVisibility fallback이 남아 있습니다.");
  assert(umd.includes("modelComplexity"), "UMD 번들에서 EverFittingScene tracker prop 전달이 누락되었습니다.");
  assert(umd.includes("minTrackingConfidence"), "UMD 번들에서 tracking confidence prop 전달이 누락되었습니다.");

  console.log("dist 계약 검증 통과");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
