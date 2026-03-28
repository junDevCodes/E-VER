import Link from "next/link";
import { ArrowRight, Blocks, Code2, ScanFace, ShieldCheck } from "lucide-react";

const PROMO_VIDEO_URL =
  process.env.NEXT_PUBLIC_PROMO_VIDEO_URL ||
  "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";

const capabilities = [
  {
    title: "SDK 중심 구조",
    description:
      "React와 Next.js 환경에 맞춰 가상 피팅 흐름을 빠르게 연결할 수 있도록 구성했습니다.",
    icon: Code2,
  },
  {
    title: "실시간 피팅 경험",
    description:
      "웹캠 입력과 의류 데이터를 연결해 사용자가 브라우저에서 바로 피팅을 시도할 수 있습니다.",
    icon: ScanFace,
  },
  {
    title: "운영까지 고려한 허브",
    description:
      "문서, 브랜드 허브, 팀 관리 화면까지 포함해 데모 이후 운영 단계로 이어집니다.",
    icon: Blocks,
  },
];

const buildSteps = [
  {
    title: "1. SDK 연동",
    description: "문서를 따라 프로젝트에 SDK를 추가하고 기본 설정을 연결합니다.",
  },
  {
    title: "2. 피팅 화면 구성",
    description: "쇼케이스나 자체 상품 페이지에 피팅 흐름을 임베드합니다.",
  },
  {
    title: "3. 팀 단위 운영",
    description: "API 키와 브랜드 리소스를 관리하며 실제 서비스에 적용합니다.",
  },
];

const quickStartCode = `pnpm add @ssafy-mhk/e-ver

import { EverProvider } from "@ssafy-mhk/e-ver";

export default function App() {
  return <EverProvider>{/* your fitting UI */}</EverProvider>;
}`;

