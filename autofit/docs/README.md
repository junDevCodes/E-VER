# AutoFit v2 — 개발자 가이드 문서 (Documentation Hub)

> **프로젝트**: AutoFit v2
> **도메인**: `j14m104.p.ssafy.io`
> **기술 스택**: Nginx 1.25 + FastAPI 0.115 + PostgreSQL 16 + Redis 7 + Jenkins LTS + Prometheus 2.48 + Grafana 10.2
> **레포지토리 구조**: 모노레포 (Monorepo)

---

## 문서 목록

| # | 문서 | 설명 | 대상 |
|---|------|------|------|
| 01 | [아키텍처 개요](./01-architecture.md) | 시스템 아키텍처, 네트워크 토폴로지, 서비스 간 통신 흐름 | 전체 팀 |
| 02 | [시작하기 (공통 설정)](./02-getting-started.md) | 사전 준비, 환경 변수, 필수 소프트웨어 | 신규 합류자 |
| 03 | [개발 환경 가이드](./03-development.md) | 로컬 개발 환경 구축, 핫 리로드, 디버깅 | Backend / Frontend 개발자 |
| 04 | [프로덕션 배포 가이드](./04-production.md) | 프로덕션 배포, TLS, 리소스 제한, 보안 설정 | DevOps / 배포 담당자 |
| 05 | [Jenkins CI/CD 가이드](./05-jenkins-cicd.md) | Jenkins 설정, JCasC, 파이프라인, GitLab 연동, Webhook | DevOps / CI/CD 담당자 |
| 06 | [모니터링 가이드](./06-monitoring.md) | Prometheus + Grafana, 메트릭 수집, 대시보드, 알림 설정 | DevOps / Backend 개발자 |
| 07 | [모노레포 구조 가이드](./07-monorepo.md) | 모노레포 디렉토리 구조, 컨벤션, 확장 전략 | 전체 팀 |
| 08 | [Docker Compose 명령어 레퍼런스](./08-docker-commands.md) | 모든 환경별 Docker Compose 실행/중지/빌드 명령어 총정리 | 전체 팀 |
| 09 | [트러블슈팅 가이드](./09-troubleshooting.md) | 자주 발생하는 문제와 해결 방법 | 전체 팀 |
| 10 | [보안 가이드](./10-security.md) | 네트워크 격리, 시크릿 관리, TLS, 접근 제어 | DevOps / 보안 담당자 |

---

## 빠른 시작 (Quick Start)

```bash
# 1) 레포 클론
git clone <repo-url> && cd autofit

# 2) 환경 변수 설정
cp .env.example .env && vim .env

# 3-A) 개발 환경 기동
docker compose -p autofit-app up -d --build

# 3-B) 프로덕션 전체 스택 기동
docker compose -p autofit-app -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose -p autofit-cicd -f docker-compose.cicd.yml up -d
docker compose -p autofit-mon -f docker-compose.monitoring.yml up -d
```

---

## Compose 프로젝트 맵

```
autofit/
├── autofit-app    →  docker-compose.yml + override.yml (개발) 또는 prod.yml (프로덕션)
├── autofit-cicd   →  docker-compose.cicd.yml
└── autofit-mon    →  docker-compose.monitoring.yml
```

각 프로젝트는 **독립된 네트워크**에서 실행되며, 서로 간섭하지 않습니다.
상세 내용은 각 문서를 참조하세요.
