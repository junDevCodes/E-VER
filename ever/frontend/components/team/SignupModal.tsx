"use client";

import { FormEvent, useState } from "react";
import Modal from "@/components/common/Modal";
import {
  AuthApiError,
  getGoogleAuthorizationUrl,
  registerWithEmail,
} from "@/lib/api/auth";

function getGoogleRedirectUri() {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/auth/google/callback`;
}

interface SignupModalProps {
  open: boolean;
  onClose: () => void;
  onSwitchToLogin: () => void;
}

export default function SignupModal({
  open,
  onClose,
  onSwitchToLogin,
}: SignupModalProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isMailSent, setIsMailSent] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isGooglePending, setIsGooglePending] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("비밀번호가 일치하지 않습니다.");
      return;
    }

    setIsRegistering(true);
    try {
      await registerWithEmail({ name, email, password });
      setIsMailSent(true);
    } catch (caughtError) {
      if (caughtError instanceof AuthApiError) {
        setError(caughtError.message);
      } else {
        setError("회원가입 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setIsRegistering(false);
    }
  };

  const handleGoogleSignup = async () => {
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
        setError("Google 가입 시작에 실패했습니다.");
      }
      setIsGooglePending(false);
    }
  };

  /* ── 메일 발송 완료 화면 ── */
  if (isMailSent) {
    return (
      <Modal open={open} onClose={onClose}>
        <section className="rounded-4xl border border-white/60 bg-white p-8 shadow-[0_30px_80px_rgba(13,19,33,0.18)]">
          <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
            CHECK YOUR EMAIL
          </p>
          <h2 className="mt-2 text-2xl font-black text-ink-black">
            인증 메일을 보냈습니다
          </h2>

          <div className="mt-6 rounded-2xl border border-tertiary/25 bg-eggshell-white/80 px-5 py-5">
            <p className="text-sm leading-7 text-ink-black/70">
              <strong className="text-ink-black">{email}</strong>으로 인증 메일을
              보냈습니다.
            </p>
            <p className="mt-2 text-sm leading-7 text-ink-black/70">
              메일에 포함된{" "}
              <strong className="text-tertiary">이메일 인증 완료하기</strong>{" "}
              버튼을 클릭하면 가입이 완료됩니다.
            </p>
            <p className="mt-3 text-xs leading-5 text-ink-black/40">
              메일이 보이지 않으면 스팸 폴더를 확인해 주세요.
            </p>
          </div>

          <button
            type="button"
            onClick={onSwitchToLogin}
            className="mt-6 flex w-full items-center justify-center rounded-2xl bg-primary px-4 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
          >
            인증 완료 후 로그인하기
          </button>
        </section>
      </Modal>
    );
  }

  /* ── 회원가입 폼 ── */
  const busy = isRegistering || isGooglePending;

  return (
    <Modal open={open} onClose={onClose}>
      <section className="rounded-4xl border border-white/60 bg-white p-8 shadow-[0_30px_80px_rgba(13,19,33,0.18)]">
        <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
          SIGNUP
        </p>
        <h2 className="mt-2 text-2xl font-black text-ink-black">
          E-VER 회원가입
        </h2>

        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-ink-black">이름</span>
            <input
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="홍길동"
              required
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
          </label>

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
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-semibold text-ink-black">
                비밀번호
              </span>
              <span className="text-xs text-ink-black/45">8자 이상</span>
            </div>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호를 입력하세요"
              required
              minLength={8}
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-semibold text-ink-black">
              비밀번호 확인
            </span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="비밀번호를 다시 입력하세요"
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
            disabled={busy}
            className="flex w-full items-center justify-center rounded-2xl bg-primary px-4 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:bg-secondary"
          >
            {isRegistering ? "인증 메일 발송 중..." : "회원가입"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs font-semibold tracking-[0.24em] text-ink-black/30">
          <div className="h-px flex-1 bg-secondary/80" />
          OR
          <div className="h-px flex-1 bg-secondary/80" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignup}
          disabled={busy}
          className="flex w-full items-center justify-center rounded-2xl border border-ink-black/12 bg-white px-4 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white disabled:cursor-not-allowed disabled:border-secondary disabled:text-ink-black/35"
        >
          {isGooglePending ? "Google 연결 중..." : "Google로 가입 시작"}
        </button>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm text-ink-black/60">
          <span>이미 계정이 있다면</span>
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="font-semibold text-tertiary transition-colors hover:text-primary"
          >
            로그인하기
          </button>
        </div>
      </section>
    </Modal>
  );
}
