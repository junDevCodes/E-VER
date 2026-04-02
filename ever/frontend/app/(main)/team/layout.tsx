import type { Metadata } from "next";
import TeamLayoutShell from "@/components/team/TeamLayoutShell";
import { createNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = createNoIndexMetadata({
  title: "팀 포털",
  description: "E-VER 팀 포털, API 키 관리 및 운영 화면",
});

export default function TeamLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TeamLayoutShell>{children}</TeamLayoutShell>;
}
