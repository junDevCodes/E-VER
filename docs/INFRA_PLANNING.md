# 인프라 운영 정합 문서

> Ever v2 현재 코드 기준 인프라/배포 구조 요약
> 최종 갱신: 2026-03-29

---

## 1. 목적

이 문서는 현재 저장소의 실제 compose, Dockerfile, Jenkinsfile, Nginx 설정과 일치하는 운영 구조만 정리한다.

권위 소스:
- `ever/docker-compose*.yml`
- `ever/frontend/Dockerfile`
- `ever/backend/Dockerfile`
- `ever/nginx/Dockerfile`
- `ever/nginx/conf.d/prod.conf`
- `ever/Jenkinsfile`

---

## 2. 앱 코어

현재 앱 코어 서비스:
- `frontend`: Next.js standalone 서버
- `backend`: FastAPI + SQLAlchemy
- `nginx`: 단일 진입점, TLS 종료, frontend/backend/Jenkins/Grafana 프록시
- `db`: PostgreSQL 16
- `redis`: Redis 7 (compose provisioned, 현재 backend 코드 경로에서는 미사용)

개발 compose:
- `ever/docker-compose.yml`
- `ever/docker-compose.override.yml`

프로덕션 compose:
- `ever/docker-compose.yml`
- `ever/docker-compose.prod.yml`

---

## 3. 네트워크

기본 네트워크:
- `ever_app_frontend`: `frontend`, `backend`, `nginx`
- `ever_app_backend`: `backend`, `db`, `redis` (`internal: true`)

> 참고: Redis 컨테이너는 compose에 포함되지만, 현재 FastAPI 애플리케이션은 Redis client를 사용하지 않는다.

프로덕션 외부 네트워크:
- `ever_monitoring`: `nginx`가 Grafana/Prometheus 쪽에 접근할 때 사용
- `ever_cicd`: `nginx`가 Jenkins에 접근할 때 사용

핵심 원칙:
- DB/Redis는 외부 포트에 직접 노출하지 않는다.
- Nginx는 `/api/v1/` 경로를 strip하지 않고 그대로 backend로 전달한다.
- 프로덕션에서 Nginx 설정은 이미지에 베이킹되며, bind mount 리로드 방식이 아니다.

---

## 4. 저장소/볼륨

주요 named volume:
- `pg_data`: PostgreSQL 데이터
- `redis_data`: Redis 데이터

개발 전용 named volume:
- `frontend_node_modules`: 프론트엔드 `node_modules`

현재 개발 compose에서 사용하지 않는 것:
- `.next` named volume 없음

개발 환경에서 Windows bind mount 감지는 polling으로 보강한다:
- `WATCHPACK_POLLING=true`
- `CHOKIDAR_USEPOLLING=1`
- `CHOKIDAR_INTERVAL=1000`

---

## 5. 환경 변수 파일 역할

루트 `ever/.env`:
- Docker Compose 변수 치환용
- 예: `DB_PASSWORD`, `REDIS_PASSWORD`, `SECRET_KEY`

`ever/backend/.env`:
- 개발/수동 운영 시 FastAPI 앱 설정용
- `ever/backend/.env.example`에서 시작 가능
- Jenkins 기반 프로덕션 배포 경로는 이 파일을 자동 주입하지 않는다

현재 설정명 기준 예시:
- `SECRET_KEY`
- `FRONTEND_ORIGIN`
- `DATABASE_URL=postgresql+asyncpg://ever:${DB_PASSWORD}@db:5432/ever_db`

> Redis는 compose에는 포함되지만, 현재 backend 설정 모델의 필수 앱 설정값은 아니다.

---

## 6. 프론트엔드 배포 모델

개발:
- `frontend` 컨테이너가 `next dev` 실행
- 소스는 bind mount

프로덕션:
- `frontend/Dockerfile`의 `prod` 타겟으로 standalone 이미지를 빌드
- Nginx는 정적 파일 볼륨을 서빙하는 대신 `frontend:3000`으로 프록시

즉, 현재 운영 모델은 `frontend_build` 볼륨 주입 방식이 아니다.

---

## 7. Nginx 운영 모델

개발:
- `dev.conf`를 bind mount로 주입

프로덕션:
- `nginx/Dockerfile`이 `prod.conf`를 이미지에 COPY
- 설정 변경 시 `nginx -s reload`가 아니라 Nginx 이미지를 다시 빌드하고 컨테이너를 재배포한다

주요 프록시 경로:
- `/` -> `frontend:3000`
- `/api/v1/` -> `backend:8000`
- `/jenkins/` -> `ever-jenkins:8080`
- `/grafana/` -> `ever-grafana:3000`
- `/assets/`, `/static/*` -> 로컬 데이터 경로 alias

---

## 8. GPU 파이프라인 연동

현재 활성 백엔드 연동 경로:
- 카탈로그 고정모델 파이프라인: `POST /api/v1/garments/{id}/catalog-pipeline/run`
- 내부 `generate-3d`: `POST /api/v1/garments/{id}/generate-3d`

서비스 구조:
- VTON FLUX: FastAPI + ngrok task API
- Trellis: FastAPI + ngrok task API
- UniRig: FastAPI + ngrok task API
- Masking: FastAPI + ngrok task API 우선, Gradio fallback deprecated

공통 규칙:
- 시작 전 `/health` 확인
- task submit -> poll -> result download
- 카탈로그 파이프라인은 `pipeline_jobs`를 먼저 `pending`으로 생성
- 성공 시 `garments.asset_status=ready`, 실패 시 `rigging_failed`
- 산출물은 `garment_generated_artifacts`에 저장

---

## 9. CI/CD

권위 소스: `ever/Jenkinsfile`

변경 감지 기준:
- `ever/frontend/` 변경 -> frontend 이미지 빌드 -> app redeploy
- `ever/backend/` 변경 -> backend 이미지 빌드 -> app redeploy
- `ever/nginx/` 변경 -> nginx 이미지 빌드 -> app redeploy
- `ever/docker-compose*` 변경 -> app redeploy
- `ever/monitoring/` 변경 -> monitoring redeploy
- `ever/jenkins/` 변경 -> Jenkins 이미지 빌드

핵심 원칙:
- 설정 파일을 런타임 bind mount로 기대하지 않고 이미지에 포함한다
- 필요한 서비스만 재배포한다
- 앱 배포는 `docker compose up -d --remove-orphans` 기반이다

---

## 10. 운영 체크리스트

- 루트 `ever/.env` 생성 및 민감값 설정
- 개발/수동 운영 시 `ever/backend/.env` 생성 (`backend/.env.example` 기반)
- `docker network create --driver bridge ever_monitoring`, `ever_cicd` 선생성
- 앱 코어를 `docker-compose.yml + docker-compose.prod.yml`로 먼저 기동 (`ever_app_backend` 생성)
- 이후 `docker-compose.monitoring.yml`, `docker-compose.cicd.yml` 기동
- Alembic 적용: `docker exec -it ever-backend alembic upgrade head`
- GPU 서비스 `/health` 응답 확인
- `frontend`, `backend`, `nginx` 이미지 재배포 흐름을 Jenkins와 동일하게 유지

---

## 11. 참고

관련 문서:
- `docs/API_SPECIFICATION.md`
- `docs/ASSET_PIPELINE.md`
- `docs/COLAB_HTTP_CONTRACT.md`
- `ever/SETUP_GUIDE.md`
- `ever/docs/README.md`
