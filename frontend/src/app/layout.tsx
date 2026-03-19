import type { Metadata } from 'next';
import localFont from 'next/font/local';
import dynamic from 'next/dynamic';
import './globals.css';

const ClientErrorBoundary = dynamic(
  () => import('@/components/ui/ErrorBoundary').then((mod) => ({ default: mod.ErrorBoundary as React.ComponentType<{ children: React.ReactNode }> })),
  { ssr: false },
);

const geistSans = localFont({
  src: './fonts/GeistVF.woff',
  variable: '--font-geist-sans',
  weight: '100 900',
});

const geistMono = localFont({
  src: './fonts/GeistMonoVF.woff',
  variable: '--font-geist-mono',
  weight: '100 900',
});

export const metadata: Metadata = {
  title: 'AR-VTON Prototype',
  description: '웹 기반 AR 가상 피팅 프로토타입',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <ClientErrorBoundary>{children}</ClientErrorBoundary>
      </body>
    </html>
  );
}
