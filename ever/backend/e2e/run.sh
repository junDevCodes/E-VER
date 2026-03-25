#!/usr/bin/env bash
# E2E 테스트 실행 스크립트
#
# 사용법:
#   ./e2e/run.sh              # mock 모드 (기본)
#   ./e2e/run.sh --live       # live 모드 (Colab 필요)
#   ./e2e/run.sh --only ENV-001 ENV-002
#
# Docker compose가 이미 실행 중이어야 합니다:
#   cd ever && docker compose --env-file .env.e2e \
#     -f docker-compose.yml -f docker-compose.e2e.yml up -d

set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$(dirname "$SCRIPT_DIR")"

cd "$BACKEND_DIR"

# backend healthcheck 대기
echo "[e2e] backend health 대기중..."
BASE_URL="${E2E_BASE_URL:-http://localhost:8000}"
for i in $(seq 1 30); do
    if curl -sf "${BASE_URL}/health" > /dev/null 2>&1; then
        echo "[e2e] backend ready"
        break
    fi
    if [ "$i" -eq 30 ]; then
        echo "[e2e] ERROR: backend health timeout"
        exit 2
    fi
    sleep 2
done

# E2E 러너 실행
exec python -m e2e "$@"
