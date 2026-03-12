import './globals.css'

export const metadata = {
  title: 'AutoFit',
  description: 'AutoFit v2',
}

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
