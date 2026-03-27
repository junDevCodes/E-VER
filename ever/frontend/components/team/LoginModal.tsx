"use client";

import { FormEvent, useState } from "react";
import Modal from "@/components/common/Modal";
import {
  AuthApiError,
  getGoogleAuthorizationUrl,
  loginWithEmail,
  persistAuthSession,
} from "@/lib/api/auth";
import { useAuth } from "@/components/auth/AuthProvider";

function getGoogleRedirectUri() {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/auth/google/callback`;
}

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSwitchToSignup: () => void;
}

export default function LoginModal({
  open,
  onClose,
  onSwitchToSignup,
}: LoginModalProps) {
  const { refresh } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGooglePending, setIsGooglePending] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const session = await loginWithEmail({ email, password });
      persistAuthSession(session);
      await refresh();
      onClose();
    } catch (caughtError) {
      if (caughtError instanceof AuthApiError) {
        setError(caughtError.message);
      } else {
        setError("예상치 못한 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setIsGooglePending(true);

    try {
      const { authorization_url } = await getGoogleAuthorizationUrl(
        getGoogleRedirectUri(),
      );
      window.location.href = authorization_url;
    } catch (caughtError) {
      if (caughtError instanceof AuthApiError) {
        setError(caughtError.message);
      } else {
        setError("Google 로그인 시작에 실패했습니다.");
      }
      setIsGooglePending(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose}>
      <section className="rounded-4xl border border-white/60 bg-white p-8 shadow-[0_30px_80px_rgba(13,19,33,0.18)]">
        <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
          LOGIN
        </p>
        <h2 className="mt-2 text-2xl font-black text-ink-black">
          업체 포털 로그인
        </h2>

        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-ink-black">이메일</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-semibold text-ink-black">
              비밀번호
            </span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호를 입력하세요"
              required
              minLength={8}
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
          </label>

          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || isGooglePending}
            className="flex w-full items-center justify-center rounded-2xl bg-primary px-4 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:bg-secondary"
          >
            {isSubmitting ? "로그인 중..." : "이메일로 로그인"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs font-semibold tracking-[0.24em] text-ink-black/30">
          <div className="h-px flex-1 bg-secondary/80" />
          OR
          <div className="h-px flex-1 bg-secondary/80" />
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={isSubmitting || isGooglePending}
          className="flex w-full items-center justify-center rounded-2xl border border-ink-black/12 bg-white px-4 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white disabled:cursor-not-allowed disabled:border-secondary disabled:text-ink-black/35"
        >
          {isGooglePending ? "Google 연결 중..." : "Google로 계속하기"}
        </button>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm text-ink-black/60">
          <span>아직 계정이 없다면</span>
          <button
            type="button"
            onClick={onSwitchToSignup}
            className="font-semibold text-tertiary transition-colors hover:text-primary"
          >
            회원가입하기
          </button>
        </div>
      </section>
    </Modal>
  );
}
