import './globals.css'

export const metadata = {
  title: 'E-VER',
  description: 'E-VER v2',
}

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
