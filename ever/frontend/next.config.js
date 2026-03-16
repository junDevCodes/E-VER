/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  // 정적 빌드 → out/ 디렉토리에 HTML/JS/CSS 생성
  // 프로덕션: Nginx가 이 결과물을 서빙 (Node.js 서버 불필요)

  // 개발 시 API 프록시 (next dev에서만 동작, export 시 무시됨)
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'http://localhost:80/api/:path*',
      },
    ]
  },
}

module.exports = nextConfig
