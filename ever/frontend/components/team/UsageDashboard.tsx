"use client";

import { useMemo, useState } from "react";

/* ── 목 데이터 (백엔드 usage API 미구현 — 추후 연동) ───── */

interface DailyUsage {
  date: string;
  calls: number;
}

interface EndpointUsage {
  endpoint: string;
  calls: number;
  avgLatencyMs: number;
}

function generateMockDailyUsage(days: number): DailyUsage[] {
  const result: DailyUsage[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    result.push({
      date: d.toISOString().slice(0, 10),
      calls: Math.floor(Math.random() * 180) + 20,
    });
  }
  return result;
}

const MOCK_ENDPOINTS: EndpointUsage[] = [
  { endpoint: "GET /sdk/public/garments", calls: 1842, avgLatencyMs: 45 },
  { endpoint: "GET /sdk/public/garments/:id", calls: 963, avgLatencyMs: 38 },
  { endpoint: "GET /sdk/public/garments/:id/sizes", calls: 724, avgLatencyMs: 32 },
  { endpoint: "GET /sdk/public/garments/:id/variants", calls: 518, avgLatencyMs: 41 },
  { endpoint: "POST /sdk/validate", calls: 2105, avgLatencyMs: 12 },
];

/* ── 바 차트 (SVG) ───────────────────────────────────────── */

function BarChart({ data, maxBars }: { data: DailyUsage[]; maxBars: number }) {
  const sliced = data.slice(-maxBars);
  const maxCalls = Math.max(...sliced.map((d) => d.calls), 1);

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${sliced.length * 28 + 40} 160`}
        className="w-full min-w-[400px] h-40"
      >
        {sliced.map((d, i) => {
          const barH = (d.calls / maxCalls) * 120;
          const x = i * 28 + 30;
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={140 - barH}
                width={18}
                height={barH}
                rx={3}
                className="fill-primary/80 hover:fill-primary transition-colors"
              />
              <title>{`${d.date}: ${d.calls}회`}</title>
              {i % 7 === 0 && (
                <text
                  x={x + 9}
                  y={156}
                  textAnchor="middle"
                  className="fill-ink-black/40 text-[8px]"
                >
                  {d.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
        {/* Y축 가이드라인 */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = 140 - ratio * 120;
          return (
            <g key={ratio}>
              <line
                x1={25}
                y1={y}
                x2={sliced.length * 28 + 30}
                y2={y}
                className="stroke-ink-black/10"
                strokeDasharray="4"
              />
              <text
                x={22}
                y={y + 3}
                textAnchor="end"
                className="fill-ink-black/30 text-[7px]"
              >
                {Math.round(maxCalls * ratio)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ── 메인 대시보드 ───────────────────────────────────────── */

type TimeRange = "7d" | "30d";

export default function UsageDashboard() {
  const [range, setRange] = useState<TimeRange>("30d");

  const dailyData = useMemo(
    () => generateMockDailyUsage(range === "7d" ? 7 : 30),
    [range],
  );

  const totalCalls = dailyData.reduce((s, d) => s + d.calls, 0);
  const avgDaily = Math.round(totalCalls / dailyData.length);
  const peakDay = dailyData.reduce((a, b) => (b.calls > a.calls ? b : a));

  return (
    <div className="flex flex-col gap-6 px-6 py-8 max-w-4xl mx-auto">
      {/* 헤더 */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
            USAGE
          </p>
          <h1 className="mt-1 text-2xl font-black text-ink-black">
            사용량 통계
          </h1>
        </div>
        <div className="flex gap-1 rounded-lg bg-white/80 p-1 border border-secondary/40">
          {(["7d", "30d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${
                range === r
                  ? "bg-primary text-white"
                  : "text-ink-black/60 hover:bg-primary/10"
              }`}
            >
              {r === "7d" ? "7일" : "30일"}
            </button>
          ))}
        </div>
      </div>

      {/* 요약 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard label="총 호출 수" value={totalCalls.toLocaleString()} unit="회" />
        <SummaryCard label="일 평균" value={avgDaily.toLocaleString()} unit="회/일" />
        <SummaryCard
          label="피크"
          value={peakDay.calls.toLocaleString()}
          unit={`회 (${peakDay.date.slice(5)})`}
        />
      </div>

      {/* 일별 차트 */}
      <section className="rounded-2xl border border-secondary/70 bg-white/90 p-5">
        <h2 className="text-sm font-bold text-ink-black mb-3">
          일별 API 호출
        </h2>
        <BarChart data={dailyData} maxBars={range === "7d" ? 7 : 30} />
      </section>

      {/* 엔드포인트 테이블 */}
      <section className="rounded-2xl border border-secondary/70 bg-white/90 p-5">
        <h2 className="text-sm font-bold text-ink-black mb-3">
          엔드포인트별 사용량
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-secondary/40 text-left">
                <th className="pb-2 font-semibold text-ink-black/60">엔드포인트</th>
                <th className="pb-2 font-semibold text-ink-black/60 text-right">호출 수</th>
                <th className="pb-2 font-semibold text-ink-black/60 text-right">평균 응답</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_ENDPOINTS.map((ep) => (
                <tr
                  key={ep.endpoint}
                  className="border-b border-secondary/20 last:border-0"
                >
                  <td className="py-2.5 font-mono text-xs text-ink-black/80">
                    {ep.endpoint}
                  </td>
                  <td className="py-2.5 text-right font-semibold text-ink-black">
                    {ep.calls.toLocaleString()}
                  </td>
                  <td className="py-2.5 text-right text-ink-black/60">
                    {ep.avgLatencyMs}ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 안내 */}
      <p className="text-xs text-ink-black/40 text-center">
        현재 샘플 데이터입니다. 실제 사용량 API 연동 후 갱신됩니다.
      </p>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  unit,
}: {
  label: string;
  value: string;
  unit: string;
}) {
  return (
    <div className="rounded-2xl border border-secondary/70 bg-white/90 p-5">
      <p className="text-xs font-semibold text-ink-black/50">{label}</p>
      <p className="mt-1 text-2xl font-black text-ink-black">
        {value}
        <span className="ml-1 text-sm font-semibold text-ink-black/40">
          {unit}
        </span>
      </p>
    </div>
  );
}
