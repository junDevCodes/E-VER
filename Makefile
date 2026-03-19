# AutoFit 프로젝트 공통 명령어
# 사용법: make <명령어>

COMPOSE_FILE := infra/docker-compose.yml
BACKEND_PYTHON ?= $(shell if [ -x backend/.venv/bin/python ] && backend/.venv/bin/python -m ruff --version >/dev/null 2>&1; then echo backend/.venv/bin/python; else echo python3; fi)
PNPM ?= pnpm

# ==========================================
# Docker Compose 명령어
# ==========================================

## 전체 스택 기동 (백그라운드)
dev-up:
	docker compose -f $(COMPOSE_FILE) up -d --build

## 전체 스택 종료
dev-down:
	docker compose -f $(COMPOSE_FILE) down

## 전체 스택 종료 + 볼륨 삭제 (DB 데이터 초기화)
dev-clean:
	docker compose -f $(COMPOSE_FILE) down -v

## Docker 로그 실시간 확인
dev-logs:
	docker compose -f $(COMPOSE_FILE) logs -f

## 백엔드 로그만 확인
backend-logs:
	docker compose -f $(COMPOSE_FILE) logs -f backend

## 프론트엔드 로그만 확인
frontend-logs:
	docker compose -f $(COMPOSE_FILE) logs -f frontend

# ==========================================
# 데이터베이스 명령어
# ==========================================

## PostgreSQL 셸 접속
db-shell:
	docker compose -f $(COMPOSE_FILE) exec db psql -U autofit

## 시드 데이터 로드
seed:
	docker compose -f $(COMPOSE_FILE) exec backend python -m app.seed

# ==========================================
# 개발 유틸리티
# ==========================================

## 전체 린팅 (백엔드 + 프론트엔드 + 관리자 대시보드)
lint:
	cd backend && $(BACKEND_PYTHON) -m ruff check .
	cd frontend && $(PNPM) lint
	cd admin-dashboard && $(PNPM) lint

## 전체 포맷팅 (백엔드)
format:
	cd backend && $(BACKEND_PYTHON) -m ruff format .

## 컨테이너 상태 확인
status:
	docker compose -f $(COMPOSE_FILE) ps

.PHONY: dev-up dev-down dev-clean dev-logs backend-logs frontend-logs db-shell seed lint format status
