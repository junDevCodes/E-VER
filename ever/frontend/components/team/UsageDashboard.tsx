"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  getUsageStats,
  type DailyUsageStat,
  type EndpointUsageStat,
  type SdkUsageResponse,
} from "@/lib/api/sdk";

/* ── 타입 & 매핑 유틸 ────────────────────────────────────── */

interface DailyUsage {
  date: string;
  calls: number;
}

interface EndpointUsage {
  endpoint: string;
  calls: number;
  avgLatencyMs: number;
}

function mapApiToDaily(stats: DailyUsageStat[]): DailyUsage[] {
  return stats.map((s) => ({ date: s.date, calls: s.count }));
}

function mapApiToEndpoints(stats: EndpointUsageStat[]): EndpointUsage[] {
  return stats.map((s) => ({
    endpoint: `${s.method} ${s.endpoint}`,
    calls: s.count,
    avgLatencyMs: 0,
  }));
}

/* ── 바 차트 (SVG) ───────────────────────────────────────── */

function BarChart({ data, maxBars }: { data: DailyUsage[]; maxBars: number }) {
  const sliced = data.slice(-maxBars);
  const maxCalls = Math.max(...sliced.map((d) => d.calls), 1);
  const barStep = maxBars === 7 ? 56 : 38;
  const barWidth = maxBars === 7 ? 30 : 24;
  const baselineY = 184;
  const plotHeight = 148;
  const chartWidth = sliced.length * barStep + 56;

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${chartWidth} 220`}
        className="h-56 min-w-[520px] w-full"
      >
        {sliced.map((d, i) => {
          const barH = (d.calls / maxCalls) * plotHeight;
          const x = i * barStep + 32;
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={baselineY - barH}
                width={barWidth}
                height={barH}
                rx={5}
                className="fill-primary/80 hover:fill-primary transition-colors"
              />
              <title>{`${d.date}: ${d.calls}회`}</title>
              {i % 7 === 0 && (
                <text
                  x={x + barWidth / 2}
                  y={205}
                  textAnchor="middle"
                  className="fill-ink-black/45 text-[10px]"
                >
                  {d.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = baselineY - ratio * plotHeight;
          return (
            <g key={ratio}>
              <line
                x1={26}
                y1={y}
                x2={chartWidth - 12}
                y2={y}
                className="stroke-ink-black/10"
                strokeDasharray="4"
              />
              <text
                x={22}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-black/35 text-[11px]"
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
  const { accessToken } = useAuth();
  const [range, setRange] = useState<TimeRange>("30d");
  const [apiData, setApiData] = useState<SdkUsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const fetchUsage = useCallback(async (token: string, r: TimeRange) => {
    setLoading(true);
    setFetchError(null);
    try {
      const data = await getUsageStats(token, r);
      setApiData(data);
    } catch {
      setFetchError("사용량 데이터를 불러올 수 없습니다.");
      setApiData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (accessToken) {
      fetchUsage(accessToken, range);
    }
  }, [accessToken, range, fetchUsage]);

  const dailyData = useMemo(() => {
    if (apiData) return mapApiToDaily(apiData.daily);
    return [];
  }, [apiData]);

  const endpointData = useMemo(() => {
    if (apiData) return mapApiToEndpoints(apiData.by_endpoint);
    return [];
  }, [apiData]);

  const totalCalls = apiData ? apiData.total_requests : 0;
  const avgDaily = Math.round(totalCalls / Math.max(dailyData.length, 1));
  const peakDay = dailyData.length > 0
    ? dailyData.reduce((a, b) => (b.calls > a.calls ? b : a), dailyData[0])
    : null;

  const isLoading = loading && !!accessToken;

  return (
    <div className="flex flex-col gap-6 px-6 py-8 max-w-4xl mx-auto">
      {/* 헤더 */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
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
              className={`px-3 py-1.5 rounded-md text-base font-semibold transition-colors ${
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

      {/* 에러 */}
      {fetchError && (
        <div className="text-center py-2 text-xs text-amber-600 bg-amber-50 rounded-lg border border-amber-200 px-4">
          {fetchError}
        </div>
      )}

      {isLoading ? (
        <>
          {/* 요약 카드 skeleton */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border border-secondary/70 bg-white/90 p-5 animate-pulse"
              >
                <div className="h-3 w-16 rounded bg-ink-black/10 mb-3" />
                <div className="h-7 w-28 rounded bg-ink-black/10" />
              </div>
            ))}
          </div>

          {/* 일별 차트 skeleton */}
          <section className="rounded-2xl border border-secondary/70 bg-white/90 p-6 animate-pulse">
            <div className="h-5 w-28 rounded bg-ink-black/10 mb-4" />
            <div className="h-56 w-full rounded bg-ink-black/5" />
          </section>

          {/* 엔드포인트 테이블 skeleton */}
          <section className="rounded-2xl border border-secondary/70 bg-white/90 p-5 animate-pulse">
            <div className="h-4 w-32 rounded bg-ink-black/10 mb-3" />
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex justify-between">
                  <div className="h-4 w-48 rounded bg-ink-black/8" />
                  <div className="h-4 w-16 rounded bg-ink-black/8" />
                </div>
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          {/* 요약 카드 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SummaryCard label="총 호출 수" value={totalCalls.toLocaleString()} unit="회" />
            <SummaryCard label="일 평균" value={avgDaily.toLocaleString()} unit="회/일" />
            <SummaryCard
              label="피크"
              value={peakDay?.calls.toLocaleString() ?? "0"}
              unit={`회 (${peakDay?.date.slice(5) ?? "-"})`}
            />
          </div>

          {/* 일별 차트 */}
          <section className="rounded-2xl border border-secondary/70 bg-white/90 p-6">
            <h2 className="mb-4 text-lg font-bold text-ink-black">
              일별 API 호출
            </h2>
            <BarChart data={dailyData} maxBars={range === "7d" ? 7 : 30} />
          </section>

          {/* 엔드포인트 테이블 */}
          <section className="rounded-2xl border border-secondary/70 bg-white/90 p-5">
            <h2 className="text-base font-bold text-ink-black mb-3">
              엔드포인트별 사용량
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-base">
                <thead>
                  <tr className="border-b border-secondary/40 text-left">
                    <th className="pb-2 font-semibold text-ink-black/60">엔드포인트</th>
                    <th className="pb-2 font-semibold text-ink-black/60 text-right">호출 수</th>
                    {endpointData.some((ep) => ep.avgLatencyMs > 0) && (
                      <th className="pb-2 font-semibold text-ink-black/60 text-right">평균 응답</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {endpointData.map((ep) => (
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
                      {ep.avgLatencyMs > 0 && (
                        <td className="py-2.5 text-right text-ink-black/60">
                          {ep.avgLatencyMs}ms
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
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
        <span className="ml-1 text-base font-semibold text-ink-black/40">
          {unit}
        </span>
      </p>
    </div>
  );
}
