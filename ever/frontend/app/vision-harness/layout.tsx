import type { Metadata } from "next";
import { createNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = createNoIndexMetadata({
  title: "Vision Harness",
  description: "E-VER 비전 하네스 및 디버그 화면",
});

export default function VisionHarnessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
