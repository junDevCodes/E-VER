# 07. Monitoring, Nginx, and CI/CD

이 문서는 운영 웹 진입점인 Nginx, 모니터링 스택, Jenkins CI/CD를 실제 코드 기준으로 정리한다.

---

## 1. Nginx 포팅

### 1.1 이미지 구조

`ever/nginx/Dockerfile` 기준:

- `dev`: `nginx:1.25-alpine`
- `prod`: `nginx:1.25-alpine` + `conf.d/prod.conf` copy

중요:

- 개발은 bind mount로 `dev.conf`를 쓴다.
- 운영은 `prod.conf`를 이미지에 bake 한다.

즉 운영 설정 변경 시 이미지 재빌드가 필요하다.

### 1.2 개발 설정 요약

파일: `ever/nginx/conf.d/dev.conf`

핵심:

- `listen 80`
- `server_name localhost`
- `/ -> frontend:3000`
- `/api/v1/ -> backend:8000`
- HMR WebSocket upgrade 허용
- `/static/*`, `/assets/*`를 `/data` 기반으로 직접 서빙
- `client_max_body_size 50M`

### 1.3 운영 설정 요약

파일: `ever/nginx/conf.d/prod.conf`

핵심:

- 80 -> 443 redirect
- `server_name j14m104.p.ssafy.io`
- TLS `TLSv1.3` only
- 인증서 경로 `/etc/letsencrypt/live/p.ssafy.io/...`
- `/ -> frontend:3000`
- `/api/v1/ -> backend:8000`
- `/jenkins/ -> ever-jenkins:8080`
- `/grafana/ -> ever-grafana:3000`
- `/api/v1/metrics` public deny

### 1.4 정적 파일 경로

운영/개발 공통 alias:

- `/static/uploads/ -> /data/uploads/`
- `/static/glb/ -> /data/assets/glb/`
- `/static/rigged/ -> /data/assets/rigged/`
- `/static/garments/ -> /data/assets/garments/`
- `/assets/ -> /data/assets/`

즉 backend가 `/data`에 파일을 만들고 nginx가 그 파일을 직접 읽는다.

---

## 2. Monitoring stack 포팅

### 2.1 기동 전제

`docker-compose.monitoring.yml`은 다음을 요구한다.

1. `ever_app_backend` 네트워크 존재
2. `ever_monitoring` 네트워크 존재

즉 앱 코어 먼저, monitoring 나중이 기본 순서다.

### 2.2 실제 서비스 구성

| 서비스 | 역할 |
| --- | --- |
| `prometheus` | 메트릭 수집 |
| `postgres-exporter` | PostgreSQL exporter |
| `redis-exporter` | Redis exporter |
| `node-exporter` | 호스트 메트릭 |
| `process-exporter` | 프로세스별 메트릭 |
| `grafana` | 대시보드 |

### 2.3 실행 명령

```bash
cd ever
docker network create --driver bridge ever_monitoring || true
docker compose -p ever-mon -f docker-compose.monitoring.yml up -d
```

### 2.4 Prometheus 설정

파일: `ever/monitoring/prometheus/prometheus.yml`

실제 값:

- scrape interval: 15s
- evaluation interval: 15s
- scrape timeout: 10s
- retention: 15d

스크랩 대상:

- `localhost:9090`
- `ever-backend:8000/api/v1/metrics`
- `node-exporter:9100`
- `process-exporter:9256`
- `ever-postgres-exporter:9187`
- `ever-redis-exporter:9121`

### 2.5 Grafana 설정

`docker-compose.monitoring.yml` 기준:

- `GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASSWORD:-admin}`
- `GF_SERVER_ROOT_URL=https://j14m104.p.ssafy.io/grafana/`
- `GF_SERVER_SERVE_FROM_SUB_PATH=true`

프로비저닝 파일:

- datasource: `ever/monitoring/grafana/provisioning/datasources/datasource.yml`
- dashboards: `ever/monitoring/grafana/provisioning/dashboards/dashboard.yml`

### 2.6 Exporter 관련 주의

- node-exporter와 process-exporter는 host `/proc`, `/sys`, `/` bind mount에 의존한다.
- process-exporter는 다음 프로세스를 수집 대상으로 둔다.
  - `uvicorn`
  - `nginx`
  - `postgres`
  - `redis-server`
  - `java.*jenkins`
  - `prometheus`
  - `grafana`
  - `dockerd`
  - `containerd`

### 2.7 Grafana/Prometheus 흔한 오류

monitoring compose 주석이 강조하는 핵심:

- bind mount 대상 파일이 없으면 Docker가 빈 디렉터리를 만들어 서비스가 깨질 수 있다.

특히 주의 파일:

- `./monitoring/prometheus/prometheus.yml`
- `./monitoring/process_exporter/config.yml`

---

## 3. Jenkins stack 포팅

### 3.1 Jenkins 이미지

파일: `ever/jenkins/Dockerfile`

구성:

- base image: `jenkins/jenkins:lts-jdk21`
- setup wizard off
- `/jenkins` prefix
- JCasC 경로 `/var/jenkins_casc`
- plugin 사전 설치
- Docker CLI + Compose plugin 설치

### 3.2 Jenkins compose 서비스

파일: `ever/docker-compose.cicd.yml`

핵심 설정:

- `127.0.0.1:8080:8080`
- `127.0.0.1:50000:50000`
- `jenkins_data:/var/jenkins_home`
- `./jenkins/casc:/var/jenkins_casc:ro`
- `/var/run/docker.sock:/var/run/docker.sock`
- `${HOST_PROJECT_DIR}:${HOST_PROJECT_DIR}`
- `group_add: ${DOCKER_GID:-999}`

