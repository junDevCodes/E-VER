# 09. Troubleshooting and Known Mismatches

이 문서는 실제 코드 기준으로 자주 발생하는 문제, 해결 방법, 기존 설명과 실제 구현이 다른 지점을 정리한다. 포팅 완료 후에도 이 문서를 운영 runbook처럼 활용할 수 있다.

---

## 1. 가장 자주 터지는 문제 TOP 10

### 1.1 `REDIS_PASSWORD must be set`

원인:

- `docker-compose.yml`에서 `${REDIS_PASSWORD:?REDIS_PASSWORD must be set}` 사용

해결:

- 루트 `ever/.env`에 `REDIS_PASSWORD` 추가

주의:

- backend 앱은 현재 Redis를 실제 사용하지 않아도 compose는 이 값을 요구한다.

---

### 1.2 신규 DB에서 `alembic upgrade head`가 DuplicateTableError

원인:

- backend startup 시 `Base.metadata.create_all()` 선실행

해결:

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic stamp head"
```

또는 migration-first 방식으로 코드를 수정하고 운용한다.

---

### 1.3 prod 기동했는데 개발 설정으로 떠버림

원인:

- `docker-compose.override.yml` 자동 병합

해결:

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d
```

---

### 1.4 prod Nginx 설정 수정 후 반영 안 됨

원인:

- 운영 Nginx는 bind mount가 아니라 이미지 bake 방식

