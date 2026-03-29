import type { Metadata } from "next";
import localFont from "next/font/local";
import { AppProviders } from "@/components/auth/AppProviders";
import { Providers } from "./providers";
import "./globals.css";

const pretendard = localFont({
  src: "../public/fonts/PretendardVariable.woff2",
  display: "swap",
  weight: "45 920",
  variable: "--font-pretendard",
});

const d2coding = localFont({
  src: "../public/fonts/D2Coding-Ver1.3.2.woff",
  display: "swap",
  variable: "--font-d2coding",
});

export const metadata: Metadata = {
  title: "E-VER",
  description: "웹 기반 가상 피팅 SDK와 API를 제공하는 E-VER 프론트엔드",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${pretendard.variable} ${d2coding.variable}`} suppressHydrationWarning>
      <body
        className={`font-pretendard antialiased bg-[var(--background)]`}
      >
        <Providers>
          <AppProviders>{children}</AppProviders>
        </Providers>
      </body>
    </html>
  );
}
