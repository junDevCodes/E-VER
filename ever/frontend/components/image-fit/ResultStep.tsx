"use client";

import type { ImageFitAnalysis, ImageFitSessionResponse } from "@/types/image-fit";
import { FitResultPanel } from "./FitResultPanel";

type SubStep = "result" | "generating" | "complete";

interface ResultStepProps {
  subStep: SubStep;
  session: ImageFitSessionResponse;
  analyses: ImageFitAnalysis[];
  selectedSize: string | null;
  generatedImageUrl: string | null;
  submitting?: boolean;
  onSelectSize: (size: string) => void;
  onGenerate: () => void;
  onReset: () => void;
}

export function ResultStep({
  subStep,
  session,
  analyses,
  selectedSize,
  generatedImageUrl,
  submitting,
  onSelectSize,
  onGenerate,
  onReset,
}: ResultStepProps) {
  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onReset}
        className="text-[11px] text-neutral-400 hover:text-white"
      >
        &larr; 처음부터 다시
      </button>

      <div className="grid gap-6 md:grid-cols-2">
        {/* 좌측: 추천 사이즈 + 핏 분석 결과 */}
        <div className="space-y-4">
          <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
              추천 사이즈
            </p>
            {session.recommended_size ? (
              <p className="mt-1 text-[28px] font-bold">{session.recommended_size}</p>
            ) : (
              <p className="mt-1 text-[13px] text-red-500">
                착용 가능한 사이즈가 없습니다.
              </p>
            )}
          </div>

          {analyses.length > 0 && (
            <FitResultPanel
              analyses={analyses}
              selectedSize={selectedSize}
              recommendedSize={session.recommended_size ?? null}
              onSelectSize={onSelectSize}
            />
          )}

          {subStep === "result" && session.recommended_size && (
            <button
              type="button"
              onClick={onGenerate}
              disabled={
                submitting ||
                !selectedSize ||
                !analyses.find((a) => a.size === selectedSize)?.is_wearable
              }
              className="w-full rounded-xl bg-white py-3 text-[13px] font-semibold text-ink-black disabled:opacity-30"
            >
              {submitting
                ? "GPU 서버에 요청 중..."
                : selectedSize
                  ? `${selectedSize} 사이즈 착장 이미지 생성`
                  : "사이즈를 선택해주세요"}
            </button>
          )}
        </div>

        {/* 우측: 생성 이미지 영역 */}
        <div>
          {subStep === "generating" && (
            <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900">
              <div className="h-1.5 w-40 overflow-hidden rounded-full bg-neutral-800">
                <div
                  className="h-full animate-pulse rounded-full bg-white/40"
                  style={{ width: "50%" }}
                />
              </div>
              <p aria-live="polite" className="text-[11px] text-neutral-400">
                착장 이미지 생성 중...
              </p>
            </div>
          )}

          {subStep === "complete" && generatedImageUrl && (
            <div className="space-y-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
                가상 착장 이미지
              </p>
              <div className="overflow-hidden rounded-xl border border-neutral-800">
                <img
                  src={generatedImageUrl}
                  alt={`${selectedSize} 사이즈 가상 착장`}
                  className="w-full"
                  onError={(e) => {
                    const img = e.target as HTMLImageElement;
                    img.style.display = "none";
                    const fallback = img.nextElementSibling as HTMLElement | null;
                    if (fallback) fallback.style.display = "block";
                  }}
                />
                <p className="hidden py-6 text-center text-[12px] text-neutral-400">
                  이미지 로딩에 실패했습니다
                </p>
              </div>
              <a
                href={generatedImageUrl}
                download="fitting-result.jpg"
                className="text-[11px] text-blue-400 hover:underline mt-2 inline-block"
              >
                이미지 다운로드
              </a>
            </div>
          )}

          {subStep === "result" && !generatedImageUrl && (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-neutral-800">
              <p className="text-[12px] text-neutral-600">
                사이즈를 선택하고 이미지를 생성해보세요
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
