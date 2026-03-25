"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import {
  AuthApiError,
  getGoogleAuthorizationUrl,
  loginWithEmail,
  persistAuthSession,
} from "@/lib/api/auth";

function getGoogleRedirectUri() {
  if (typeof window === "undefined") {
    return "";
  }

  return `${window.location.origin}/auth/google/callback`;
}

export default function LoginForm() {
  const router = useRouter();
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
      router.push("/");
      router.refresh();
    } catch (caughtError) {
      if (caughtError instanceof AuthApiError) {
        setError(caughtError.message);
      } else {
        setError(
          "예상치 못한 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
        );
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
        setError(
          "Google 로그인 시작에 실패했습니다. 잠시 후 다시 시도해 주세요.",
        );
      }
      setIsGooglePending(false);
    }
  };

  return (
    <section className="rounded-4xl border border-white/60 bg-white p-8 shadow-[0_30px_80px_rgba(13,19,33,0.18)]">
      <Link
        href="/"
        className="bg-[url('/images/film.png')] inline-block font-bold bg-cover bg-center py-3 text-white px-4"
      >
        {"<-"} 홈으로 돌아가기
      </Link>

      <p className="text-sm mt-4 font-semibold tracking-[0.28em] text-tertiary">
        LOGIN
      </p>

      <form className="mt-4 space-y-5" onSubmit={handleSubmit}>
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-ink-black">이메일</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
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
            <span className="text-xs text-ink-black/45">
              영문, 숫자, 특수문자 포함 8자 이상
            </span>
          </div>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="비밀번호를 입력하세요"
            required
            minLength={8}
            className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
          />
        </label>

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">
            {error}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting || isGooglePending}
          className="flex w-full items-center justify-center rounded-2xl bg-primary px-4 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:bg-secondary"
        >
          {isSubmitting ? "로그인 중..." : "이메일로 로그인"}
        </button>
      </form>

      <div className="mt-6 rounded-2xl border border-secondary/70 bg-eggshell-white/80 px-4 py-4 text-sm leading-6 text-ink-black/75">
        로그인 성공 시 액세스 토큰은 세션 스토리지에 보관되고, 리프레시 토큰은
        브라우저에서 읽을 수 없는 HttpOnly 쿠키로만 유지됩니다.
      </div>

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
      {/* 
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-black/60">
        <span>Google 계정의 이메일도 검증 상태여야 로그인할 수 있습니다.</span>
        <Link
          href="/docs/rest"
          className="font-semibold text-tertiary transition-colors hover:text-primary"
        >
          인증 명세 확인하기
        </Link>
      </div> */}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-ink-black/60">
        <span>아직 계정이 없다면 회원가입을 먼저 진행하세요.</span>
        <Link
          href="/signup"
          className="font-semibold text-tertiary transition-colors hover:text-primary"
        >
          회원가입하러 가기
        </Link>
      </div>
    </section>
  );
}
