# ═══════════════════════════════════════════════════════════════
# frontend/Dockerfile
#
# 개발:  docker compose up -d           (override → target: dev)
# 빌드:  docker build --target build .  (Jenkins 파이프라인)
# ═══════════════════════════════════════════════════════════════

FROM node:18-alpine AS base
WORKDIR /app

# ── 개발: next dev + 핫 리로드 ──
# 소스코드는 bind mount로 주입, node_modules는 anonymous volume으로 격리
FROM base AS dev
EXPOSE 3000
CMD ["sh", "-c", "npm install && exec npx next dev --hostname 0.0.0.0"]

# ── 프로덕션 빌드: static export → /app/out ──
FROM base AS build
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
