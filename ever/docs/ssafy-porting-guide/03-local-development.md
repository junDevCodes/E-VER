# 03. Local Development

이 문서는 E-VER를 로컬에서 재현하는 절차를 상세히 설명한다. 권장 경로는 Docker Compose 기반 개발 환경이며, 필요한 경우 backend/frontend/sdk를 개별 네이티브 프로세스로도 실행할 수 있다.

---

## 1. 권장 개발 방식

이 저장소는 기본적으로 Docker Compose 개발 경로를 중심으로 설계되어 있다.

권장 이유:

1. frontend/backend/nginx/db/redis를 운영과 유사한 형태로 한 번에 재현 가능
2. backend는 PostgreSQL을 사용하게 되어 운영 유사성이 높음
3. frontend SDK tarball 경로와 build context 문제를 Compose가 자연스럽게 해결
4. Nginx dev proxy, HMR, static asset serving, DB 포트 노출까지 이미 정의되어 있음

특별한 이유가 없다면 먼저 Compose로 성공시키고, 이후 필요한 서비스만 네이티브 실행으로 바꾸는 것이 좋다.

---

## 2. 시작 전 확인 사항

### 2.1 필수 파일

`ever/` 기준 다음 파일이 있어야 한다.

- `.env`
- `backend/.env`
- `frontend/.env` 또는 `.env.local`
- `sdk/.tarballs/ssafy-mhk-e-ver-1.0.8.tgz`

### 2.2 빠른 생성 예시

```bash
cd ever

cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

cat > .env <<'EOF'
DB_PASSWORD=dev_password
REDIS_PASSWORD=dev_redis_password
SECRET_KEY=dev-secret-key-not-for-production
EOF
```

### 2.3 왜 SDK tarball을 꼭 봐야 하나

frontend는 workspace link가 아니라 아래 file dependency를 쓴다.

```json
"@ssafy-mhk/e-ver": "file:../sdk/.tarballs/ssafy-mhk-e-ver-1.0.8.tgz"
```

이 tarball이 없으면 `pnpm install --frozen-lockfile`과 Docker build가 모두 실패할 수 있다.

---

## 3. Docker Compose 개발 환경 기동

### 3.1 명령

```bash
cd ever
docker compose -p ever-app up -d --build
```

이 명령은 `docker-compose.yml`과 `docker-compose.override.yml`을 자동 병합한다.

### 3.2 실제로 뜨는 서비스

| 서비스 | 실제 동작 |
| --- | --- |
| `frontend` | `frontend/Dockerfile`의 `dev` stage, `pnpm dev` |
| `backend` | `backend/Dockerfile`의 `dev` stage, `uvicorn --reload` |
| `nginx` | `nginx/conf.d/dev.conf` bind mount |
| `db` | PostgreSQL 16, `127.0.0.1:5432` 노출 |
| `redis` | Redis 7, `127.0.0.1:6379` 노출 |

### 3.3 개발용 bind mount

frontend:

- `./frontend:/app/frontend`
- `./sdk:/app/frontend/sdk`
- `./sdk:/app/sdk`
- `frontend_node_modules:/app/frontend/node_modules`

backend:

- `./backend/app:/app/app`

nginx:

- `./nginx/conf.d/dev.conf:/etc/nginx/conf.d/default.conf:ro`

### 3.4 파일 감지 보강

frontend 개발 컨테이너에는 아래 환경변수가 들어간다.

- `WATCHPACK_POLLING=true`
- `CHOKIDAR_USEPOLLING=1`
- `CHOKIDAR_INTERVAL=1000`

이는 Windows bind mount 환경에서 파일 변경 감지를 안정화하기 위한 설정이다.

---

## 4. 개발 환경 접속 확인

| 항목 | 주소 |
| --- | --- |
| 메인 웹 | `http://localhost` |
| API base | `http://localhost/api/v1/` |
| health | `http://localhost/api/v1/health` |
| DB 직접 접속 | `postgresql://ever:<DB_PASSWORD>@localhost:5432/ever_db` |
| Redis 직접 접속 | `redis://:<REDIS_PASSWORD>@localhost:6379/0` |

### 4.1 첫 확인 명령

```bash
docker ps
docker logs ever-nginx --tail 100
docker logs ever-frontend --tail 100
docker logs ever-backend --tail 100
```

### 4.2 backend health 확인

```bash
docker exec ever-backend python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8000/health').read().decode())"
```

또는 브라우저/터미널에서:

```bash
curl http://localhost/api/v1/health
```

---

## 5. 자주 쓰는 개발 명령

### 5.1 전체 중지

```bash
docker compose -p ever-app down
```

### 5.2 전체 중지 + 데이터 초기화

```bash
docker compose -p ever-app down -v
```

주의:

- `-v`는 PostgreSQL과 Redis 데이터도 삭제한다.
- 완전 초기화가 필요한 경우에만 사용한다.

### 5.3 특정 서비스 재시작

```bash
docker compose -p ever-app restart frontend
docker compose -p ever-app restart backend
docker compose -p ever-app restart nginx
```

### 5.4 특정 서비스 재빌드

```bash
docker compose -p ever-app up -d --build frontend
docker compose -p ever-app up -d --build backend
docker compose -p ever-app up -d --build nginx
```

권장 상황:

- `package.json` 변경 -> frontend 재빌드
- `requirements.txt` 변경 -> backend 재빌드
- `nginx/conf.d/dev.conf` 변경 -> nginx restart 또는 rebuild

### 5.5 DB 접속

```bash
docker exec -it ever-db psql -U ever -d ever_db
```

---

## 6. 개발 중 자주 부딪히는 상황

