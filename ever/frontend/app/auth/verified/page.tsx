import Link from "next/link";

export default function SignupCompletePage() {
  return (
    <main className="min-h-screen bg-white px-10 py-10 lg:py-14">
      <div className="mx-auto flex min-h-[80vh] w-full max-w-3xl items-center justify-center">
        <section className="w-full rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm md:p-12">
          <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
            SIGNUP COMPLETE
          </p>
          <h1 className="mt-4 text-3xl font-black text-ink-black md:text-4xl">
            회원가입이 완료되었습니다
          </h1>
          <p className="mt-4 text-base leading-7 text-ink-black/70">
            이메일 인증까지 정상적으로 끝났습니다. 이제 로그인 페이지에서
            서비스를 시작할 수 있습니다.
          </p>

          <div className="mt-8 flex justify-center">
            <Link
              href="/login"
              className="inline-flex items-center rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
            >
              로그인 페이지로 이동하기
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
