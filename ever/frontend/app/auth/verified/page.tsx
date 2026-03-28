import Link from "next/link";

export default function SignupCompletePage() {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(161,195,73,0.35),transparent_26%),radial-gradient(circle_at_bottom_right,rgba(135,163,48,0.22),transparent_28%),linear-gradient(135deg,#0d1321_0%,#132033_26%,#f0ebd8_26%,#fcfbf8_100%)] px-6 py-10 md:px-10 lg:px-16 lg:py-14">
      <div className="mx-auto flex min-h-[80vh] w-full max-w-3xl items-center justify-center">
        <section className="w-full rounded-[2rem] border border-white/60 bg-white/95 p-8 text-center shadow-[0_30px_80px_rgba(13,19,33,0.18)] md:p-12">
          <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
            SIGNUP COMPLETE
          </p>
          <h1 className="mt-4 text-3xl font-black text-ink-black md:text-4xl">
            회원가입이 완료되었습니다
          </h1>
          <p className="mt-4 text-base leading-7 text-ink-black/70">
            이메일 인증까지 정상적으로 끝났습니다. 이제 팀 포털에서
            로그인하여 서비스를 시작할 수 있습니다.
          </p>

          <div className="mt-8 flex justify-center">
            <Link
              href="/team"
              className="inline-flex items-center rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
            >
              팀 포털로 이동하기
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
