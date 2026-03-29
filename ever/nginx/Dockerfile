# ═══════════════════════════════════════════════
# Nginx Dockerfile — 설정 파일을 이미지에 베이킹
#
# 타겟:
#   dev  — 설정 없음 (override.yml에서 dev.conf bind mount)
#   prod — prod.conf를 이미지에 포함
# ═══════════════════════════════════════════════

FROM nginx:1.25-alpine AS dev

FROM nginx:1.25-alpine AS prod
COPY conf.d/prod.conf /etc/nginx/conf.d/default.conf

