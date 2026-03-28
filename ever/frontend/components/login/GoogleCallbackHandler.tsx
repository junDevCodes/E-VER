"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AuthApiError,
  exchangeGoogleCode,
  persistAuthSession,
} from "@/lib/api/auth";

export default function GoogleCallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const queryError = searchParams.get("error");
  const hasInvalidQuery = !code || !state;
  const [message, setMessage] = useState(
    "Google 계정 확인을 진행하고 있습니다.",
  );
  const [error, setError] = useState<string | null>(null);
  const isCalledRef = useRef(false);

  useEffect(() => {
    if (hasInvalidQuery || isCalledRef.current) {
      return;
    }
    isCalledRef.current = true;

    const redirectUri = `${window.location.origin}/auth/google/callback`;

    void (async () => {
      try {
        const session = await exchangeGoogleCode({
          code,
          state,
          redirect_uri: redirectUri,
        });

        persistAuthSession(session);
        setMessage("로그인이 완료되었습니다. 팀 포털로 이동합니다.");
        router.replace("/team");
        router.refresh();
      } catch (caughtError) {
        if (caughtError instanceof AuthApiError) {
          setError(caughtError.message);
        } else {
          setError("Google 로그인 처리 중 오류가 발생했습니다.");
        }
      }
    })();
  }, [code, hasInvalidQuery, router, state]);

  const resolvedError =
    queryError === "access_denied"
      ? "Google 로그인 동의가 취소되었습니다."
      : hasInvalidQuery
        ? "Google 로그인 응답이 올바르지 않습니다. 다시 시도해 주세요."
        : error;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,rgba(202,213,147,0.45),transparent_45%),linear-gradient(135deg,#f0ebd8_0%,#fcfbf8_55%,#cad593_100%)] px-6 py-16">
      <div className="w-full max-w-xl rounded-4xl border border-white/70 bg-white/90 p-10 text-center shadow-[0_30px_80px_rgba(13,19,33,0.18)]">
        <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
          GOOGLE AUTH
        </p>
        <h1 className="mt-4 text-3xl font-black text-ink-black">
          {resolvedError
            ? "로그인을 완료하지 못했습니다"
            : "인증을 마무리하고 있습니다"}
        </h1>
        <p className="mt-4 text-base leading-7 text-ink-black/70">
          {resolvedError ?? message}
        </p>
        <Link
          href="/team"
          className="mt-8 inline-flex rounded-full bg-primary px-6 py-3 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
        >
          팀 포털로 돌아가기
        </Link>
      </div>
    </div>
  );
}
