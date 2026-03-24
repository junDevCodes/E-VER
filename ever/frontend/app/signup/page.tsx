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
    <main className="min-h-screen bg-white px-10 py-10 lg:py-14">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold tracking-[0.28em] text-primary">
              E-VER SIGNUP PORTAL
            </p>
            <h1 className="text-3xl font-black text-ink-black md:text-4xl">
              이메일 인증을 거쳐 회원가입을 완료하는 2단계 플로우
            </h1>
          </div>

          <Link
            href="/"
            className="inline-flex items-center rounded-full border border-gray-300 bg-white px-5 py-3 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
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
              className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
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
