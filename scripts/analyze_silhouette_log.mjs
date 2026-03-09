import { readFileSync } from "fs";

const path = process.argv[2] || "webcam-baseline/logs/capture-runtime-log-20260309T083028.json";
const log = JSON.parse(readFileSync(path, "utf-8"));
const all = log.logs;

const metrics = all.filter(e => e.type === "metric");
const silMetrics = metrics.filter(e => e.silMaskAvailable === true);

const nn = arr => arr.filter(v => v !== null && v !== undefined);
const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length * p / 100)]; };
const fmt = v => v !== null && v !== undefined ? v.toFixed(1) : "n/a";
const fmt3 = v => v !== null && v !== undefined ? v.toFixed(3) : "n/a";

console.log("=== 기본 통계 ===");
console.log("전체 로그 항목:", all.length);
console.log("metric 항목:", metrics.length);
console.log("silMaskAvailable=true 항목:", silMetrics.length);

const shoulderRatios = nn(silMetrics.map(e => e.silKpShoulderRatio));
const waistRatios    = nn(silMetrics.map(e => e.silKpWaistRatio));
const silSh = nn(silMetrics.map(e => e.silShoulderPx));
const kpSh  = nn(silMetrics.map(e => e.kpShoulderPx));
const silWa = nn(silMetrics.map(e => e.silWaistPx));
const kpWa  = nn(silMetrics.map(e => e.kpWaistPx));
const silCh = nn(silMetrics.map(e => e.silChestPx));
const silHi = nn(silMetrics.map(e => e.silHipPx));

console.log("\n=== 어깨 (shoulder) ===");
console.log(`kp  avg: ${fmt(avg(kpSh))} px | range: ${kpSh.length ? Math.min(...kpSh) + "~" + Math.max(...kpSh) : "n/a"}`);
console.log(`sil avg: ${fmt(avg(silSh))} px | range: ${silSh.length ? Math.min(...silSh) + "~" + Math.max(...silSh) : "n/a"}`);
console.log(`sil/kp ratio  avg: ${fmt3(avg(shoulderRatios))} | p10: ${fmt3(pct(shoulderRatios, 10))} | p50: ${fmt3(pct(shoulderRatios, 50))} | p90: ${fmt3(pct(shoulderRatios, 90))}`);

console.log("\n=== 허리 (waist) ===");
console.log(`kp  avg: ${fmt(avg(kpWa))} px | range: ${kpWa.length ? Math.min(...kpWa) + "~" + Math.max(...kpWa) : "n/a"}`);
console.log(`sil avg: ${fmt(avg(silWa))} px | range: ${silWa.length ? Math.min(...silWa) + "~" + Math.max(...silWa) : "n/a"}`);
console.log(`sil/kp ratio  avg: ${fmt3(avg(waistRatios))} | p10: ${fmt3(pct(waistRatios, 10))} | p50: ${fmt3(pct(waistRatios, 50))} | p90: ${fmt3(pct(waistRatios, 90))}`);

console.log("\n=== 가슴 (chest) ===");
console.log(`sil avg: ${fmt(avg(silCh))} px | range: ${silCh.length ? Math.min(...silCh) + "~" + Math.max(...silCh) : "n/a"} | n=${silCh.length}`);

console.log("\n=== 고관절 (hip) ===");
console.log(`sil avg: ${fmt(avg(silHi))} px | range: ${silHi.length ? Math.min(...silHi) + "~" + Math.max(...silHi) : "n/a"} | n=${silHi.length}`);

console.log("\n=== FPS (실루엣 렌더링 영향) ===");
const fps = nn(metrics.map(e => e.windowFps));
const fpsSil = nn(silMetrics.map(e => e.windowFps));
console.log(`전체  avg: ${fmt(avg(fps))} | min: ${fps.length ? Math.min(...fps).toFixed(1) : "n/a"} | p10: ${fmt(pct(fps, 10))}`);
console.log(`sil활성 avg: ${fmt(avg(fpsSil))} | min: ${fpsSil.length ? Math.min(...fpsSil).toFixed(1) : "n/a"} | p10: ${fmt(pct(fpsSil, 10))}`);

// 비율 분포 히스토그램 (어깨)
if (shoulderRatios.length > 0) {
  const bins = [0, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.7, 2.0, Infinity];
  const labels = ["<1.0", "1.0-1.1", "1.1-1.2", "1.2-1.3", "1.3-1.4", "1.4-1.5", "1.5-1.7", "1.7-2.0", "≥2.0"];
  console.log("\n=== 어깨 sil/kp 비율 분포 ===");
  labels.forEach((label, i) => {
    const count = shoulderRatios.filter(v => v >= bins[i] && v < bins[i + 1]).length;
    const bar = "█".repeat(Math.round(count / shoulderRatios.length * 30));
    console.log(`${label.padEnd(9)}: ${String(count).padStart(4)} | ${bar}`);
  });
}

if (waistRatios.length > 0) {
  const bins = [0, 1.2, 1.5, 1.8, 2.1, 2.5, 3.0, Infinity];
  const labels = ["<1.2", "1.2-1.5", "1.5-1.8", "1.8-2.1", "2.1-2.5", "2.5-3.0", "≥3.0"];
  console.log("\n=== 허리 sil/kp 비율 분포 ===");
  labels.forEach((label, i) => {
    const count = waistRatios.filter(v => v >= bins[i] && v < bins[i + 1]).length;
    const bar = "█".repeat(Math.round(count / waistRatios.length * 30));
    console.log(`${label.padEnd(9)}: ${String(count).padStart(4)} | ${bar}`);
  });
}
