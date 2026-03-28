"use client";

import { FormEvent, useState } from "react";
import { AuthApiError, resendVerificationEmail } from "@/lib/api/auth";

export default function VerificationResendCard() {
  const [email, setEmail] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    setError(null);
    setIsSubmitting(true);

    try {
      await resendVerificationEmail({ email });
      setFeedback("인증 메일을 다시 보냈습니다. 받은편지함과 스팸함을 확인해 주세요.");
    } catch (caughtError) {
      if (caughtError instanceof AuthApiError) {
        setError(caughtError.message);
      } else {
        setError("인증 메일 재전송에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="rounded-[2rem] border border-secondary/60 bg-eggshell-white/90 p-6 shadow-[0_20px_50px_rgba(13,19,33,0.08)]">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.28em] text-tertiary">
          EMAIL VERIFICATION
        </p>
        <h2 className="text-2xl font-black text-ink-black">
          인증 메일 다시 받기
        </h2>
        <p className="text-base leading-6 text-ink-black/65">
          회원가입은 완료했지만 메일이 도착하지 않았다면 여기서 바로 재전송할 수
          있습니다.
        </p>
      </div>

      <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
        <label className="block space-y-2">
          <span className="text-base font-semibold text-ink-black">
            가입한 이메일
          </span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="verified-user@example.com"
            required
            className="w-full rounded-2xl border border-secondary bg-white px-4 py-3 text-base text-ink-black outline-none transition-colors placeholder:text-ink-black/35 focus:border-tertiary"
          />
        </label>

        {feedback ? (
          <div className="rounded-2xl border border-tertiary/25 bg-white px-4 py-3 text-base leading-6 text-ink-black/80">
            {feedback}
          </div>
        ) : null}

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-base leading-6 text-red-700">
            {error}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center rounded-full border border-ink-black/15 bg-white px-5 py-3 text-base font-bold text-ink-black transition-colors hover:border-tertiary hover:bg-primary hover:text-ink-black disabled:cursor-not-allowed disabled:border-secondary disabled:text-ink-black/35"
        >
          {isSubmitting ? "재전송 중..." : "인증 메일 재전송"}
        </button>
      </form>
    </section>
  );
}
