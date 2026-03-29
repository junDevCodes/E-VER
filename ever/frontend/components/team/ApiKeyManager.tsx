"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import ApiKeyCreateDialog from "@/components/team/ApiKeyCreateDialog";
import {
  deleteSdkConfig,
  listSdkConfigs,
  regenerateSdkKey,
  SdkApiError,
  type SdkConfig,
  type SdkConfigCreated,
} from "@/lib/api/sdk";

/* ── execCommand fallback ───────────────────────────────────────── */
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

/* ── 새로 발급된 키 배너 (1회 표시, 복사 가능) ──────────────────── */
function NewKeyBanner({
  apiKey,
  onDismiss,
}: {
  apiKey: string;
  onDismiss: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      if (fallbackCopyText(apiKey)) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        setCopyFailed(true);
        setTimeout(() => setCopyFailed(false), 2000);
      }
    }
  };

  return (
    <div className="rounded-2xl border border-green-200 bg-green-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-green-800">
            API 키가 발급되었습니다
          </p>
          <p className="mt-1 text-xs text-green-700">
            이 키는 다시 표시되지 않습니다. 지금 복사해서 안전하게 보관하세요.
          </p>
          <code className="mt-2 block break-all rounded-xl bg-white/80 px-3 py-2 text-base font-mono text-green-900">
            {apiKey}
          </code>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 text-green-500 hover:text-green-800"
          aria-label="닫기"
        >
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
            <path
              d="M5 5l10 10M15 5L5 15"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      {copyFailed && (
        <p className="mt-2 text-xs font-semibold text-red-600">
          복사에 실패했습니다. 직접 키를 선택하여 복사해주세요.
        </p>
      )}
      <button
        type="button"
        onClick={handleCopy}
        className={`mt-2 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
          copyFailed
            ? "border-red-300 bg-red-50 text-red-600"
            : "border-green-300 bg-white text-green-800 hover:bg-green-100"
        }`}
      >
        {copyFailed ? "복사 실패" : copied ? "복사됨!" : "키 복사"}
      </button>
    </div>
  );
}

/* ── 권한 배지 ──────────────────────────────────────────────────── */
const PERM_LABELS: Record<string, string> = {
  fit_evaluation: "피팅",
  body_measurement: "측정",
  garment_catalog: "카탈로그",
};

function PermBadge({ perm }: { perm: string }) {
  return (
    <span className="inline-block rounded-full bg-eggshell-white px-2 py-0.5 text-[11px] font-semibold text-ink-black/60">
      {PERM_LABELS[perm] ?? perm}
    </span>
  );
}

/* ── 메인 컴포넌트 ──────────────────────────────────────────────── */
export default function ApiKeyManager() {
  const { accessToken } = useAuth();
  const [configs, setConfigs] = useState<SdkConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [actionPending, setActionPending] = useState<string | null>(null);

  /* 목록 로드 */
  const fetchConfigs = useCallback(async () => {
    if (!accessToken) return;
    try {
      const list = await listSdkConfigs(accessToken);
      setConfigs(list);
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof SdkApiError
          ? caught.message
          : "목록을 불러올 수 없습니다.",
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  /* 키 재생성 */
  const handleRegenerate = async (configId: string) => {
    if (!accessToken) return;
    if (!window.confirm("기존 키가 즉시 무효화됩니다. 재발급하시겠습니까?"))
      return;

    setActionPending(configId);
    try {
      const result = await regenerateSdkKey(configId, accessToken);
      setNewKey(result.api_key);
      await fetchConfigs();
    } catch (caught) {
      alert(
        caught instanceof SdkApiError
          ? caught.message
          : "키 재발급에 실패했습니다.",
      );
    } finally {
      setActionPending(null);
    }
  };

  /* 비활성화 (소프트 삭제) */
  const handleDeactivate = async (configId: string) => {
    if (!accessToken) return;
    if (!window.confirm("이 SDK 설정을 비활성화하시겠습니까?")) return;

    setActionPending(configId);
    try {
      await deleteSdkConfig(configId, accessToken);
      await fetchConfigs();
    } catch (caught) {
      alert(
        caught instanceof SdkApiError
          ? caught.message
          : "비활성화에 실패했습니다.",
      );
    } finally {
      setActionPending(null);
    }
  };

  /* 생성 완료 콜백 */
  const handleCreated = (created: SdkConfigCreated) => {
    setNewKey(created.api_key);
    setShowCreate(false);
    fetchConfigs();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-secondary border-t-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 헤더 */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
            SDK CONFIGS
          </p>
          <h2 className="mt-1 text-2xl font-black text-ink-black">
            API 키 관리
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="rounded-2xl bg-primary px-6 py-3 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
        >
          + 새 키 생성
        </button>
      </div>

      {/* 새 키 배너 */}
      {newKey && (
        <NewKeyBanner apiKey={newKey} onDismiss={() => setNewKey(null)} />
      )}

      {/* 에러 */}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base text-red-700">
          {error}
        </div>
      )}

      {/* 목록 */}
      {configs.length === 0 ? (
        <div className="rounded-2xl border border-secondary/70 bg-white/90 px-6 py-12 text-center">
          <p className="text-base text-ink-black/50">
            생성된 API 키가 없습니다
          </p>
          <p className="mt-1 text-base text-ink-black/35">
            위 버튼으로 첫 번째 SDK 키를 생성하세요
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {configs.map((cfg) => (
            <div
              key={cfg.id}
              className={`rounded-2xl border bg-white/90 p-5 transition-colors ${
                cfg.is_active
                  ? "border-secondary/70"
                  : "border-red-200/60 bg-red-50/30"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                {/* 좌측: 정보 */}
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-ink-black">
                      {cfg.client_name}
                    </h3>
                    {!cfg.is_active && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-600">
                        비활성
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-ink-black/55">
                    <span className="font-mono">{cfg.api_key_prefix}...</span>
                    <span>Rate: {cfg.rate_limit}/분</span>
                    <span>
                      Origin: {cfg.allowed_origins.join(", ")}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {cfg.permissions.map((p) => (
                      <PermBadge key={p} perm={p} />
                    ))}
                  </div>
                </div>

                {/* 우측: 액션 */}
                {cfg.is_active && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => handleRegenerate(cfg.id)}
                      disabled={actionPending === cfg.id}
                      className="rounded-xl border border-secondary px-3 py-2 text-xs font-semibold text-ink-black/70 transition-colors hover:bg-eggshell-white disabled:opacity-50"
                    >
                      {actionPending === cfg.id ? "처리 중..." : "재발급"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeactivate(cfg.id)}
                      disabled={actionPending === cfg.id}
                      className="rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      비활성화
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 생성 다이얼로그 */}
      <ApiKeyCreateDialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
