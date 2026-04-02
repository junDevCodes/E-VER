import type { Metadata } from "next";
import { createNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = createNoIndexMetadata({
  title: "쇼케이스 피팅",
  description: "E-VER 쇼케이스 피팅 체험 화면",
});

export default function ShowcaseFitLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
