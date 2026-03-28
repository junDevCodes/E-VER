"use client";

import { useCallback, useState } from "react";

const INSTALL_CMD = "npm install @ever/sdk";

const QUICK_START = `import { EverClient } from '@ever/sdk';

const ever = new EverClient({
  apiKey: process.env.EVER_API_KEY,
});

// 피팅 평가 요청
const result = await ever.fitting.evaluate({
  garmentId: 'garment-uuid',
  measurements: { chest: 96, waist: 80, hip: 98 },
});`;

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard 실패 무시 */
    }
  }, [text]);

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="shrink-0 rounded-lg border border-secondary/60 bg-white px-3 py-1 text-xs font-semibold text-ink-black/60 transition-colors hover:bg-eggshell-white"
    >
      {copied ? "복사됨" : "복사"}
    </button>
  );
}

export default function SdkInstallGuide() {
  return (
    <div className="space-y-4 rounded-2xl border border-secondary/70 bg-white/90 p-6">
      <div>
        <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
          QUICK START
        </p>
        <h3 className="mt-1 text-lg font-bold text-ink-black">
          SDK 설치 가이드
        </h3>
      </div>

      {/* 설치 명령어 */}
      <div className="space-y-2">
        <span className="text-base font-semibold text-ink-black">1. 설치</span>
        <div className="flex items-center gap-2 rounded-xl bg-ink-black/[0.04] px-4 py-3">
          <code className="flex-1 text-base text-ink-black/80">{INSTALL_CMD}</code>
          <CopyButton text={INSTALL_CMD} />
        </div>
      </div>

      {/* 환경변수 */}
      <div className="space-y-2">
        <span className="text-base font-semibold text-ink-black">
          2. 환경 변수
        </span>
        <div className="flex items-center gap-2 rounded-xl bg-ink-black/[0.04] px-4 py-3">
          <code className="flex-1 text-base text-ink-black/80">
            EVER_API_KEY=ever_live_xxxxxxxx...
          </code>
          <CopyButton text="EVER_API_KEY=ever_live_" />
        </div>
        <p className="text-xs text-ink-black/40">
          API 키는 생성 시 1회만 표시됩니다. 안전한 곳에 보관하세요.
        </p>
      </div>

      {/* Quick Start */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-base font-semibold text-ink-black">
            3. Quick Start
          </span>
          <CopyButton text={QUICK_START} />
        </div>
        <pre className="overflow-x-auto rounded-xl bg-ink-black/[0.04] px-4 py-3 text-base leading-6 text-ink-black/80">
          {QUICK_START}
        </pre>
      </div>

      <p className="text-xs leading-5 text-ink-black/40">
        자세한 문서는{" "}
        <a
          href="/docs/sdk"
          className="font-semibold text-tertiary hover:underline"
        >
          SDK 레퍼런스
        </a>
        를 참고하세요.
      </p>
    </div>
  );
}
