# AR-VTON Prototype - Agent Task 실행 매뉴얼

## 프로젝트 개요
웹 브라우저 기반 AR 가상 피팅 프로토타입. 웹캠 피드 위에 3D 의류를 실시간 오버레이하여 가상 착용 경험을 제공한다.

## 기술 스택
- **Frontend**: Next.js 14 + TypeScript + React Three Fiber + Three.js
- **Pose Tracking**: MediaPipe Pose Landmarker + Kalidokit
- **Physics**: Custom Spring-Mass Cloth Simulation (Verlet Integration)
- **Backend**: FastAPI + Python
- **Rigging**: Blender Headless (Python Script)
- **3D 모델**: TRELLIS.2 생성 GLB (리깅 미적용, 사전 생성본 사용)

## 아키텍처
```
[웹캠] → [MediaPipe 33 Landmarks] → [Kalidokit Pose Solver]
                                              │
[신체 측정 모듈] → [의류 스케일링]              │
                                              ▼
[GLB 원본] → [Blender Auto-Rig] → [Rigged SkinnedMesh]
                                              │
                                              ▼
                                    [Cloth Physics Simulation]
                                              │
                                              ▼
                                    [R3F 렌더링: 웹캠 배경 + 3D 의류]
```

## 실행 순서 및 병렬 구조

```
STEP 1  ─── TASK 1 (프로젝트 초기 설정)
              │
              ▼
STEP 2  ┬── TASK 1 (Frontend R3F 씬)         ← 4개 병렬
        ├── TASK 2 (Blender 리깅)
        ├── TASK 3 (Backend API)
        └── TASK 4 (MediaPipe Pose 모듈)
              │
              ▼
STEP 3  ─── TASK 1 (Pose→의류 애니메이션)     ← STEP2 전체 완료 후
              │
              ▼
STEP 4  ┬── TASK 1 (Cloth Physics 엔진)       ← 3개 병렬
        ├── TASK 2 (신체 측정 통합)
        └── TASK 3 (UI 컴포넌트)
              │
              ▼
STEP 5  ─── TASK 1 (최종 통합 및 최적화)       ← STEP4 전체 완료 후
```

## 실행 요약 테이블

| STEP | 병렬 수 | TASK 파일 | 설명 |
|------|---------|-----------|------|
| 1 | 1 | `STEP1_TASK1_project-setup.md` | 브랜치 생성, 구조 수립, 패키지 초기화 |
| 2 | 4 | `STEP2_TASK1_frontend-r3f-scene.md` | R3F Canvas + 웹캠 배경 + GLB 로드 |
| 2 | ↑ | `STEP2_TASK2_blender-rigging.md` | Blender 리깅 스크립트 + GLB 리깅 |
| 2 | ↑ | `STEP2_TASK3_backend-api.md` | FastAPI 서버 + 전체 API 엔드포인트 |
| 2 | ↑ | `STEP2_TASK4_mediapipe-pose.md` | MediaPipe + Kalidokit 포즈 모듈 |
| 3 | 1 | `STEP3_TASK1_pose-driven-animation.md` | 포즈→의류 본 매핑 + 실시간 변형 |
| 4 | 3 | `STEP4_TASK1_cloth-physics.md` | Spring-Mass 물리 시뮬레이션 |
| 4 | ↑ | `STEP4_TASK2_measurement-integration.md` | 신체 측정 TS 변환 + 스케일링 |
| 4 | ↑ | `STEP4_TASK3_ui-components.md` | 메인 UI + 디버그 패널 |
| 5 | 1 | `STEP5_TASK1_final-integration.md` | 전체 통합 + 최적화 + 테스트 |

## 규칙

### Git 컨벤션
- 브랜치: `feat/ar-prototype` (dev 기반)
- 커밋: `<type>(<scope>): <subject>` (50자 이내)
- 파일명: TypeScript → `camelCase`, Python → `snake_case`, 컴포넌트 → `PascalCase`

### 경로 정보
- 프로젝트 루트: `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104`
- 샘플 GLB: `C:/Users/SSAFY/Desktop/project_ssafy/test_sample/sample_2026-03-05T063922.644.glb`
- 신체 측정 브랜치: `origin/feat/LJY_body_measure`

### 에이전트 작업 규칙
1. 각 TASK 문서의 "검증 체크리스트"를 반드시 통과해야 완료
2. 파일 생성 시 문서에 명시된 경로를 정확히 따를 것
3. 패키지 설치 시 문서에 명시된 버전을 우선 사용
4. 코드 작성 시 TypeScript strict mode 준수
5. 에러 발생 시 자체 해결 시도 후 해결 불가 시 주석으로 TODO 표시
