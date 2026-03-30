# 08. Production Deployment

이 문서는 운영 서버에 E-VER를 실제 배포하는 절차를 단계별로 정리한다. 수동 배포와 Jenkins 기반 배포 둘 다 다룬다.

---

## 1. 운영 배포 기본 원칙

운영 배포의 핵심은 세 가지다.

1. 앱 코어, 모니터링, Jenkins는 독립 Compose 프로젝트다.
2. prod Nginx는 외부 네트워크에 join하므로 네트워크를 먼저 준비해야 한다.
3. backend는 startup 시 `create_all()`을 하므로 신규 DB 초기화 순서를 신중히 잡아야 한다.

---

## 2. 운영 서버 사전 조건

### 2.1 필수 상태

- Docker Engine 설치
- Docker Compose v2 사용 가능
- `ever/` 소스 배치 완료
- `ever/.env` 작성 완료
- `ever/backend/.env` 작성 완료
- 필요 시 frontend 빌드용 env 확보
- `/etc/letsencrypt/live/p.ssafy.io/` 인증서 존재
- 방화벽에서 80/443 허용

### 2.2 권장 디렉터리

Jenkinsfile과 기존 문서가 기본적으로 기대하는 운영 경로는 다음이다.

```text
/home/ubuntu/ever
```

반드시 이 경로일 필요는 없지만, 바꾸면 `HOST_PROJECT_DIR`도 함께 바꿔야 한다.

---

## 3. 운영용 환경 파일 준비

### 3.1 루트 `.env`

운영 예시:

```dotenv
DB_PASSWORD=<strong-db-password>
REDIS_PASSWORD=<strong-redis-password>
SECRET_KEY=<strong-secret>
JENKINS_ADMIN_PASSWORD=<jenkins-admin-password>
GRAFANA_PASSWORD=<grafana-admin-password>
DOCKER_GID=<docker-group-gid>
HOST_PROJECT_DIR=/home/ubuntu/ever
```

### 3.2 `backend/.env`

운영에서는 최소한 아래를 실제 값으로 채워야 한다.

- SMTP 설정
- Google OAuth 설정
- 외부 GPU 서비스 URL/API KEY
- feature flag
- fixed model 관련 값

### 3.3 frontend env

운영에서 frontend는 Jenkins build 시 secret file credential로 주입하는 흐름이 기본이다. 수동 배포라면 frontend build에 필요한 `.env`도 별도로 준비해야 한다.

---

## 4. 운영 네트워크 준비

### 4.1 외부 네트워크 생성

```bash
cd ever
docker network create --driver bridge ever_monitoring || true
docker network create --driver bridge ever_cicd || true
```

이 네트워크는 prod nginx가 monitoring/Jenkins 컨테이너를 직접 프록시하기 위해 필요하다.

### 4.2 왜 먼저 만들어야 하나

`docker-compose.prod.yml`에서 nginx는 `ever_monitoring`, `ever_cicd`를 external network로 참조한다. 없으면 `docker compose up` 자체가 실패할 수 있다.

---

## 5. 수동 초기 배포 절차

### 5.1 앱 코어 기동

```bash
cd ever
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

실제 반영 사항:

- frontend -> prod stage
- backend -> prod stage
- nginx -> prod stage
- db/redis 메모리 제한 적용
- nginx 80/443 공개

### 5.2 모니터링 기동

```bash
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
```

### 5.3 Jenkins 기동

```bash
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build
```

### 5.4 권장 순서 요약

```text
네트워크 생성
-> 앱 코어
-> 모니터링
-> Jenkins
```

---

## 6. 신규 DB 초기화 전략

### 6.1 현재 코드 그대로 운용 시 권장

1. 앱 코어를 먼저 띄운다.
2. backend가 `create_all()`로 테이블을 만든다.
3. Alembic revision만 맞춘다.

```bash
docker exec -it ever-backend sh -lc "cd /app && PYTHONPATH=/app alembic stamp head"
```

### 6.2 이유

현재 backend는 migration-only 방식이 아니라 runtime bootstrap 방식도 함께 사용한다. 따라서 migration-first 사고로 접근하면 중복 테이블 에러를 만나기 쉽다.

---

## 7. 운영 검증 단계

### 7.1 컨테이너 상태 확인

```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
```

### 7.2 웹/API 검증

```bash
curl -I https://j14m104.p.ssafy.io
curl -I https://j14m104.p.ssafy.io/api/v1/health
```

### 7.3 내부 네트워크 검증

```bash
docker exec ever-nginx wget -qO- http://backend:8000/health
docker exec ever-nginx wget -qO- http://frontend:3000/ >/dev/null
```

### 7.4 Jenkins/Grafana 검증

```bash
curl -I https://j14m104.p.ssafy.io/jenkins/
curl -I https://j14m104.p.ssafy.io/grafana/
```

### 7.5 metrics 검증

직접 외부에서 `/api/v1/metrics`를 호출하면 deny가 정상이다. 대신 Prometheus target status와 내부 접근으로 확인한다.

---

## 8. Jenkins 기반 배포 흐름

운영이 안정화되면 직접 서버에서 compose 명령을 치기보다 Jenkins pipeline 경로를 쓰는 것이 맞다.

### 8.1 Jenkins가 실제로 하는 일

1. GitLab push 감지
2. 변경 파일 범위 판별
3. 필요한 이미지(frontend/backend/nginx)만 build
4. 운영 서버의 `$HOST_PROJECT_DIR`에 compose/env 파일 복사
5. `docker compose up -d --remove-orphans`
6. health check
7. 실패 시 rollback 시도

### 8.2 Jenkins가 관리하는 파일

Deploy App stage에서 실제 복사하는 대표 파일:

- `docker-compose.yml`
- `docker-compose.prod.yml`
- `backend/.env`
- `monitoring/prometheus/prometheus.yml`

Deploy Monitoring stage에서는:

- `docker-compose.monitoring.yml`
- `monitoring/` 전체

즉 운영 서버의 실제 배포 소스는 Jenkins workspace가 아니라 `$HOST_PROJECT_DIR`에 복사된 결과물이다.

---

## 9. 운영에서 자주 하는 작업

### 9.1 앱 코어 재배포

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

### 9.2 특정 서비스만 다시 올리기

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d backend
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d frontend
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d nginx
```

