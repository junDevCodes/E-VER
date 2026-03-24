"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  AuthApiError,
  persistPostLoginRedirect,
  getGoogleAuthorizationUrl,
  loginWithEmail,
  persistAuthSession,
  resolveSafePostLoginRedirect,
} from "@/lib/api/auth";
import { getRoleLabel } from "@/lib/auth/rbac";

function getGoogleRedirectUri() {
  if (typeof window === "undefined") {
    return "";
  }

  return `${window.location.origin}/auth/google/callback`;
}

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isReady, logout, user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGooglePending, setIsGooglePending] = useState(false);
  const nextPath = resolveSafePostLoginRedirect(searchParams.get("next"));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const session = await loginWithEmail({ email, password });
      persistAuthSession(session);
      router.push(nextPath);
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
      persistPostLoginRedirect(nextPath);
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

  if (isReady && isAuthenticated && user) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
          SESSION ACTIVE
        </p>
        <h2 className="mt-4 text-3xl font-black text-ink-black">
          이미 로그인되어 있습니다
        </h2>
        <p className="mt-4 text-base leading-7 text-ink-black/72">
          현재 계정은 {user.nickname}({getRoleLabel(user.role)})이며, 로그인 버튼은
          더 이상 노출되지 않습니다.
        </p>
        <div className="mt-6 rounded-2xl border border-secondary/60 bg-eggshell-white px-5 py-4 text-sm leading-6 text-ink-black/72">
          <p>이메일: {user.email}</p>
          <p>권한: {getRoleLabel(user.role)}</p>
          <p>이메일 인증: {user.email_verified ? "완료" : "대기"}</p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href={nextPath}
            className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
          >
            계속 이동하기
          </Link>
          <Link
            href="/panel"
            className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
          >
            패널 열기
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
          >
            로그아웃
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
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
