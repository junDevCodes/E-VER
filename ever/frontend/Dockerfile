# syntax=docker/dockerfile:1.7

# ═══════════════════════════════════════════════
# Frontend Dockerfile — Next.js Standalone (pnpm)
#
# 타겟:
#   dev  — next dev + 핫 리로드 (frontend + sdk 동시 마운트)
#   prod — standalone Node.js 서버 (prod.yml)
#
# 빌드 컨텍스트:
#   frontend/ 디렉터리
# 추가 컨텍스트:
#   sdk_tarballs -> ../sdk/.tarballs
# ═══════════════════════════════════════════════

# ── Base: pnpm 활성화 ──
FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# ── 의존성 설치 ──
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml /app/frontend/
COPY .npmrc /app/frontend/.npmrc
RUN mkdir -p /app/sdk/.tarballs
COPY --from=sdk_tarballs . /app/sdk/.tarballs
WORKDIR /app/frontend
RUN pnpm install --frozen-lockfile

# ── 빌드 ──
FROM base AS build
COPY --from=deps /app/frontend/node_modules /app/frontend/node_modules
COPY --from=deps /app/sdk /app/sdk
COPY . /app/frontend
WORKDIR /app/frontend
RUN pnpm build

# ── 개발 ──
FROM base AS dev
COPY --from=deps /app/frontend/node_modules /app/frontend/node_modules
COPY --from=deps /app/sdk /app/sdk
COPY . /app/frontend
WORKDIR /app/frontend
EXPOSE 3000
CMD ["pnpm", "dev"]

# ── 프로덕션 ──
FROM node:20-alpine AS prod
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=build /app/frontend/public ./public
COPY --from=build --chown=nextjs:nodejs /app/frontend/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/frontend/.next/static ./.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
