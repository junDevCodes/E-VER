import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = createNoIndexMetadata({
  title: "로그인",
  description: "E-VER 로그인 리다이렉트 경로",
});

/** /login → /team 리다이렉트 (D3: 로그인은 /team 내부 모달로 통합) */
export default function LoginRedirect() {
  redirect("/team");
}