해결:

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml build nginx
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d nginx
```

---

### 1.5 monitoring stack이 네트워크 오류로 안 뜸

원인 후보:

1. `ever_app_backend` 미생성
2. `ever_monitoring` 외부 네트워크 미생성

해결:

```bash
docker network create --driver bridge ever_monitoring || true
docker compose -p ever-app up -d
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
```

---

### 1.6 frontend build가 SDK 때문에 실패

원인 후보:

1. `sdk/.tarballs/*.tgz` 없음
2. build context를 `ever/frontend`로 잡음
3. tarball이 오래돼 최신 SDK 소스를 반영 안 함

해결:

```bash
cd ever/frontend
pnpm run sdk:use-tarball
```

그리고 Docker build는 반드시 `ever/` 루트 context에서 수행한다.

---

### 1.7 VTON/Trellis/UniRig/Masking URL이 비어 있어 기능이 안 됨

원인:

- backend 설정상 URL이 비어 있으면 기능만 비활성화되고 서버 자체는 정상 부팅

해결:

```bash
curl http://localhost/api/v1/internal/dependencies/health
```

여기서 `not_configured` 상태를 먼저 확인한다.

---

### 1.8 Trellis 결과 GLB가 먼지처럼 깨짐

원인:

- active sparse conv backend가 `spconv`

해결:

- Trellis notebook에서 `SPARSE_CONV_BACKEND=flex_gemm` 유지

---

### 1.9 UniRig에서 `bpy` 또는 flash-attn 관련 오류

원인:

- Colab runtime/Python 버전 불일치
- `bpy` wheel 미설치
- flash-attn shim 미설치 또는 metadata 누락

해결:

- runtime 2025.07 / Python 3.11 사용
- notebook Cell D 전체 재실행
- `.dist-info` 포함 flash-attn shim 검증 통과 확인

---

### 1.10 internal asset lab runtime API 예외

원인:

- `settings.trellis_gradio_timeout_seconds` 참조 버그

해결:

- internal asset lab을 쓰기 전 `app/internal_asset_lab/service.py` 수정

---

## 2. 코드와 문서 간 실제 불일치

아래 항목은 인수인계 문서에 반드시 같이 남겨야 한다.

### 2.1 Nginx prod 설정 방식 설명 불일치

- `nginx/conf.d/prod.conf` 주석은 bind mount처럼 설명
- 실제 배포는 `nginx/Dockerfile`로 image bake

### 2.2 monitoring 구성 축약 설명

- 일부 문서는 Prometheus/Grafana/Node/Process 정도만 강조
- 실제 compose는 postgres-exporter, redis-exporter 포함

### 2.3 Redis 사용 여부

- 인프라에는 Redis 존재
- backend 앱은 실제 Redis client 의존성이 없음

### 2.4 Colab README와 실제 recipe 구조 차이

- `colab/README.md`는 각 서비스가 `requirements*.txt`, `notebook_manifest.yaml` 등을 모두 가진다고 설명
- 실제 `vton-flux/recipe/`는 `recipe.yaml`과 `docs/`만 확인됨

### 2.5 frontend Playwright 상태

- dependency와 spec는 존재
- config와 script는 없음

### 2.6 HTTP contract와 실제 notebook 구현 차이

- UniRig status payload는 contract full shape를 따르지 않음
- VTON generate/status/result shape도 contract와 다름
- backend가 fallback 로직으로 흡수 중

---

## 3. 서비스별 디버깅 포인트

### 3.1 frontend

체크 순서:

1. `pnpm install --frozen-lockfile`
2. SDK tarball 존재 확인
3. `pnpm build`
4. `.env` 값 확인
5. backend API base URL 확인

### 3.2 backend

체크 순서:

1. `docker logs ever-backend`
2. `/health` 확인
3. DB 연결 확인
4. Alembic current 확인
5. external dependencies health 확인

### 3.3 Nginx

체크 순서:

1. `docker logs ever-nginx`
2. frontend/backend upstream 직접 확인
3. prod라면 인증서 파일 경로 확인
4. `/jenkins/`, `/grafana/` upstream 네트워크 확인

### 3.4 monitoring

체크 순서:

1. network 존재 확인
2. bind mount 파일 존재 확인
3. Prometheus target status 확인
4. Grafana root_url/subpath 확인

### 3.5 Jenkins

체크 순서:

1. docker.sock 접근 확인
2. `DOCKER_GID` 확인
3. required credentials 존재 확인
4. `HOST_PROJECT_DIR` bind mount 확인
5. webhook/job 연결 확인

---

## 4. 인수인계 후 개선 권장 목록

포팅 완료 후 바로 운영하기보다 아래 개선을 권장한다.

### 4.1 보안 개선

- 하드코딩된 ngrok token 제거
- 하드코딩된 `ever-pipeline-2026` 제거
- VTON notebook의 API key 출력 제거

### 4.2 backend 개선

- `create_all()` 제거 또는 flag 뒤로 이동
- Redis 미사용이면 compose/monitoring 구조 정리
- internal asset lab 설정 필드 mismatch 수정

### 4.3 frontend 개선

- Playwright config 추가
- Dockerfile의 pnpm 버전을 packageManager와 일치시킴
- `.env.example`에 숨은 env 변수 반영

### 4.4 AI pipeline 개선

- UniRig/VTON endpoint를 공통 contract에 완전히 맞춤
- notebook secret을 env/secret storage로 이동
- E2E overlay를 Gradio fallback이 아닌 HTTP contract 기준으로 정리

---

## 5. 최종 인수인계 체크리스트

### 5.1 앱 코어

- [ ] Docker Compose 개발 환경 재현 완료
- [ ] 운영 compose 기동 완료
- [ ] Nginx/Frontend/Backend/DB 구조 이해 완료

### 5.2 운영 인프라

- [ ] monitoring stack 기동 확인
- [ ] Jenkins 기동 및 credentials 등록 완료
- [ ] TLS 인증서 경로 검증 완료

### 5.3 AI 계층

- [ ] Trellis/UniRig/Masking health 검증 완료
- [ ] 필요 시 VTON까지 검증 완료
- [ ] backend dependency health endpoint 정상 확인

### 5.4 문서/정합성

- [ ] 코드와 충돌하는 레거시 문서 식별 완료
- [ ] 이 폴더 문서를 기준으로 인수인계 진행

---

## 6. 결론

E-VER 포팅의 핵심 난점은 단순 개발 환경이 아니라, 앱 코어와 외부 GPU 계층을 동시에 이해해야 한다는 점이다. 장애가 날 때도 둘 중 어디 문제인지 먼저 분리해야 한다.

운영 관점에서는 아래 세 문장만 기억해도 된다.

1. 앱 코어는 Docker Compose로 먼저 살린다.
2. AI 파이프라인은 notebook과 실제 backend client를 함께 본다.
3. 운영 이전에는 하드코딩 secret부터 제거한다.
