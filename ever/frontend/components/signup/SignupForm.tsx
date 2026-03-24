"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import {
  AuthApiError,
  getGoogleAuthorizationUrl,
  registerWithEmail,
  verifyEmailToken,
} from "@/lib/api/auth";

function getGoogleRedirectUri() {
  if (typeof window === "undefined") {
    return "";
  }

  return `${window.location.origin}/auth/google/callback`;
}

export default function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [signupFeedback, setSignupFeedback] = useState<string | null>(null);
  const [isVerificationStage, setIsVerificationStage] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isGooglePending, setIsGooglePending] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);

  const validateForm = () => {
    setError(null);
    setSignupFeedback(null);

    if (!name.trim()) {
      setError("이름을 입력해 주세요.");
      return false;
    }

    if (!email.trim()) {
      setError("이메일을 입력해 주세요.");
      return false;
    }

    if (!password) {
      setError("비밀번호를 입력해 주세요.");
      return false;
    }

    if (!confirmPassword) {
      setError("비밀번호 확인을 입력해 주세요.");
      return false;
    }

    if (password !== confirmPassword) {
      setError("비밀번호와 비밀번호 확인이 일치하지 않습니다.");
      return false;
    }

    return true;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isVerificationStage) {
      await handleCompleteSignup();
      return;
    }

    if (!validateForm()) {
      return;
    }

    setIsRegistering(true);

    try {
      const user = await registerWithEmail({ name, email, password });
      setEmail(user.email);
      setVerificationCode("");
      setIsVerificationStage(true);
      setSignupFeedback(
        "인증 메일을 발송했습니다. 메일 링크에 포함된 token 값을 아래에 입력한 뒤 회원가입을 완료해 주세요.",
      );
    } catch (caughtError) {
      if (caughtError instanceof AuthApiError) {
        setError(caughtError.message);
      } else {
        setError(
          "회원가입 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
        );
      }
    } finally {
      setIsRegistering(false);
    }
  };

  const handleCompleteSignup = async () => {
    setError(null);

    if (!verificationCode.trim()) {
      setError("이메일 인증 토큰을 입력해 주세요.");
      return;
    }

    setIsVerifyingCode(true);

    try {
      const result = await verifyEmailToken(verificationCode.trim());

      if (!result.verified) {
        setError(
          "이메일 인증 결과를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.",
        );
        return;
      }
      router.push("/signup/complete");
    } catch (caughtError) {
      if (caughtError instanceof AuthApiError) {
        setError(caughtError.message);
      } else {
        setError("이메일 인증 처리 중 오류가 발생했습니다.");
      }
    } finally {
      setIsVerifyingCode(false);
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
        setError(
          "Google 가입 시작에 실패했습니다. 잠시 후 다시 시도해 주세요.",
        );
      }
      setIsGooglePending(false);
    }
  };

  return (
    <section className="rounded-4xl border border-white/60 bg-white p-8 shadow-[0_30px_80px_rgba(13,19,33,0.18)]">
      <div className="space-y-3">
        <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
          SIGNUP
        </p>
        <h2 className="text-3xl font-black text-ink-black">
          이메일 인증 후 가입을 완료하세요
        </h2>
        <p className="text-sm leading-6 text-ink-black/65">
          기본 정보를 입력한 뒤 인증 메일을 보내고, 메일 링크의 token 값을
          입력하면 가입이 완료됩니다.
        </p>
      </div>

      <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
        <label className="block space-y-2">
          <span className="text-sm font-semibold text-ink-black">이름</span>
          <input
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="홍길동"
            required
            disabled={isVerificationStage}
            className="w-full rounded-2xl border border-secondary bg-eggshell-white focus:bg-eggshell-white/80 px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
          />
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-semibold text-ink-black">이메일</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            disabled={isVerificationStage}
            className="w-full rounded-2xl border border-secondary bg-eggshell-white focus:bg-eggshell-white/80 px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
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
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="비밀번호를 입력하세요"
            required
            minLength={8}
            disabled={isVerificationStage}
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
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="비밀번호를 다시 입력하세요"
            required
            minLength={8}
            disabled={isVerificationStage}
            className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
          />
        </label>

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">
            {error}
          </div>
        ) : null}

        {signupFeedback ? (
          <div className="rounded-2xl border border-tertiary/25 bg-eggshell-white/80 px-4 py-3 text-sm leading-6 text-ink-black/80">
            {signupFeedback}
          </div>
        ) : null}

        {isVerificationStage ? (
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-ink-black">
              이메일 인증 토큰
            </span>
            <input
              type="text"
              value={verificationCode}
              onChange={(event) => setVerificationCode(event.target.value)}
              placeholder="메일 링크의 token 값을 입력하세요"
              className="w-full rounded-2xl border border-secondary bg-eggshell-white px-4 py-4 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
            />
            <p className="text-xs leading-5 text-ink-black/50">
              숫자 코드가 아니라 메일 링크의 `token` 값을 그대로 입력해야 합니다.
            </p>
          </label>
        ) : null}

        <button
          type="submit"
          disabled={isRegistering || isVerifyingCode || isGooglePending}
          className="flex w-full items-center justify-center rounded-2xl bg-primary px-4 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:bg-secondary"
        >
          {isVerificationStage
            ? isVerifyingCode
              ? "인증 확인 중..."
              : "이메일 인증 및 회원가입 완료"
            : isRegistering
              ? "인증 메일 발송 중..."
              : "이메일 인증"}
        </button>
      </form>

      <div className="mt-6 rounded-2xl border border-secondary/70 bg-eggshell-white/80 px-4 py-4 text-sm leading-6 text-ink-black/75">
        가입이 완료된 뒤에는 자동 로그인되지 않습니다. 완료 페이지에서 로그인
        페이지로 이동해 세션을 시작할 수 있습니다.
      </div>

      <div className="my-6 flex items-center gap-3 text-xs font-semibold tracking-[0.24em] text-ink-black/30">
        <div className="h-px flex-1 bg-secondary/80" />
        OR
        <div className="h-px flex-1 bg-secondary/80" />
      </div>

      <button
        type="button"
        onClick={handleGoogleSignup}
        disabled={isRegistering || isVerifyingCode || isGooglePending}
        className="flex w-full items-center justify-center rounded-2xl border border-ink-black/12 bg-white px-4 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white disabled:cursor-not-allowed disabled:border-secondary disabled:text-ink-black/35"
      >
        {isGooglePending ? "Google 연결 중..." : "Google로 가입 시작"}
      </button>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-black/60">
        <span>이메일 인증까지 끝났다면 로그인 페이지로 이동하세요.</span>
        <Link
          href="/login"
          className="font-semibold text-tertiary transition-colors hover:text-primary"
        >
          로그인하러 가기
        </Link>
      </div>
    </section>
  );
}
