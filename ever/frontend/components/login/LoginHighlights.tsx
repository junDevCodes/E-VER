import Link from "next/link";

const HIGHLIGHTS = [
  {
    title: "이메일 로그인",
    description:
      "검증된 계정만 로그인할 수 있고, 액세스 토큰은 15분만 유효합니다.",
  },
  {
    title: "리프레시 쿠키",
    description:
      "세션 연장은 7일 HttpOnly 쿠키와 토큰 로테이션 기준으로 처리됩니다.",
  },
  {
    title: "Google OAuth",
    description:
      "신규 계정 생성과 기존 계정 연동을 같은 OAuth 2.0 흐름으로 시작합니다.",
  },
  {
    title: "비밀번호 정책",
    description:
      "8자 이상, 영문/숫자/특수문자를 모두 포함하는 정책을 전제로 합니다.",
  },
];

export default function LoginHighlights() {
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-secondary/60 bg-[linear-gradient(155deg,_rgba(240,235,216,0.98)_0%,_rgba(252,251,248,0.96)_54%,_rgba(202,213,147,0.42)_100%)] p-8 text-ink-black shadow-[0_24px_60px_rgba(13,19,33,0.12)]">
      <div className="absolute right-0 top-0 h-40 w-40 translate-x-10 -translate-y-10 rounded-full bg-primary/25 blur-3xl" />
      <div className="relative flex h-full flex-col justify-between gap-8">
        <div className="space-y-6">
          <div className="inline-flex rounded-full border border-tertiary/40 bg-white px-4 py-2 text-base font-semibold tracking-[0.24em] text-tertiary">
            ACCOUNT ACCESS
          </div>

          <div className="space-y-4">
            <h1 className="max-w-lg text-4xl font-black leading-tight md:text-5xl">
              E-ver WebAR 피팅으로 돌아오는 가장 안전한 진입점
            </h1>
            <p className="max-w-xl text-base leading-7 text-ink-black/72 md:text-lg">
              정규화된 인증 스키마와 이메일 검증, Google OAuth, 쿠키 기반
              세션 갱신 흐름을 이 화면에서 바로 시작할 수 있게 정리했습니다.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {HIGHLIGHTS.map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-secondary/70 bg-white/90 px-4 py-4"
            >
              <p className="text-base font-bold text-ink-black">{item.title}</p>
              <p className="mt-2 text-base leading-6 text-ink-black/72">
                {item.description}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 text-base">
          <Link
            href="/"
            className="inline-flex items-center rounded-full border border-ink-black/15 bg-white px-5 py-3 font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
          >
            홈으로 이동
          </Link>
          <Link
            href="/docs/rest"
            className="inline-flex items-center rounded-full border border-ink-black/15 px-5 py-3 font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-white"
          >
            인증 API 문서 보기
          </Link>
        </div>
      </div>
    </section>
  );
}
