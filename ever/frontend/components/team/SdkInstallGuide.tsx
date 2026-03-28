"use client";

import { useCallback, useState } from "react";

const INSTALL_CMD = "npm install @ssafy-mhk/e-ver";

const QUICK_START = `import { EverFittingScene, useEverGeneration } from '@ssafy-mhk/e-ver';

function Demo() {
  const { createGarment, resultUrl } = useEverGeneration({
    apiKey: process.env.NEXT_PUBLIC_EVER_API_KEY,
  });

  return (
    <div className="relative h-screen w-full">
      <button onClick={() => createGarment({ name: '셔츠', category: 'top' }, frontBlob, backBlob)}>
        3D 생성
      </button>
      <EverFittingScene
        garmentUrl={resultUrl}
        enabled
        measurementEnabled
        fitType="regular"
        onRuntimeStateChange={(runtime) => {
          console.log(runtime.finalGarmentScale);
        }}
      />
    </div>
  );
}`;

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
            NEXT_PUBLIC_EVER_API_KEY=ever_live_xxxxxxxx...
          </code>
          <CopyButton text="NEXT_PUBLIC_EVER_API_KEY=ever_live_" />
        </div>
        <p className="text-xs text-ink-black/40">
          브라우저에서 API Key 모드로 사용할 때는 공개 가능한 키만 사용하세요.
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
