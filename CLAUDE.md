# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Project Overview

WebAR 기반 가상 의류 시착 웹 애플리케이션 (AutoFit v2). 브라우저에서 실시간 바디 트래킹과 3D 의류 렌더링을 통해 온라인 가상 시착을 제공한다.

## Monorepo Structure

```
autofit/
  backend/    — FastAPI (Python) 백엔드
  frontend/   — Next.js 14 + React 18 프론트엔드
  jenkins/    — Jenkins CI/CD 파이프라인
  nginx/      — 리버스 프록시 설정
  monitoring/ — 모니터링 스택
  tests/      — E2E 테스트
```

## Backend (FastAPI)

```bash
cd autofit/backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- **Framework:** FastAPI
- **Entry point:** `autofit/backend/app/main.py`
- **Docker:** `autofit/backend/Dockerfile`

## Frontend (Next.js 14)

```bash
cd autofit/frontend
npm install
npm run dev        # 개발 서버
npm run build      # 프로덕션 빌드
npm run test:unit  # Vitest 단위 테스트
```

- **Framework:** Next.js 14 + React 18 (JS → TypeScript strict 전환 중)
- **테스트:** Vitest
- **핵심 모듈:**
  - `lib/vision/` — MediaPipe Pose, QualityGate, BodyMeasurement
  - `app/vision-bootstrap/` — 비전 검증 하네스 (hooks/components 분리)

## Infrastructure

```bash
cd autofit
docker-compose up          # 개발 환경
docker-compose -f docker-compose.prod.yml up  # 프로덕션
```

## Key Design Decisions

- **MediaPipe Pose Lite** 단일 모델 (Lite→Heavy 전환 없음)
- **QualityGate 5-check**: resolution → occlusion → backlight → framing → multi-person
- **측정 경로**: `silhouette_bmi → keypoint → user_input` fallback
- **Launch 기본 경로**: `structured user_input baseline` (height_cm 필수, weight_kg 선택)
- **MASK/WIDTH overlay**: `/vision-bootstrap` 전용 dev/debug 도구

---

## Agent 작업 문서 체계

모든 Claude Agents는 작업 시 `docs/plans/` 디렉토리의 **4문서 체계**를 기준으로 작업한다.

### 4문서 역할

| 문서 | 역할 |
|---|---|
| `docs/plans/plan.md` | 전체 완성 계획 및 기획을 큰 단위로 관리하는 **작업 기획서** |
| `docs/plans/task.md` | plan.md에서 할당된 **바로 다음 진행할 기능 단위** 작업 상세 실행 계획서 |
| `docs/plans/history.md` | 전체 작업 이력을 누적 기록하는 **영구 맥락 문서** |
| `docs/plans/checklist.md` | task.md 작업에서 점검할 완료 기준을 정리한 **작업 확인서** |

### task.md 범위 기준

- checklist.md 미완료 항목이 15개를 초과하면 기능 범위 과다로 판단한다
- 기능이 복수일 경우 plan.md에서 항목을 먼저 분리한 뒤 task.md를 재작성한다

### 작업 시작 시 (필수)

```
1. docs/plans/history.md 읽기  → 이전 맥락 파악
2. docs/plans/task.md 읽기     → 현재 작업 범위 확인
3. docs/plans/checklist.md 읽기 → 완료 기준 확인
```

### 작업 완료 시 (필수)

```
1. docs/plans/checklist.md 최종 검증 항목 체크
2. docs/plans/history.md 업데이트 (완료 내용 + 다음 세션 맥락)
3. docs/plans/task.md 완료 항목 표시
4. docs/plans/plan.md 해당 Phase 항목 체크
```

### 4문서 생명주기

| 문서 | 성격 | 완료 시 처리 |
|---|---|---|
| `plan.md` | 스프린트/마일스톤 계획 | 전체 완료 → history.md 요약 기록 → 새 sprint로 교체 |
| `task.md` | 현재 기능 단위 작업 | checklist 전부 완료 → history.md 요약 기록 → 다음 기능으로 교체 |
| `checklist.md` | task.md 검증용 | task.md와 동시 교체 |
| `history.md` | 영구 이력 | 초기화 없음. plan/task 완료 내용 모두 흡수. |

### 참고: 기존 기획 문서
- `docs/FINAL_PLANNING_DOCUMENT.md` — 프로젝트 최종 기획서
- `docs/API_SPECIFICATION.md` — API 명세
- `docs/REQUIREMENTS_SPECIFICATION.md` — 요구사항 명세
- `docs/TECH_STACK_AND_ARCHITECTURE.md` — 기술 스택 및 아키텍처
- `docs/AR_BODY_TRACKING.md` — AR 바디 트래킹 설계
- `docs/ERD.md` — 데이터베이스 ERD
