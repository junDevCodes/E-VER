import { redirect } from "next/navigation";

/** /login → /team 리다이렉트 (D3: 로그인은 /team 내부 모달로 통합) */
export default function LoginRedirect() {
  redirect("/team");
}
