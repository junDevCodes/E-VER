# E2E 통합 테스트

Docker 환경에서 전체 API 흐름을 검증하는 E2E 테스트 러너.

## 빠른 시작

```bash
# 1) Docker stack 실행 (mock 모드)
cd ever
docker compose --env-file .env.e2e \
  -f docker-compose.yml -f docker-compose.e2e.yml up -d --build

# 2) E2E 러너 실행
cd ever/backend
pip install -r e2e/requirements.txt
python -m e2e --mock --base-url http://localhost:8000

# 3) 정리
cd ever
docker compose --env-file .env.e2e \
  -f docker-compose.yml -f docker-compose.e2e.yml down -v
```

## CLI 옵션

| 옵션 | 설명 |
|------|------|
| `--mock` | AI mock 서버 모드 (기본) |
| `--live` | 실제 Colab 서비스 모드 |
| `--base-url` | API base URL |
| `--db-dsn` | PostgreSQL 직접 접속 DSN |
| `--only ID...` | 특정 시나리오만 실행 |
| `--exclude ID...` | 특정 시나리오 제외 |
| `--fail-fast` | 첫 실패에서 중단 |
| `--json-report PATH` | JSON 리포트 저장 |

## 시나리오 목록

| Phase | ID | 이름 |
|-------|----|------|
| P0 | ENV-001 | 기본 프리플라이트 |
| P0 | ENV-002 | 이메일 bypass 프리플라이트 |
| P1 | CTL-001 | auto-trigger 비활성 확인 |
| P1 | CTL-002 | scanner 비활성 확인 |
| P2 | AUTH-001 | 미인증 로그인 차단 |
| P2 | AUTH-002 | register-verify-login 성공 |
| P2 | BOOT-001 | vendor 온보딩 |
| P2 | BOOT-002 | admin 브랜드 생성 |
| P3 | G3D-001 | front-only generate-3d 성공 |
| P3 | G3D-002 | front+back generate-3d 성공 |
| P4 | G3D-102 | front 없음 400 |
| P4 | G3D-104 | source-only 업로드 제한 |
| P4 | G3D-105 | internal image 숨김 |
| P4 | G3D-107 | vendor 타 브랜드 403 |
| P4 | G3D-108 | 미인증 401 |
| P5 | AV-001 | body-avatar 생성 성공 |
| P5 | AV-002 | same-user upsert |
| P6 | AV-101 | vendor 403 |
| P6 | AV-102 | same-user 동시 요청 409 |
| P7 | DB-001 | user_id UNIQUE 제약 |
| P7 | DB-004 | failed CHECK 제약 |
| P8 | LIVE-001 | garment GLB 품질 (live 전용) |
| P8 | LIVE-002 | avatar GLB 품질 (live 전용) |

## 아키텍처

```
e2e/
  cli.py           # CLI 진입점
  config.py        # 설정
  context.py       # 공유 컨텍스트
  registry.py      # @scenario 데코레이터 + phase 관리
  runner.py        # phase 오케스트레이션
  http_client.py   # API 호출 helper
  db_client.py     # PostgreSQL 직접 쿼리
  polling.py       # pipeline 상태 폴링
  reporting.py     # 결과 출력
  scenarios/       # 시나리오 구현
  mock/            # Gradio mock 서버
```
