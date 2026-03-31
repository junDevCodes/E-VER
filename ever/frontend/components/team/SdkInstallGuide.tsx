"use client";

import { useCallback, useState } from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";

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

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      if (fallbackCopyText(text)) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        setCopyFailed(true);
        setTimeout(() => setCopyFailed(false), 2000);
      }
    }
  }, [text]);

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`shrink-0 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
        copyFailed
          ? "border-red-300 bg-red-50 text-red-600"
          : "border-secondary/60 bg-white text-ink-black/60 hover:bg-eggshell-white"
      }`}
    >
      {copyFailed ? "복사 실패" : copied ? "복사됨" : "복사"}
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
          <div className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <SyntaxHighlighter
              language="sh"
              style={oneLight}
              customStyle={{
                margin: 0,
                padding: 0,
                background: "transparent",
              }}
              codeTagProps={{
                style: {
                  fontFamily: "var(--font-d2coding)",
                  fontSize: "1rem",
                },
              }}
            >
              {INSTALL_CMD}
            </SyntaxHighlighter>
          </div>
          <CopyButton text={INSTALL_CMD} />
        </div>
      </div>

      {/* 환경변수 */}
      <div className="space-y-2">
        <span className="text-base font-semibold text-ink-black">
          2. 환경 변수
        </span>
        <div className="rounded-xl bg-ink-black/[0.04] px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink-black/50">
              예시
            </span>
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-base text-ink-black/80 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              NEXT_PUBLIC_EVER_API_KEY=발급받은_API_KEY
            </code>
          </div>
        </div>
        <p className="text-xs text-ink-black/40">
          API 키 관리에서 새 키를 발급받은 뒤 실제 키 값을 환경 변수에 넣어야
          합니다. 위 값은 복사용 secret이 아니라 형식을 보여주는 예시입니다.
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
        <div className="overflow-x-auto rounded-xl bg-ink-black/[0.04] px-4 py-3 text-base leading-6">
          <SyntaxHighlighter
            language="tsx"
            style={oneLight}
            customStyle={{
              margin: 0,
              padding: 0,
              backgroundColor: "transparent",
            }}
            codeTagProps={{
              style: {
                fontFamily: "var(--font-d2coding)",
                backgroundColor: "transparent",
              },
            }}
            wrapLongLines
          >
            {QUICK_START}
          </SyntaxHighlighter>
        </div>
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