export default function Home() {
  return (
    <div className="h-full overflow-y-auto bg-[radial-gradient(circle_at_top_right,_rgba(161,195,73,0.2),_transparent_28%),linear-gradient(180deg,_#F8F4E8_0%,_#F0EBD8_36%,_#FCFBF8_100%)]">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-12 px-6 py-10 lg:px-10 lg:py-12">
        <section
          aria-labelledby="home-hero-title"
          className="grid gap-8 rounded-[2rem] border border-secondary/60 bg-white/75 p-7 shadow-[0_28px_80px_rgba(13,19,33,0.08)] backdrop-blur md:p-10"
        >
          <div className="flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <p className="inline-flex w-fit items-center rounded-full border border-tertiary/20 bg-primary/12 px-4 py-2 text-base font-bold tracking-[0.24em] text-tertiary">
                E-VER VIRTUAL FITTING SDK
              </p>
              <div className="space-y-4">
                <h1
                  id="home-hero-title"
                  className="max-w-3xl text-4xl font-black leading-[1.05] text-ink-black md:text-5xl xl:text-6xl"
                >
                  가상 피팅 기능을
                  <br />
                  웹 서비스에 바로 연결하세요
                </h1>
                <p className="max-w-2xl text-base leading-8 text-ink-black/72 md:text-lg">
                  E-VER는 웹 기반 가상 피팅 경험을 제품에 붙이기 위한 SDK와 API를 제공합니다.
                  데모만 보여주는 랜딩이 아니라, 개발자가 어떤 기능을 어디서 시작해야 하는지
                  한눈에 이해할 수 있도록 홈 화면을 다시 구성했습니다.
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

            <dl className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-secondary/55 bg-eggshell-white/80 px-5 py-4">
                <dt className="text-base font-bold text-ink-black">대상 사용자</dt>
                <dd className="mt-2 text-base leading-6 text-ink-black/65">
                  가상 피팅 기능을 붙이려는 프론트엔드 개발자와 서비스 운영 팀
                </dd>
              </div>
              <div className="rounded-2xl border border-secondary/55 bg-eggshell-white/80 px-5 py-4">
                <dt className="text-base font-bold text-ink-black">핵심 가치</dt>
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
            </dl>
          </div>

          <div className="grid gap-5">
            <div className="overflow-hidden rounded-[1.75rem] border border-ink-black/10 bg-[#121212] shadow-[0_24px_60px_rgba(13,19,33,0.18)]">
              <div className="flex items-center gap-2 border-b border-white/8 px-5 py-3">
                <span className="h-3 w-3 rounded-full bg-[#FF5F57]" aria-hidden="true" />
                <span className="h-3 w-3 rounded-full bg-[#FFBD2E]" aria-hidden="true" />
                <span className="h-3 w-3 rounded-full bg-[#28C840]" aria-hidden="true" />
                <p className="ml-3 text-base font-medium text-white/70">
                  Live fitting preview
                </p>
              </div>
              <div className="relative aspect-[16/9] min-h-[320px] md:min-h-[420px]">
                <video
                  className="h-full w-full object-cover opacity-82"
                  src={PROMO_VIDEO_URL}
                  autoPlay
                  muted
                  loop
                  playsInline
                  aria-label="E-VER 가상 피팅 데모 영상"
                />
                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(18,18,18,0.1)_0%,rgba(18,18,18,0.6)_100%)]" />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <p className="text-base font-semibold tracking-[0.2em] text-primary">
                    SHOWCASE DEMO
                  </p>
                  <p className="mt-2 max-w-md text-base leading-6 text-white/82">
                    영상은 보조 자료로 유지하고, 핵심 메시지는 왼쪽에서 먼저 읽히도록 배치했습니다.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
              <div className="rounded-[1.75rem] border border-secondary/65 bg-[#111827] p-5 text-white shadow-[0_18px_50px_rgba(13,19,33,0.12)]">
                <div className="flex items-center gap-2 text-base font-semibold tracking-[0.2em] text-primary">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  QUICK START
                </div>
                <pre className="mt-4 overflow-x-auto rounded-2xl border border-white/10 bg-black/25 p-4 font-d2coding text-[13px] leading-6 text-white/92">
                  <code>{quickStartCode}</code>
                </pre>
              </div>

              <div className="rounded-[1.75rem] border border-secondary/65 bg-eggshell-white/85 p-5 shadow-[0_18px_50px_rgba(13,19,33,0.08)]">
                <p className="text-base font-bold tracking-[0.2em] text-tertiary">
                  START HERE
                </p>
                <ul className="mt-4 space-y-3 text-base leading-6 text-ink-black/70">
                  <li>문서에서 설치와 기본 구성을 확인합니다.</li>
                  <li>쇼케이스에서 실제 피팅 흐름을 확인합니다.</li>
                  <li>팀 화면에서 API 키와 운영 기능을 연결합니다.</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section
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
                공식 라이브러리 홈페이지처럼 제품의 역할, 개발 시작점, 데모 위치가
                분리되어 보이도록 구성했습니다. 사용자는 먼저 제품을 이해하고, 그다음
                문서나 쇼케이스로 이동할 수 있습니다.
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
                  <h3 className="mt-4 text-lg font-bold text-ink-black">{title}</h3>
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
                  description: "실제 가상 피팅 결과와 인터랙션을 먼저 체험합니다.",
                },
                {
                  href: "/team",
                  label: "팀 관리",
                  description: "브랜드 등록, API 키 관리, 운영 흐름으로 이어집니다.",
                },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="block rounded-[1.4rem] border border-white/80 bg-white/85 px-5 py-4 transition-colors hover:border-tertiary hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tertiary"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-base font-bold text-ink-black">{item.label}</span>
                    <ArrowRight className="h-4 w-4 text-ink-black/50" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-base leading-6 text-ink-black/60">
                    {item.description}
                  </p>
                </Link>
              ))}
            </div>
          </aside>
        </section>

        <section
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
                라이브러리 홈페이지처럼 첫 화면에서 “무엇인지”, “어디서 시작하는지”,
                “다음 액션이 무엇인지”가 동시에 보이도록 정리했습니다.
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
        </section>
      </div>
    </div>
  );
}
