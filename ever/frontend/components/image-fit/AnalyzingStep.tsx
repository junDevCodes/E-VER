"use client";

import { useEffect, useState } from "react";

interface AnalyzingStepProps {
  onCancel: () => void;
}

export function AnalyzingStep({ onCancel }: AnalyzingStepProps) {
  const [elapsed, setElapsed] = useState(0);
  const [ariaElapsed, setAriaElapsed] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setAriaElapsed((s) => s + 30), 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="mx-auto max-w-sm space-y-4 py-20 text-center">
      <div className="flex justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-neutral-600 border-t-white" />
      </div>
      <p className="text-[13px] text-neutral-400">
        체형을 분석하고 있습니다...
      </p>
      <p className="text-[11px] text-neutral-400">
        분석 중... ({Math.floor(elapsed / 60)}분 {elapsed % 60}초 경과, 보통
        1~2분, 최대 5분 소요)
      </p>
      <span aria-live="polite" className="sr-only">
        분석 중, {Math.floor(ariaElapsed / 60)}분 {ariaElapsed % 60}초 경과
      </span>
      <button
        type="button"
        onClick={onCancel}
        className="rounded-lg border border-neutral-700 px-6 py-2 text-[11px] text-neutral-400 hover:border-neutral-500"
      >
        취소
      </button>
    </div>
  );
}
