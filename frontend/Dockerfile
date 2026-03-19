# Next.js 프론트엔드 Docker 이미지
FROM node:20-alpine

# pnpm 설치
RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# 의존성 파일 복사 및 설치
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# 애플리케이션 코드 복사
COPY . .

EXPOSE 3000

# Next.js 개발 서버 실행
CMD ["pnpm", "dev"]
