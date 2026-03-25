import Link from "next/link";
import SignupForm from "@/components/signup/SignupForm";

const FLOW_NOTES = [
  {
    title: "Step 1",
    description:
      "이름, 이메일, 비밀번호, 비밀번호 확인을 입력하고 인증 메일 발송을 시작합니다.",
  },
  {
    title: "Step 2",
    description:
      "화면 하단에 나타난 입력란에 메일 링크의 token 값을 붙여 넣습니다.",
  },
  {
    title: "Step 3",
    description:
      "인증과 가입을 완료하면 완료 페이지로 이동하고, 거기서 로그인 페이지로 이어집니다.",
  },
];

export default function SignupPage() {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(161,195,73,0.35),_transparent_26%),radial-gradient(circle_at_bottom_right,_rgba(135,163,48,0.22),_transparent_28%),linear-gradient(135deg,_#0d1321_0%,_#132033_26%,_#f0ebd8_26%,_#fcfbf8_100%)] px-6 py-10 md:px-10 lg:px-16 lg:py-14">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold tracking-[0.28em] text-primary">
              E-VER SIGNUP PORTAL
            </p>
            <h1 className="text-3xl font-black text-white md:text-4xl">
              이메일 인증을 거쳐 회원가입을 완료하는 2단계 플로우
            </h1>
          </div>

          <Link
            href="/"
            className="inline-flex items-center rounded-full border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:border-primary hover:bg-primary hover:text-ink-black"
          >
            홈으로 돌아가기
          </Link>
        </div>

        <div className="grid w-full gap-6 lg:grid-cols-[1.08fr_0.92fr]">
          <SignupForm />
        </div>

        <section className="grid gap-4 md:grid-cols-3">
          {FLOW_NOTES.map((item) => (
            <article
              key={item.title}
              className="rounded-[1.75rem] border border-white/55 bg-white/92 p-5 shadow-[0_18px_45px_rgba(13,19,33,0.12)]"
            >
              <p className="text-sm font-bold text-ink-black">{item.title}</p>
              <p className="mt-2 text-sm leading-6 text-ink-black/70">
                {item.description}
              </p>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