### 9.3 Nginx 설정 수정 후 반영

```bash
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml build nginx
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d nginx
```

### 9.4 monitoring 재배포

```bash
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
docker kill --signal=SIGHUP ever-prometheus
docker restart ever-grafana
```

### 9.5 Jenkins 재빌드

```bash
docker compose -p ever-cicd -f docker-compose.cicd.yml build --no-cache
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
```

---

## 10. 운영 데이터 백업 전략

### 10.1 필수 백업 대상

| 우선순위 | 대상 |
| --- | --- |
| 필수 | PostgreSQL 데이터 |
| 필수 | `ever/data/` 전체 |
| 필수 | `/etc/letsencrypt/` |
| 필수 | `ever/.env`, `ever/backend/.env` |

### 10.2 선택 백업 대상

| 대상 | 이유 |
| --- | --- |
| `ever_jenkins_data` | job/history/plugin state 보존 |
| `ever_grafana_data` | dashboard preference, grafana state |
| `ever_prometheus_data` | TSDB 이력 |
| `redis_data` | 캐시/임시 데이터 |

### 10.3 `ever/data/`를 꼭 백업해야 하는 이유

이 디렉터리에는 다음이 들어 있다.

- 사용자 업로드
- 생성된 GLB
- rigged GLB
- 고정 모델 이미지
- body preset 자산
- catalog generated 산출물
- internal asset lab job 결과물

---

## 11. 서버 이관 절차 권장안

### 11.1 새 서버 준비

1. Docker/Compose 설치
2. 소스 복사
3. env 파일 복사
4. `ever/data/` 복사
5. DB dump/restore 또는 volume migration
6. `/etc/letsencrypt` 복사

### 11.2 새 서버에서 기동

```bash
docker network create --driver bridge ever_monitoring || true
docker network create --driver bridge ever_cicd || true
docker compose -p ever-app -f docker-compose.yml -f docker-compose.prod.yml up -d
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
```

### 11.3 DNS/TLS 점검

- 도메인이 새 서버로 향하는지 확인
- 인증서 경로가 그대로 유효한지 확인
- Nginx 443 기동 확인

---

## 12. 수동 롤백 전략

Jenkins가 없거나 Jenkins rollback이 실패한 경우 수동으로는 아래 접근을 쓴다.

1. 직전 정상 이미지 tag가 있으면 `latest` 재태깅
2. `docker compose up -d` 재실행
3. 불가하면 소스/compose를 직전 정상 commit으로 되돌린 뒤 재빌드

현재 Jenkins는 `build-${BUILD_NUMBER}` tag를 남기므로, 운영 표준화 차원에서는 이미지 보존 정책을 함께 운영하는 것이 좋다.

---

## 13. 운영 완료 체크리스트

- [ ] 앱 코어 5개 서비스 정상 기동
- [ ] HTTPS 정상
- [ ] Jenkins subpath 정상
- [ ] Grafana subpath 정상
- [ ] Prometheus target 정상
- [ ] backend `/health` 정상
- [ ] 필요 시 external GPU health 정상
- [ ] backup 대상 식별 완료

---

## 14. 다음 단계

- 장애 대응과 알려진 불일치: `09-troubleshooting-and-known-mismatches.md`
