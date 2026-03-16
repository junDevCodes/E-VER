import './globals.css'

import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'AutoFit',
  description: 'AutoFit v2',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
