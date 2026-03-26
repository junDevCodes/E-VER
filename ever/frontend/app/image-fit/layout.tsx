import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "가상 피팅 | Ever",
  description: "AI 기반 2D 가상 피팅 서비스",
};

export default function ImageFitLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
