#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "=== E2E 환경 초기화 ==="
docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml down -v

echo "=== 이미지 빌드 ==="
DOCKER_BUILDKIT=0 docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml build --no-cache backend e2e-runner

echo "=== 컨테이너 시작 ==="
docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml up -d

echo "=== E2E 테스트 실행 ==="
docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml run --rm e2e-runner