### 6.1 프론트 코드 저장했는데 반영이 안 될 때

1. 브라우저 강력 새로고침
2. `docker compose -p ever-app restart frontend`
3. package 의존성 변경이 있었다면 `docker compose -p ever-app up -d --build frontend`

### 6.2 backend 코드 저장했는데 반영이 안 될 때

- 먼저 `docker logs ever-backend -f`로 reload 로그를 확인
- 안 되면 `docker compose -p ever-app restart backend`
- requirements 변경 시 `docker compose -p ever-app up -d --build backend`

### 6.3 Nginx 설정 수정 후 반영이 안 될 때

개발 환경은 bind mount 기반이라 컨테이너 재생성까지는 필요 없는 경우가 많다.

```bash
docker exec ever-nginx nginx -s reload
```

### 6.4 DB 스키마가 꼬였을 때

현재 backend는 startup 시 `create_all()`을 수행한다. 따라서 migration 실험 중 스키마가 꼬이면 아래 중 하나를 선택한다.

1. 완전 초기화: `docker compose -p ever-app down -v`
2. 현 상태를 유지하면서 revision만 맞추기: `alembic stamp head`

---

## 7. 네이티브 backend 실행 - 선택 경로

### 7.1 언제 쓰는가

- Docker 없이 빠르게 Python 디버깅할 때
- breakpoint/debugger를 편하게 걸고 싶을 때
- SQLite로 최소 기동만 필요할 때

### 7.2 실행 절차

```bash
cd ever/backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 7.3 중요한 차이점

- 코드 기본값 `database_url`은 SQLite다.
- Compose에서는 PostgreSQL을 사용한다.
- 네이티브 실행에서 운영과 같은 동작을 원하면 `DATABASE_URL`을 PostgreSQL DSN으로 직접 넣어야 한다.

예:

```bash
export DATABASE_URL='postgresql+asyncpg://ever:dev_password@localhost:5432/ever_db'
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 7.4 SQLite 경로의 의미

기본 SQLite는 `sqlite+aiosqlite:///./ever.db`다. 즉 실행 디렉터리(`ever/backend`)에 `ever.db`가 생성된다.

---

## 8. 네이티브 frontend 실행 - 선택 경로

### 8.1 실행 절차

```bash
cd ever/frontend
corepack enable
corepack prepare pnpm@9.15.9 --activate
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

### 8.2 접속과 API 프록시

- frontend: `http://localhost:3000`
- `next.config.ts` rewrite가 `/api/v1/*`를 `http://localhost:8000/api/v1/*`로 보낸다.

즉 backend도 따로 띄워야 한다.

### 8.3 언제 Compose 대신 네이티브 실행이 유리한가

- frontend 단일 디버깅
- Next.js route/component 디버깅
- Vitest 단위 테스트 실행

---

## 9. 네이티브 SDK 실행 - 선택 경로

### 9.1 실행 절차

```bash
cd ever/sdk
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

### 9.2 frontend에 최신 SDK 소스 반영

```bash
cd ever/frontend
pnpm run sdk:use-tarball
```

동작 순서:

1. `sdk` 빌드
2. `pnpm pack --pack-destination .tarballs`
3. frontend에 새 tarball 경로를 `pnpm add --save-exact`

### 9.3 registry 버전으로 되돌리기

```bash
cd ever/frontend
pnpm run sdk:use-version -- 1.0.8
```

---

## 10. 테스트 실행

### 10.1 backend unit test

```bash
cd ever/backend
pytest
```

### 10.2 frontend unit test

```bash
cd ever/frontend
pnpm test
```

### 10.3 SDK unit test

```bash
cd ever/sdk
pnpm test
```

### 10.4 E2E 통합 테스트

실제 스크립트는 `ever/e2e-run.sh`다.

```bash
cd ever
bash ./e2e-run.sh
```

이 스크립트는 다음 순서로 동작한다.

1. `.env.e2e` 로드
2. 기존 E2E 컨테이너/볼륨 제거
3. backend, e2e-runner 이미지 빌드
4. E2E overlay 기동
5. `e2e-runner` 실행

주의:

- E2E overlay는 frontend/nginx를 비활성화한다.
- backend를 단일 worker로 띄운다.
- mock Trellis 서버를 함께 띄운다.

---

## 11. E2E용 환경 파일 이해

`ever/.env.e2e` 실제 값은 deprecated Gradio URL 스타일을 쓴다.

예:

- `TRELLIS_GRADIO_URL`
- `FLUX_TPOSE_API_URL`
- `SAM3D_API_URL`
- `UNIRIG_GRADIO_URL`
- `MASKING_GRADIO_URL`

즉 현재 E2E 경로는 최신 FastAPI task contract가 아니라 과거 Gradio fallback 경로와 일부 혼재되어 있다. 포팅 후 E2E를 계속 유지할 계획이라면 E2E 경로도 최신 API contract 기준으로 정리하는 것이 좋다.

---

## 12. 개발 환경 검증 체크리스트

다음 항목이 모두 통과하면 로컬 개발 환경 포팅은 1차 완료로 봐도 된다.

- [ ] `docker compose -p ever-app up -d --build` 성공
- [ ] `http://localhost` 진입 성공
- [ ] `http://localhost/api/v1/health` 응답 성공
- [ ] backend 로그에 startup 예외 없음
- [ ] PostgreSQL direct connect 가능
- [ ] frontend `pnpm test` 또는 SDK `pnpm test` 실행 성공

---

## 13. 다음 단계

- backend 내부 구조: `04-backend-porting.md`
- frontend와 SDK 상세: `05-frontend-sdk-porting.md`
