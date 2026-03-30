import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

const PROMO_VIDEO_EMBED_URL =
  "https://www.youtube.com/embed/kZlCjpZnFq8?autoplay=1&mute=1&loop=1&playlist=kZlCjpZnFq8&playsinline=1&controls=0&rel=0&modestbranding=1";

const quickStartInstallCode = `pnpm add @ssafy-mhk/e-ver`;

const quickStartAppCode = `import { EverFittingScene } from "@ssafy-mhk/e-ver";

export default function App() {
  return (
    <div className="h-screen w-full">
      <EverFittingScene
        garmentUrl={garmentUrl}
        enabled
        measurementEnabled
        autoStartMeasurement
        fitType="regular"
      />
    </div>
  );
}`;

export default function Home() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-12 p-10 lg:px-10 lg:py-12">
        <section
          aria-labelledby="home-hero-title"
          className="grid gap-8 rounded-4xl border border-secondary/60 bg-white/75 p-10"
        >
          <div className="flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <div className="space-y-4">
                <h1
                  id="home-hero-title"
                  className="max-w-3xl text-4xl font-black leading-[1.05] text-ink-black md:text-5xl xl:text-6xl"
                >
                  가상 피팅 기능을
                  <br />웹 서비스에 바로 연결하세요
                </h1>
                <p className="max-w-2xl text-base leading-8 text-ink-black/72 md:text-lg">
                  E-VER는 웹 기반 가상 피팅 경험을 제품에 붙이기 위한 SDK와
                  API를 제공합니다.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <Link
                href="/docs/sdk"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
              >
                문서로 시작하기
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
              <Link
                href="/showcase"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-bold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
              >
                쇼케이스 보기
              </Link>
            </div>

            {/* <dl className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-secondary/55 bg-eggshell-white/80 px-5 py-4">
                <dt className="text-base font-bold text-ink-black">
                  대상 사용자
                </dt>
                <dd className="mt-2 text-base leading-6 text-ink-black/65">
                  가상 피팅 기능을 붙이려는 프론트엔드 개발자와 서비스 운영 팀
                </dd>
              </div>
              <div className="rounded-2xl border border-secondary/55 bg-eggshell-white/80 px-5 py-4">
                <dt className="text-base font-bold text-ink-black">
                  핵심 가치
                </dt>
                <dd className="mt-2 text-base leading-6 text-ink-black/65">
                  문서, 데모, 운영 화면까지 하나의 흐름으로 연결
                </dd>
              </div>
              <div className="rounded-2xl border border-secondary/55 bg-eggshell-white/80 px-5 py-4">
                <dt className="text-base font-bold text-ink-black">첫 액션</dt>
                <dd className="mt-2 text-base leading-6 text-ink-black/65">
                  SDK 문서를 보고 설치한 뒤 쇼케이스에서 피팅 결과를 확인
                </dd>
              </div>
            </dl> */}
          </div>

          <div className="grid gap-5">
            <div className="overflow-hidden rounded-[1.75rem] border border-ink-black/10 bg-[#121212] shadow-[0_24px_60px_rgba(13,19,33,0.18)]">
              <div className="flex items-center gap-2 border-b border-white/8 px-5 py-3">
                <span
                  className="h-3 w-3 rounded-full bg-[#FF5F57]"
                  aria-hidden="true"
                />
                <span
                  className="h-3 w-3 rounded-full bg-[#FFBD2E]"
                  aria-hidden="true"
                />
                <span
                  className="h-3 w-3 rounded-full bg-[#28C840]"
                  aria-hidden="true"
                />
                <p className="ml-3 text-base font-medium text-white/70">
                  Live fitting preview
                </p>
              </div>
              <div className="relative aspect-[16/9] min-h-[320px] md:min-h-[420px]">
                <div className="absolute inset-0 overflow-hidden">
                  <iframe
                    className="pointer-events-none absolute left-1/2 top-1/2 h-[130%] w-[130%] -translate-x-1/2 -translate-y-1/2 opacity-82"
                    src={PROMO_VIDEO_EMBED_URL}
                    title="E-VER 가상 피팅 데모 영상"
                    allow="autoplay; encrypted-media; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                </div>
                <div
                  className="absolute inset-0"
                  aria-label="E-VER 가상 피팅 데모 영상"
                />
                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(18,18,18,0.1)_0%,rgba(18,18,18,0.6)_100%)]" />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <p className="text-base font-semibold tracking-[0.2em] text-primary">
                    SHOWCASE DEMO
                  </p>
                  <p className="mt-2 max-w-md text-base leading-6 text-white/82">
                    영상은 보조 자료로 유지하고, 핵심 메시지는 왼쪽에서 먼저
                    읽히도록 배치했습니다.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <div className="rounded-[1.75rem] border border-secondary/65 bg-[#111827] p-5 text-white shadow-[0_18px_50px_rgba(13,19,33,0.12)]">
                <div className="flex items-center gap-2 text-base font-semibold tracking-[0.2em] text-primary">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  QUICK START
                </div>
                <div className="mt-4 space-y-4">
                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/25">
                    <div className="border-b border-white/8 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white/55">
                      Install
                    </div>
                    <SyntaxHighlighter
                      language="sh"
                      style={oneDark}
                      customStyle={{
                        margin: 0,
                        padding: "1rem",
                        background: "transparent",
                        fontSize: "0.8125rem",
                        lineHeight: "1.6",
                      }}
                      codeTagProps={{
                        style: {
                          fontFamily: "var(--font-d2coding)",
                        },
                      }}
                    >
                      {quickStartInstallCode}
                    </SyntaxHighlighter>
                  </div>

                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/25">
                    <div className="border-b border-white/8 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white/55">
                      App.tsx
                    </div>
                    <SyntaxHighlighter
                      language="tsx"
                      style={oneDark}
                      customStyle={{
                        margin: 0,
                        padding: "1rem",
                        background: "transparent",
                        fontSize: "0.8125rem",
                        lineHeight: "1.6",
                      }}
                      codeTagProps={{
                        style: {
                          fontFamily: "var(--font-d2coding)",
                        },
                      }}
                      wrapLongLines
                    >
                      {quickStartAppCode}
                    </SyntaxHighlighter>
                  </div>

                  <p className="text-sm leading-6 text-white/68">
                    <span className="font-semibold text-white/82">
                      `garmentUrl`
                    </span>
                    에는 생성 완료된 GLB URL 또는 준비된 의류 asset URL을 넣으면
                    됩니다. 의류 생성 플로우는 SDK 문서의
                    <Link
                      href="/docs/sdk"
                      className="mx-1 font-semibold text-primary transition-colors hover:text-white"
                    >
                      Quick Start
                    </Link>
                    예제를 참고하세요.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* <section
          aria-labelledby="home-capabilities-title"
          className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"
        >
          <div className="rounded-[2rem] border border-secondary/60 bg-white/80 p-7 shadow-[0_20px_60px_rgba(13,19,33,0.08)] md:p-8">
            <div className="max-w-2xl">
              <p className="text-base font-semibold tracking-[0.26em] text-tertiary">
                WHAT E-VER PROVIDES
              </p>
              <h2
                id="home-capabilities-title"
                className="mt-3 text-3xl font-black text-ink-black md:text-4xl"
              >
                홈페이지에서 바로 이해되는 제품 구조
              </h2>
              <p className="mt-4 text-base leading-8 text-ink-black/65">
                공식 라이브러리 홈페이지처럼 제품의 역할, 개발 시작점, 데모
                위치가 분리되어 보이도록 구성했습니다. 사용자는 먼저 제품을
                이해하고, 그다음 문서나 쇼케이스로 이동할 수 있습니다.
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {capabilities.map(({ title, description, icon: Icon }) => (
                <article
                  key={title}
                  className="rounded-[1.5rem] border border-secondary/60 bg-eggshell-white/75 p-5"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/18 text-tertiary">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-ink-black">
                    {title}
                  </h3>
                  <p className="mt-2 text-base leading-7 text-ink-black/62">
                    {description}
                  </p>
                </article>
              ))}
            </div>
          </div>

          <aside className="rounded-[2rem] border border-secondary/60 bg-[linear-gradient(180deg,_rgba(161,195,73,0.18)_0%,_rgba(255,255,255,0.9)_55%,_rgba(240,235,216,0.9)_100%)] p-7 shadow-[0_20px_60px_rgba(13,19,33,0.08)]">
            <p className="text-base font-semibold tracking-[0.26em] text-tertiary">
              NAVIGATION
            </p>
            <h2 className="mt-3 text-2xl font-black text-ink-black">
              홈에서 이어지는 세 가지 경로
            </h2>
            <div className="mt-6 space-y-4">
              {[
                {
                  href: "/docs/sdk",
                  label: "문서",
                  description: "설치, 사용법, SDK 연결 순서를 바로 확인합니다.",
                },
                {
                  href: "/showcase",
                  label: "쇼케이스",
                  description:
                    "실제 가상 피팅 결과와 인터랙션을 먼저 체험합니다.",
                },
                {
                  href: "/team",
                  label: "팀 관리",
                  description:
                    "브랜드 등록, API 키 관리, 운영 흐름으로 이어집니다.",
                },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="block rounded-[1.4rem] border border-white/80 bg-white/85 px-5 py-4 transition-colors hover:border-tertiary hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-base font-bold text-ink-black">
                      {item.label}
                    </span>
                    <ArrowRight
                      className="h-4 w-4 text-ink-black/50"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-2 text-base leading-6 text-ink-black/60">
                    {item.description}
                  </p>
                </Link>
              ))}
            </div>
          </aside>
        </section> */}

        {/* <section
          aria-labelledby="home-flow-title"
          className="rounded-[2rem] border border-secondary/60 bg-[#0D1321] p-7 text-white shadow-[0_24px_70px_rgba(13,19,33,0.18)] md:p-8"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-base font-semibold tracking-[0.26em] text-primary">
                DEVELOPER FLOW
              </p>
              <h2
                id="home-flow-title"
                className="mt-3 text-3xl font-black text-white md:text-4xl"
              >
                홈에서 문서와 데모까지 바로 이어지는 구조
              </h2>
              <p className="mt-4 text-base leading-8 text-white/72">
                라이브러리 홈페이지처럼 첫 화면에서 “무엇인지”, “어디서
                시작하는지”, “다음 액션이 무엇인지”가 동시에 보이도록
                정리했습니다.
              </p>
            </div>
            <Link
              href="/docs/sdk"
              className="inline-flex items-center gap-2 self-start rounded-2xl border border-white/15 bg-white/8 px-5 py-3 text-base font-bold text-white transition-colors hover:bg-white hover:text-ink-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              SDK 문서 열기
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {buildSteps.map((step) => (
              <article
                key={step.title}
                className="rounded-[1.5rem] border border-white/10 bg-white/6 p-5"
              >
                <h3 className="text-lg font-bold text-white">{step.title}</h3>
                <p className="mt-3 text-base leading-7 text-white/72">
                  {step.description}
                </p>
              </article>
            ))}
          </div>
        </section> */}
      </div>
    </div>
  );
}
