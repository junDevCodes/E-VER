# ═══════════════════════════════════════════════
# Admin Dashboard Dockerfile — Vite React SPA
#
# 타겟:
#   dev  — vite dev + 핫 리로드
#   prod — 정적 빌드 + Nginx 서빙
# ═══════════════════════════════════════════════

# ── Base: pnpm 활성화 ──
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# ── 의존성 설치 ──
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# ── 개발 서버 ──
FROM base AS dev
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 5173
CMD ["pnpm", "dev", "--host", "0.0.0.0"]

# ── 빌드 ──
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# ── 프로덕션: Nginx로 정적 파일 서빙 ──
FROM nginx:1.25-alpine AS prod
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 5173