### 3.3 Jenkins agent image

`jenkins-agent`는 profile-gated build-only 서비스다. 일반 `up -d`로는 실행되지 않고, 필요할 때 이미지만 빌드한다.

### 3.4 실행 명령

```bash
cd ever
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d --build
```

재빌드:

```bash
docker compose -p ever-cicd -f docker-compose.cicd.yml build --no-cache
docker compose -p ever-cicd -f docker-compose.cicd.yml up -d
```

---

## 4. JCasC 포팅

### 4.1 파일 위치

- `ever/jenkins/casc/jenkins.yaml`

### 4.2 실제 설정 내용

- local admin user 생성
- 익명 읽기 금지
- Jenkins URL을 `https://j14m104.p.ssafy.io/jenkins/`로 설정
- GitLab connection 정의 (`gitlab-api-token` credential ID 필요)
- built-in node executors = 2

### 4.3 중요한 의미

JCasC는 Jenkins가 뜰 때마다 다시 적용된다. 즉 UI에서 수동 수정한 값이 재기동 시 덮어써질 수 있다.

운영에서 변경을 영구 반영하려면 YAML을 수정해야 한다.

---

## 5. Jenkins plugin 구성

파일: `ever/jenkins/plugins.txt`

실제 포함 플러그인 그룹:

- configuration-as-code
- git
- workflow-aggregator
- pipeline-stage-view
- pipeline-utility-steps
- docker-workflow
- docker-plugin
- credentials
- credentials-binding
- ssh-agent
- gitlab-plugin
- generic-webhook-trigger
- timestamper
- ws-cleanup
- locale
- antisamy-markup-formatter

플러그인 업데이트 후 주의:

- 이미 `ever_jenkins_data` volume에 복사된 플러그인은 이미지 재빌드만으로 자동 갱신되지 않을 수 있다.

---

## 6. Jenkinsfile 실제 배포 흐름

### 6.1 파일 위치

- `ever/Jenkinsfile`

### 6.2 변경 감지 규칙

| 변경 범위 | 트리거되는 동작 |
| --- | --- |
| `ever/frontend/`, `ever/tests/frontend/` | frontend image build |
| `ever/backend/`, `ever/tests/backend/` | backend image build |
| `ever/nginx/`, `ever/tests/nginx/` | nginx image build |
| `ever/docker-compose*`, `ever/tests/compose/` | app redeploy |
| `ever/monitoring/`, `ever/tests/monitoring/` | monitoring deploy |
| `ever/jenkins/`, `ever/tests/jenkins/` | Jenkins image build only |

### 6.3 실제 stages

1. Checkout
2. Detect Changes
3. Ensure Networks
4. Build Frontend
5. Build Backend
6. Build Nginx
7. Deploy App
8. Deploy Monitoring
9. Build Jenkins
10. Health Check

### 6.4 중요한 구현 포인트

- `git lfs pull` 필수
- `ever_monitoring`, `ever_cicd` 네트워크를 stage에서 미리 생성
- frontend `.env`는 secret file credential로 build 시 주입
- backend `.env`도 secret file credential로 운영 대상 경로에 복사
- `docker compose up -d --remove-orphans` 사용
- health check 실패 시 이전 `build-${n}` tag로 rollback 시도

### 6.5 운영 대상 경로

Jenkins는 `$HOST_PROJECT_DIR`를 기준으로 compose 파일과 env 파일을 복사하고, 그 경로에서 배포를 수행한다.

즉 운영 서버에 소스가 존재해야 하며, Jenkins 컨테이너와 호스트 모두에서 같은 절대 경로로 보이도록 bind mount해야 한다.

---

## 7. tests/ 트리거 파일

실제 저장소에는 아래 테스트 트리거 디렉터리가 있다.

- `ever/tests/frontend/trigger.txt`
- `ever/tests/backend/trigger.txt`
- `ever/tests/nginx/trigger.txt`
- `ever/tests/monitoring/trigger.txt`
- `ever/tests/jenkins/trigger.txt`
- `ever/tests/compose/trigger.txt`

Jenkinsfile의 변경 감지 규칙에 따라 이 파일들만 수정해도 해당 stage를 테스트용으로 트리거할 수 있다.

---

## 8. 운영에 필요한 Jenkins credential

코드 기준 최소 필요 credential:

| ID | 타입 | 쓰이는 곳 |
| --- | --- | --- |
| `gitlab-api-token` | secret text / token | JCasC GitLab connection |
| `frontend-env` | secret file | frontend build stage |
| `backend-env` | secret file | app deploy stage |

이 값들은 코드에서 참조만 하며 자동 생성되지 않는다. 최초 포팅 시 Jenkins UI 또는 별도 JCasC 확장으로 수동 등록해야 한다.

---

## 9. 인프라 체크리스트

### 9.1 Nginx

- [ ] dev/prod 설정 차이 이해
- [ ] 운영은 image bake 방식임을 이해
- [ ] `/api/v1/metrics`가 public deny 되는 이유 이해

### 9.2 Monitoring

- [ ] `ever_monitoring` 네트워크 생성
- [ ] `ever_app_backend` 선행 생성 확인
- [ ] Prometheus target 상태 확인
- [ ] Grafana `/grafana/` subpath 동작 확인

### 9.3 Jenkins

- [ ] `DOCKER_GID` 반영 확인
- [ ] `HOST_PROJECT_DIR` 반영 확인
- [ ] required credentials 등록
- [ ] webhook/job 연결

---

## 10. 다음 단계

- 운영 배포 상세: `08-production-deployment.md`
- 장애 대응/불일치: `09-troubleshooting-and-known-mismatches.md`
