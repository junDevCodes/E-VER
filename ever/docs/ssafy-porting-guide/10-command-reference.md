# 10. Command Reference

이 문서는 실제 포팅/운영 과정에서 자주 쓰는 명령만 빠르게 모아둔 참조 문서다.

---

## 1. 개발 환경

### 1.1 전체 기동

```bash
cd ever
docker compose -p ever-app up -d --build
```

### 1.2 전체 중지

```bash
docker compose -p ever-app down
```

### 1.3 전체 중지 + 볼륨 삭제

```bash
docker compose -p ever-app down -v
```

### 1.4 특정 서비스 재시작

```bash
docker compose -p ever-app restart frontend
docker compose -p ever-app restart backend
docker compose -p ever-app restart nginx
```

### 1.5 특정 서비스 재빌드

```bash
docker compose -p ever-app up -d --build frontend
docker compose -p ever-app up -d --build backend
docker compose -p ever-app up -d --build nginx
```

---

## 2. 로그와 상태 확인

```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
docker logs ever-backend -f
docker logs ever-frontend -f
docker logs ever-nginx -f
docker logs ever-db -f
```

---

## 3. DB / Alembic

### 3.1 PostgreSQL 직접 접속

```bash
docker exec -it ever-db psql -U ever -d ever_db
```

### 3.2 Alembic current

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic current"
```

### 3.3 Alembic stamp head

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic stamp head"
```

### 3.4 Alembic upgrade head

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic upgrade head"
```

---

## 4. frontend / SDK

### 4.1 frontend install / dev

```bash
cd ever/frontend
corepack enable
corepack prepare pnpm@9.15.9 --activate
pnpm install --frozen-lockfile
pnpm dev
```

### 4.2 frontend build / test

```bash
pnpm build
pnpm test
pnpm tsc
pnpm lint
```

### 4.3 SDK build / test

```bash
cd ever/sdk
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

### 4.4 frontend에서 SDK tarball 갱신

```bash
cd ever/frontend
pnpm run sdk:use-tarball
```

### 4.5 registry 버전으로 복귀

```bash
cd ever/frontend
pnpm run sdk:use-version -- 1.0.8
```

---

## 5. health / metrics

### 5.1 backend health

```bash
curl http://localhost/api/v1/health
```

### 5.2 backend external dependency health

```bash
curl http://localhost/api/v1/internal/dependencies/health
```

### 5.3 backend metrics (내부)

```bash
docker exec ever-backend python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8000/api/v1/metrics').status)"
```

---

## 6. E2E

```bash
cd ever
bash ./e2e-run.sh
```

직접 compose로:

```bash
docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml down -v
DOCKER_BUILDKIT=0 docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml build --no-cache backend e2e-runner
docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml up -d
docker compose --env-file .env.e2e -f docker-compose.yml -f docker-compose.e2e.yml run --rm e2e-runner
```

---

## 7. monitoring

### 7.1 네트워크 생성

```bash
docker network create --driver bridge ever_monitoring || true
```

### 7.2 stack 기동

```bash
cd ever
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
```

### 7.3 설정 reload/restart

```bash
docker kill --signal=SIGHUP ever-prometheus
docker restart ever-grafana
```

---

## 8. Jenkins / CI-CD

### 8.1 네트워크 생성

```bash
docker network create --driver bridge ever_cicd || true
```

### 8.2 Jenkins 기동

```bash
cd ever
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build
```

### 8.3 Jenkins 재빌드

```bash
docker compose -p ever-cicd -f docker-compose.cicd.yml build --no-cache
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
```

### 8.4 agent 이미지 빌드

```bash
docker compose -f docker-compose.cicd.yml --profile agent-build build jenkins-agent
```

---

## 9. 운영 배포

### 9.1 앱 코어

```bash
cd ever
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

### 9.2 monitoring

```bash
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
```

### 9.3 cicd

```bash
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build
```

### 9.4 운영 health check

```bash
curl -I https://j14m104.p.ssafy.io
curl -I https://j14m104.p.ssafy.io/api/v1/health
docker exec ever-nginx wget -qO- http://backend:8000/health
docker exec ever-nginx wget -qO- http://frontend:3000/ >/dev/null
```

---

## 10. Masking local server

```bash
cd ever/backend/scripts
python masking_server.py
python masking_server.py --no-ngrok
```

---

## 11. Git LFS 확인

```bash
git lfs version
git lfs pull
```
