import Link from "next/link";

const HIGHLIGHTS = [
  {
    title: "정규화된 인증 구조",
    description:
      "이메일/비밀번호와 OAuth 계정이 분리된 스키마를 전제로 가입 흐름을 구성합니다.",
  },
  {
    title: "이메일 인증 필수",
    description:
      "가입 직후 인증 토큰이 발송되며, 메일 확인을 마쳐야 이메일 로그인이 열립니다.",
  },
  {
    title: "Google 병행 지원",
    description:
      "Google OAuth로 신규 계정 생성이 가능하고 이후 동일 계정으로 재진입할 수 있습니다.",
  },
  {
    title: "강화된 비밀번호 정책",
    description:
      "8자 이상, 영문/숫자/특수문자를 모두 포함하는 정책에 맞춘 비밀번호가 필요합니다.",
  },
];

export default function SignupHighlights() {
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-secondary/60 bg-[linear-gradient(155deg,_rgba(240,235,216,0.98)_0%,_rgba(252,251,248,0.96)_54%,_rgba(202,213,147,0.42)_100%)] p-8 text-ink-black shadow-[0_24px_60px_rgba(13,19,33,0.12)]">
      <div className="absolute left-0 top-0 h-40 w-40 -translate-x-10 -translate-y-10 rounded-full bg-primary/25 blur-3xl" />
      <div className="relative flex h-full flex-col justify-between gap-8">
        <div className="space-y-6">
          <div className="inline-flex rounded-full border border-tertiary/40 bg-white px-4 py-2 text-base font-semibold tracking-[0.24em] text-tertiary">
            ACCOUNT CREATION
          </div>

          <div className="space-y-4">
            <h1 className="max-w-lg text-4xl font-black leading-tight md:text-5xl">
              E-ver WebAR 피팅을 위한 계정을 안전하게 생성합니다
            </h1>
            <p className="max-w-xl text-base leading-7 text-ink-black/72 md:text-lg">
              이메일 인증과 Google OAuth를 함께 제공하는 현재 인증 구조에 맞춰,
              가입 이후 어떤 단계로 이어지는지 한 화면에서 바로 이해할 수 있게
              구성했습니다.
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
            href="/login"
            className="inline-flex items-center rounded-full border border-ink-black/15 bg-white px-5 py-3 font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
          >
            로그인 페이지 보기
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
