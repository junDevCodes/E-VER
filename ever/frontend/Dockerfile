# ═══════════════════════════════════════════════
# Frontend Dockerfile — Next.js Standalone (pnpm)
#
# 타겟:
#   dev  — next dev + 핫 리로드 (frontend + sdk 동시 마운트)
#   prod — standalone Node.js 서버 (prod.yml)
#
# 빌드 컨텍스트:
#   ever/ 루트 (frontend + sdk를 함께 포함해야 link:../sdk가 해석됨)
# ═══════════════════════════════════════════════

# ── Base: pnpm 활성화 ──
FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# ── 의존성 설치 ──
FROM base AS deps
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml /app/frontend/
COPY frontend/.npmrc /app/frontend/.npmrc
COPY sdk /app/sdk
WORKDIR /app/frontend
RUN pnpm install --frozen-lockfile

# ── 빌드 ──
FROM base AS build
COPY --from=deps /app/frontend/node_modules /app/frontend/node_modules
COPY --from=deps /app/sdk /app/sdk
COPY frontend /app/frontend
WORKDIR /app/frontend
ARG NEXT_PUBLIC_EVER_API_BASE_URL=/api/v1
ENV NEXT_PUBLIC_EVER_API_BASE_URL=$NEXT_PUBLIC_EVER_API_BASE_URL
RUN pnpm build

# ── 개발 ──
FROM base AS dev
COPY --from=deps /app/frontend/node_modules /app/frontend/node_modules
COPY --from=deps /app/sdk /app/sdk
COPY frontend /app/frontend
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
