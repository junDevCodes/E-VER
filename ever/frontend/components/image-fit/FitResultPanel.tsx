"use client";

import { useMemo } from "react";
import type { ImageFitAnalysis } from "@/types/image-fit";

const FIT_LABEL_COLOR: Record<string, string> = {
  "too tight": "bg-red-500",
  tight: "bg-orange-500",
  fitted: "bg-green-500",
  "slightly loose": "bg-blue-500",
  loose: "bg-indigo-500",
  "very loose": "bg-violet-500",
};

const FIT_LABEL_KR: Record<string, string> = {
  "too tight": "착용 불가",
  tight: "타이트",
  fitted: "적합",
  "slightly loose": "약간 여유",
  loose: "루즈",
  "very loose": "매우 루즈",
};

const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];

interface SizeGroup {
  label: string;
  sizes: string[];
}

/** 동일 프롬프트인 연속 사이즈를 "M~L" 식으로 묶는다. */
function groupByPrompt(analyses: ImageFitAnalysis[]): SizeGroup[] {
  const sorted = [...analyses].sort((a, b) => {
    const ai = SIZE_ORDER.indexOf(a.size);
    const bi = SIZE_ORDER.indexOf(b.size);
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
  });

  const groups: SizeGroup[] = [];
  for (const a of sorted) {
    const last = groups[groups.length - 1];
    const prev = last
      ? sorted.find((x) => x.size === last.sizes[last.sizes.length - 1])
      : null;
    if (last && a.prompt != null && prev?.prompt != null && prev.prompt === a.prompt) {
      last.sizes.push(a.size);
    } else {
      groups.push({ label: a.size, sizes: [a.size] });
    }
  }

  for (const g of groups) {
    g.label =
      g.sizes.length === 1
        ? g.sizes[0]
        : `${g.sizes[0]}~${g.sizes[g.sizes.length - 1]}`;
  }

  return groups;
}

function FitBar({ label }: { label: string | null }) {
  const color = FIT_LABEL_COLOR[label ?? ""] ?? "bg-neutral-400";
  const text = FIT_LABEL_KR[label ?? ""] ?? label ?? "-";
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium text-white ${color}`}
    >
      {text}
    </span>
  );
}

function EaseValue({ value }: { value: number | null }) {
  if (value === null) return <span className="text-neutral-400">-</span>;
  const sign = value >= 0 ? "+" : "";
  return (
    <span className="font-mono text-[11px]">
      {sign}
      {value.toFixed(1)}cm
    </span>
  );
}

interface FitResultPanelProps {
  analyses: ImageFitAnalysis[];
  selectedSize: string | null;
  recommendedSize: string | null;
  onSelectSize: (size: string) => void;
}

export function FitResultPanel({
  analyses,
  selectedSize,
  recommendedSize,
  onSelectSize,
}: FitResultPanelProps) {
  const groups = useMemo(() => groupByPrompt(analyses), [analyses]);
  const current = analyses.find((a) => a.size === selectedSize);
  const currentGroup = groups.find((g) =>
    g.sizes.includes(selectedSize ?? ""),
  );

  return (
    <div className="w-full space-y-4">
      {/* 사이즈 그룹 탭 */}
      <div className="flex flex-wrap gap-2">
        {groups.map((group) => {
          const isSelected = group.sizes.includes(selectedSize ?? "");
          const hasRecommended = group.sizes.includes(recommendedSize ?? "");
          const hasWearable = group.sizes.some(
            (s) => analyses.find((a) => a.size === s)?.is_wearable,
          );
          return (
            <button
              key={group.label}
              type="button"
              onClick={() => {
                const target =
                  (hasRecommended ? recommendedSize : null) ??
                  group.sizes.find(
                    (s) => analyses.find((a) => a.size === s)?.is_wearable,
                  ) ??
                  group.sizes[0];
                onSelectSize(target!);
              }}
              className={`relative rounded-lg border px-4 py-2 text-[13px] font-medium transition-colors ${
                isSelected
                  ? "border-white bg-white text-ink-black"
                  : "border-neutral-700 bg-neutral-800 text-neutral-300 hover:border-neutral-500"
              } ${!hasWearable ? "opacity-50" : ""}`}
            >
              {group.label}
              {hasRecommended && (
                <span className="absolute -right-1 -top-1 rounded-full bg-green-500 px-1.5 py-0.5 text-[8px] font-bold text-white">
                  추천
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 선택된 사이즈 상세 */}
      {current ? (
        <div className="space-y-3 rounded-xl border border-neutral-800 bg-neutral-900 p-5">
          {/* 착용 가능 여부 */}
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-neutral-400">착용 가능</span>
            <span
              className={`text-[13px] font-semibold ${
                current.is_wearable ? "text-green-500" : "text-red-500"
              }`}
            >
              {current.is_wearable ? "가능" : "불가"}
            </span>
          </div>

          {current.unwearable_reason && (
            <p className="text-[11px] text-red-500">
              사유: {current.unwearable_reason}
            </p>
          )}

          {/* 전체 핏 라벨 */}
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-neutral-400">전체 핏</span>
            <FitBar label={current.overall_fit_label} />
          </div>

          {/* 부위별 핏 */}
          <div className="mt-2 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
              부위별 여유
            </p>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2">
              {[
                { label: "어깨", ease: current.shoulder_ease_cm, fit: current.shoulder_fit_label },
                { label: "가슴", ease: current.chest_ease_cm, fit: current.chest_fit_label },
                { label: "허리", ease: current.waist_ease_cm, fit: current.waist_fit_label },
                { label: "엉덩이", ease: current.hip_ease_cm, fit: current.hip_fit_label },
              ].map(({ label, ease, fit }) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-[11px] text-neutral-400">{label}</span>
                  <div className="flex items-center gap-2">
                    <EaseValue value={ease} />
                    <FitBar label={fit} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 길이 핏 */}
          {(current.sleeve_length_label || current.garment_length_label) && (
            <div className="mt-2 space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
                길이
              </p>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                {current.sleeve_length_label && (
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">소매</span>
                    <FitBar label={current.sleeve_length_label} />
                  </div>
                )}
                {current.garment_length_label && (
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">기장</span>
                    <FitBar label={current.garment_length_label} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 안내 */}
          {current.is_wearable && (
            <p className="mt-3 text-[11px] text-green-500">
              이 사이즈로 가상 착장 이미지를 생성할 수 있습니다.
            </p>
          )}
        </div>
      ) : (
        <p className="text-[12px] text-neutral-400">
          사이즈를 선택하면 상세 핏 분석을 확인할 수 있습니다.
        </p>
      )}
    </div>
  );
}
