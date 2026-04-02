import type { Metadata } from "next";
import localFont from "next/font/local";
import { AppProviders } from "@/components/auth/AppProviders";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_KEYWORDS,
  HOME_TITLE,
  SITE_NAME,
  absoluteUrl,
  getSiteUrl,
} from "@/lib/seo";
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

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: siteUrl,
  applicationName: SITE_NAME,
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  keywords: DEFAULT_KEYWORDS,
  openGraph: {
    title: HOME_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: siteUrl,
    siteName: SITE_NAME,
    locale: "ko_KR",
    type: "website",
    images: [
      {
        url: absoluteUrl("/images/og-default.png"),
        alt: SITE_NAME,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [absoluteUrl("/images/og-default.png")],
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    google: "iXlp_L1pN5KsXAtmFz9rCQJI6kkTux0OK1-H0U3plhM",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${pretendard.variable} ${d2coding.variable}`}
      style={{ colorScheme: "light" }}
    >
      <body className="font-pretendard antialiased bg-white dark:bg-[#DCD5C3]">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
