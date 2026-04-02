import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = createNoIndexMetadata({
  title: "회원가입",
  description: "E-VER 회원가입 리다이렉트 경로",
});

/** /signup → /team 리다이렉트 (D3: 회원가입은 /team 내부 모달로 통합) */
export default function SignupRedirect() {
  redirect("/team");
}
