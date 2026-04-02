import type { Metadata } from "next";
import { createNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = createNoIndexMetadata({
  title: "피팅 테스트",
  description: "E-VER 내부 피팅 테스트 화면",
});

export default function FitTestLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
