import LoginForm from "@/components/login/LoginForm";
import VerificationResendCard from "@/components/login/VerificationResendCard";

const SECURITY_NOTES = [
  {
    title: "Access Token",
    description:
      "로그인 후 15분 동안 유효하며 API 요청의 Bearer 토큰으로 사용됩니다.",
  },
  {
    title: "Refresh Cookie",
    description:
      "7일 만료, HttpOnly, 로테이션 방식으로 세션 갱신 시마다 새로 발급됩니다.",
  },
  {
    title: "Verification Gate",
    description:
      "이메일 미인증 계정은 일반 로그인 전에 인증 절차를 먼저 완료해야 합니다.",
  },
];

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(161,195,73,0.35),transparent_26%),radial-gradient(circle_at_bottom_right,rgba(135,163,48,0.22),transparent_28%),linear-gradient(135deg,#0d1321_0%,#132033_26%,#f0ebd8_26%,#fcfbf8_100%)] px-6 py-10 md:px-10 lg:px-16 lg:py-14">
      <div className="mx-auto flex items-center w-full max-w-2xl flex-col">
        <div className="w-full">
          <div className="grid gap-6">
            <LoginForm />
            <VerificationResendCard />
          </div>
        </div>

        <section className="grid gap-4 md:grid-cols-3">
          {SECURITY_NOTES.map((item) => (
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
