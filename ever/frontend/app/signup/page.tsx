import { redirect } from "next/navigation";

/** /signup → /team 리다이렉트 (D3: 회원가입은 /team 내부 모달로 통합) */
export default function SignupRedirect() {
  redirect("/team");
}
