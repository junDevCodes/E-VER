"use client";

import { FormEvent, useState } from "react";
import Modal from "@/components/common/Modal";
import {
  createSdkConfig,
  SDK_PERMISSIONS,
  SdkApiError,
  type SdkConfigCreated,
} from "@/lib/api/sdk";
import { useAuth } from "@/components/auth/AuthProvider";

interface ApiKeyCreateDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (config: SdkConfigCreated) => void;
}

export default function ApiKeyCreateDialog({
  open,
  onClose,
  onCreated,
}: ApiKeyCreateDialogProps) {
  const { accessToken } = useAuth();
  const [clientName, setClientName] = useState("");
  const [permissions, setPermissions] = useState<string[]>([
    "fit_evaluation",
    "body_measurement",
  ]);
  const [rateLimit, setRateLimit] = useState("1000");
  const [origins, setOrigins] = useState("*");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const togglePermission = (perm: string) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const resetForm = () => {
    setClientName("");
    setPermissions(["fit_evaluation", "body_measurement"]);
    setRateLimit("1000");
    setOrigins("*");
    setError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!accessToken) return;

    setError(null);
    setIsSubmitting(true);

    try {
      const allowedOrigins = origins
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean);

      const created = await createSdkConfig(
        {
          client_name: clientName.trim(),
          permissions,
          rate_limit: parseInt(rateLimit, 10) || 1000,
          allowed_origins: allowedOrigins.length > 0 ? allowedOrigins : ["*"],
        },
        accessToken,
      );

      onCreated(created);
      resetForm();
    } catch (caught) {
      if (caught instanceof SdkApiError) {
        setError(caught.message);
      } else {
        setError("SDK 설정 생성에 실패했습니다.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={handleClose}>
      <section className="rounded-4xl border border-white/60 bg-white p-8 shadow-[0_30px_80px_rgba(13,19,33,0.18)]">
        <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
          NEW SDK CONFIG
        </p>
        <h2 className="mt-2 text-2xl font-black text-ink-black">
          API 키 생성
        </h2>

        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          {/* 클라이언트명 */}
          <label className="block space-y-2">
            <span className="text-base font-semibold text-ink-black">
              클라이언트명
            </span>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="예: 내 쇼핑몰 프론트엔드"
              required
              maxLength={200}
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
          </label>

          {/* 권한 */}
          <fieldset className="space-y-2">
            <legend className="text-base font-semibold text-ink-black">
              권한
            </legend>
            <div className="flex flex-wrap gap-3">
              {SDK_PERMISSIONS.map((p) => (
                <label
                  key={p.value}
                  className="flex items-center gap-2 text-base text-ink-black/80"
                >
                  <input
                    type="checkbox"
                    checked={permissions.includes(p.value)}
                    onChange={() => togglePermission(p.value)}
                    className="h-4 w-4 rounded border-secondary accent-tertiary"
                  />
                  {p.label}
                </label>
              ))}
            </div>
          </fieldset>

          {/* Rate Limit */}
          <label className="block space-y-2">
            <span className="text-base font-semibold text-ink-black">
              분당 요청 한도
            </span>
            <input
              type="number"
              value={rateLimit}
              onChange={(e) => setRateLimit(e.target.value)}
              min={1}
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
          </label>

          {/* Allowed Origins */}
          <label className="block space-y-2">
            <span className="text-base font-semibold text-ink-black">
              허용 Origin
            </span>
            <input
              type="text"
              value={origins}
              onChange={(e) => setOrigins(e.target.value)}
              placeholder="* 또는 https://example.com, https://shop.com"
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
            <p className="text-xs text-ink-black/40">
              쉼표로 구분. * 는 모든 Origin 허용
            </p>
          </label>

          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base leading-6 text-red-700">
              {error}
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleClose}
              className="flex-1 rounded-2xl border border-secondary px-4 py-4 text-base font-semibold text-ink-black transition-colors hover:bg-eggshell-white"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSubmitting || permissions.length === 0}
              className="flex-1 rounded-2xl bg-primary px-4 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:bg-secondary"
            >
              {isSubmitting ? "생성 중..." : "키 생성"}
            </button>
          </div>
        </form>
      </section>
    </Modal>
  );
}
