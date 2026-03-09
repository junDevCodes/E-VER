# AutoFit 프로젝트 마스터 플랜

> **버전**: v1.0
> **최종 갱신**: 2026-02-21
> **상태**: Phase A 실행 준비 완료
> **기간**: 2026-02-19 ~ 2026-04-03 (6.5주)
> **팀**: 6인 (CV/ML, 물리/그래픽스, 백엔드, 미러 UI, 인프라/대시보드, PM/QA)

---

## 1. 현황 진단 (Audit Summary)

### 1.1 구현 상태

| 산출물 | 상태 | 비고 |
|--------|:----:|------|
| 기획서 v2.0 | **완료** | 비즈니스 목표, KPI, 범위 확정 |
| 기술 스택 설계서 v2.0 | **완료** | 전 영역 기술 선정 및 근거 문서화 |
| 기술 타당성 리뷰 | **완료** | 30년차 시니어 관점 제3자 검증 |
| VTON 연구 보고서 | **완료** | SOTA 서베이 및 라이선스 분석 |
| CLAUDE.md 개발 가이드 | **완료** | BDD, DB-First, 코드 컨벤션 확정 |
| 소스 코드 | **미착수** | 0 lines |
| Git 저장소 | **미초기화** | 브랜치 전략만 문서화 |
| CI/CD | **미구성** | — |
| 테스트 | **미작성** | BDD 시나리오 형식만 확정 |

### 1.2 비즈니스 정렬도 평가

설계 문서의 기술적 깊이는 **프로덕션 수준**이다. 기획서가 불가능 항목을 명시적으로 배제하고, 타당성 리뷰에서 모듈별 등급(A/B/C)을 부여받았다. 남은 범위는 **Phase A(6주) 내 구현 가능**하다고 판정한다.

**그러나**, 설계 문서가 아무리 정교해도 코드가 0줄인 현 상태에서 W2 시작까지 환경 구축이 완료되지 않으면 전체 일정이 밀린다. **W2 환경 구축이 프로젝트의 첫 번째 크리티컬 패스**다.

---

## 2. 아키텍처 결정 기록 (ADR)

### ADR-001: 미러 디스플레이 — PySide6 + QML + QOpenGLWidget

- **결정**: 네이티브 Qt 데스크톱 애플리케이션
- **근거**: CUDA-GL interop 제로카피로 프레임 전달 <1ms. 웹 기반(10-20ms) 대비 Motion-to-Photon 14ms 절감
- **트레이드오프**: QML 학습 곡선 존재하나, 키오스크 수준 UI(버튼 + 오버레이)로 복잡도 낮음
- **리스크 완화**: Qt 공식 예제 + 산업용 24/7 검증 실적

### ADR-002: 파이프라인 — 단일 프로세스 CUDA 스트림

- **결정**: 멀티프로세스 IPC 없이, 단일 Python 프로세스에서 CUDA 스트림 오버래핑
- **근거**: NVIDIA DeepStream 검증 패턴. GPU Zero-Copy로 스테이지 간 μs급 지연
- **트레이드오프**: 장애 격리 없음 → watchdog + 자동 재시작으로 대응
- **리스크 완화**: CUDA Event 동기화로 안정성 보장. 엣지 단일 디바이스에서 멀티프로세스의 이점 부재

### ADR-003: 포즈 추정 — RTMPose (Apache 2.0)

- **결정**: RTMPose-m (rtmlib + TensorRT)
- **근거**: AP 75.8% (MediaPipe ~70% 대비 +5-8%p), GTX 1660 Ti에서 430+ FPS, Apache 2.0 상용 가능
- **트레이드오프**: 별도 인물 검출기(RTMDet) 필요하나, 단일 사용자 매장 환경에서 오버헤드 미미
- **리스크**: 사실상 없음 (등급 A)

### ADR-004: 물리 시뮬레이션 — NVIDIA Warp XPBD 직접 실행

- **결정**: Phase A에서 Warp XPBD solver를 직접 실시간 실행. Reduced-Order 모델은 Phase C로 연기
- **근거**: Reduced-Order 모델(기획서 17.4절)은 사전 FEM 시뮬레이션 데이터 생성 파이프라인이 별도 프로젝트 규모. 타당성 리뷰에서도 "Phase A에서는 직접 실행"을 권고
- **트레이드오프**: 메쉬 해상도 제한(500-1000 vertex)으로 디테일 손실. 사이즈 차이 시각화(Level 2)까지 목표
- **리스크**: 프로젝트 최대 리스크 (등급 B~C). W2-W3에 기초 실험으로 Go/No-Go 판정

### ADR-005: 3D 체형 복원 — HMR 2.0 캘리브레이션 + RTMPose 매핑 MLP

- **결정**: 초기 2초 T-pose에서 HMR 2.0으로 SMPL 파라미터 1회 추출 → 실시간은 RTMPose 키포인트 매핑 MLP
- **근거**: HMR 2.0 실시간 실행 불가(4.6 FPS). 캘리브레이션 1회 + 경량 매핑이 유일한 실시간 경로
- **리스크**: 매핑 MLP 정확도가 HMR 2.0에 미치지 못할 수 있음 (등급 B). 캘리브레이션 빈도 조정으로 완화

### ADR-006: 관리 대시보드 — React 18 + TypeScript + Vite

- **결정**: React 생태계 (Shadcn UI, TanStack Query, Zustand, Recharts)
- **근거**: 대시보드 컴포넌트 생태계 최대. R3F 3D 프리뷰 확장 가능
- **리스크**: 없음 (등급 A)

### ADR-007: 배포 — 하이브리드 (파이프라인 호스트 + 서비스 Docker)

- **결정**: 파이프라인 + 미러 UI는 호스트 OS에서 직접 실행. API/DB/Redis/모니터링은 Docker Compose
- **근거**: PySide6 + OpenGL + CUDA-GL interop의 Docker 내 동작은 X11 포워딩, GPU 드라이버 호환 이슈로 불안정. 타당성 리뷰에서도 하이브리드 배포를 권고
- **트레이드오프**: 파이프라인 배포 자동화가 Docker 대비 복잡 → systemd 서비스 등록으로 대응

### ADR-008: Depth 센서 — Intel RealSense D435i

- **결정**: Intel RealSense D435i (스테레오 비전 + IMU)
- **근거**: SDK 성숙도 최고 (librealsense, Python 바인딩 완비), OpenCV 통합 검증, 실내 환경 최적화, 가격 대비 성능. Azure Kinect DK는 단종 위험, Orbbec은 SDK 안정성 미검증
- **리스크**: 낮음. 실내 조명 통제 환경에서 Depth 품질 충분

### ADR-009: 의류 3D 에셋 — GarmentCodeData + CLO3D

- **결정**: MVP 3벌은 GarmentCodeData 오픈소스 메쉬 활용 + CLO3D로 보완. 재질 파라미터는 문헌 값 기반 대표 3셋(knit/cotton_woven/stretch_blend)
- **근거**: 타당성 리뷰가 지적한 "의류 디지털 트윈 데이터 부재"의 즉시 해결. 실제 브랜드 의류 온보딩은 Pilot Phase부터
- **리스크**: MVP 데모에서 의류 다양성 제한(3-5벌). 파일럿 확장 전 온보딩 파이프라인 구축 필요

### ADR-010: 신체 측정 — 고정 설치 캘리브레이션 + Depth 역투영 + 완전 자동 측정

- **결정**: 매장 고정 설치 전제 → 설치 시 1회 바닥면 캘리브레이션(SVD) + RTMPose 2D 키포인트 + RealSense Depth 역투영(`rs2_deproject_pixel_to_point`) → Depth 실루엣 최상단→바닥면 수직 거리로 키 추정 + EMA 안정화 → 3D 관절 거리로 선형 치수 → SMPL-Anthropometry 둘레 추출. 사용자 입력 제로.
- **근거**:
  - 기존 설계에서 `BodyState.measurements`의 cm 값 도출 알고리즘이 부재했음
  - Fit Engine의 `ease_r = garment_measure_r - body_measure_r` 공식이 절대 스케일(cm)을 요구
  - 매장 고정 설치 환경에서 바닥면은 static → 런타임 RANSAC 불필요, SVD 1회 피팅으로 충분
  - D435i 실측 데이터: 1.15m에서 깊이 오차 ~12mm. 2m에서는 공식상 ~20-30mm이나 **실측 미보유 → W2 PoC 필수**
  - Depth 실루엣 최상단(머리 꼭대기)으로 정수리 추정 → 고정 오프셋(12cm) 대비 systematic error 제거
  - SMPL-Anthropometry(GitHub 275★)로 둘레 치수 기하학적 추출, √scale 비례 보정
  - "피팅룸에 들어가기 귀찮은 사용자"에게 키 입력 요청은 제품 가치 훼손 → 완전 자동 필수
- **트레이드오프**: 설치 시 `make calibrate` 필요. 2m 거리 깊이 정확도 미실측 → W2에 직접 측정 후 Go/No-Go
- **리스크**: 등급 B. 키 ±2-3cm(보수적), 둘레 MAE ±3-5cm, 가중 평균 사이즈 분류 ~75-80%. KPI 85% 미달 시 SHAPY 대안 또는 매장 직원 보정 옵션
- **상세**: `docs/BODY_MEASUREMENT_PIPELINE.md` v2.0 참조

---

## 3. 마일스톤 및 Go/No-Go 게이트

### 3.1 전체 타임라인

```
W1 (Feb 19-23)  ██████████ 기획/설계 완료 ← 현재 위치
W2 (Feb 24-28)  ░░░░░░░░░░ 환경 구축 + 프로토타이핑
W3 (Mar  3- 7)  ░░░░░░░░░░ 핵심 모듈 구현
W4 (Mar 10-14)  ░░░░░░░░░░ 통합 시작
W5 (Mar 17-21)  ░░░░░░░░░░ 파이프라인 통합
W6 (Mar 24-28)  ░░░░░░░░░░ 최적화 + 안정화
W7 (Mar 31-Apr3)░░░░░░░░░░ 마감 + 데모
```

### 3.2 마일스톤

| ID | 마일스톤 | 완료 기준 | 주차 |
|----|---------|----------|:----:|
| **M1** | 환경 구축 완료 | Git 초기화, Docker Compose 기동, DB 마이그레이션 성공, 프로젝트 스캐폴딩 완료 | W2 |
| **M2** | 핵심 모듈 독립 동작 | RTMPose 30fps+ 추론, Warp 단일 메쉬 변형, 의류 CRUD API, PySide6 카메라 표시 | W3 |
| **M3** | 통합 파이프라인 15fps | 캡처→비전→물리→렌더 end-to-end 연결, Redis 이벤트 전달 | W4 |
| **M4** | 목표 성능 달성 | 평균 20fps+, p95 180ms 이하, 사이즈 전환 시각화 동작 | W5 |
| **M5** | 제품 완성 | 대시보드 연동, QoS 강등, 셀프테스트, 데모 데이터, BDD 전수 통과 | W6-W7 |

### 3.3 Go/No-Go 게이트

| 시점 | 검증 항목 | Go 기준 | No-Go 시 컨틴전시 |
|------|----------|---------|------------------|
| **W2 금** | RTMPose + 카메라 통합 | 30fps 이상 포즈 추정 | rtmlib 대신 ONNX Runtime 직접 사용 |
| **W2 금** | D435i 2m 거리 Depth 정확도 | 깊이 오차 ≤30mm, 키 추정 ±3cm 이내 | 카메라 거리 1.5m로 축소 (깊이 오차 ↓, FOV ↓) |
| **W3 금** | Warp 기본 cloth sim | 단일 메쉬 GPU 실시간 변형 확인 | Vertex displacement fallback (정적 변형) |
| **W4 금** | 전체 파이프라인 연결 | 15fps 이상 end-to-end | 물리 엔진 해상도 강등 / 물리 비활성화 모드 |
| **W5 금** | 최적화 후 | 20fps+, p95 180ms 이하 | QoS L2-L3 강등 정책으로 커버 |

---

## 4. 모듈 의존성 구조

### 4.1 의존성 그래프

```
                    ┌─────────────┐
                    │  M1: 환경구축  │
                    └──────┬──────┘
           ┌───────────────┼───────────────┐
           ▼               ▼               ▼
    ┌──────────┐   ┌──────────┐   ┌──────────────┐
    │ DB Schema │   │ Docker   │   │ Git/CI 초기화  │
    │ + Migration│   │ Compose  │   │               │
    └─────┬────┘   └────┬─────┘   └───────────────┘
          │              │
          ▼              ▼
    ┌──────────┐   ┌──────────┐
    │ Backend  │   │ Pipeline │
    │ API      │   │ Scaffold │
    └─────┬────┘   └────┬─────┘
          │              │
          │    ┌─────────┼──────────────┐
          │    ▼         ▼              ▼
          │  ┌────────┐ ┌──────────┐ ┌──────────┐
          │  │RTMPose │ │Warp XPBD │ │PySide6   │
          │  │Vision  │ │Physics   │ │Display   │
          │  └───┬────┘ └────┬─────┘ └────┬─────┘
          │      │           │             │
          │      ▼           ▼             ▼
          │  ┌─────────────────────────────────┐
          │  │    M3: 파이프라인 통합 (E2E)       │
          │  └───────────────┬─────────────────┘
          │                  │
          ▼                  ▼
    ┌──────────┐   ┌──────────────┐
    │ React    │   │ Redis 이벤트  │
    │Dashboard │   │ 연동          │
    └─────┬────┘   └──────┬───────┘
          │               │
          ▼               ▼
    ┌─────────────────────────────────┐
    │    M5: 제품 완성 (Demo Ready)     │
    └─────────────────────────────────┘
```

### 4.2 크리티컬 패스

```
DB Schema → Backend API → Redis Event Consumer → Pipeline-API 연동 → 대시보드 통합
                                    ↑
RTMPose → Body State → Physics → Renderer → PySide6 Display
```

**병목 예상 지점**: 물리 시뮬레이션(Warp XPBD) 튜닝과 CUDA-GL interop 구현이 크리티컬 패스 상에서 가장 불확실한 구간이다.

---

## 5. 기술 표준

### 5.1 프로젝트 디렉토리 구조 (확정)

```
auto_fit/
├── backend/                    # FastAPI 백엔드
│   ├── pyproject.toml          # uv 패키지 관리
│   ├── alembic.ini
│   ├── alembic/                # DB 마이그레이션
│   │   ├── env.py
│   │   └── versions/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py             # FastAPI 앱 팩토리
│   │   ├── config.py           # pydantic-settings
│   │   ├── database.py         # SQLAlchemy 엔진/세션
│   │   ├── models/             # ORM 모델
│   │   ├── schemas/            # Pydantic 요청/응답
│   │   ├── api/v1/             # REST 라우터
│   │   ├── services/           # 비즈니스 로직
│   │   ├── core/               # 보안, DI, 예외, 로깅
│   │   └── workers/            # Redis 이벤트 소비자
│   └── tests/
│       ├── features/           # BDD .feature 파일
│       ├── unit/
│       └── integration/
│
├── pipeline/                   # 실시간 파이프라인 + 미러 UI
│   ├── pyproject.toml          # uv 패키지 관리
│   ├── app.py                  # PySide6 진입점
│   ├── core/
│   │   ├── pipeline.py         # 메인 프레임 루프
│   │   ├── cuda_stream.py      # CUDA 스트림 관리
│   │   └── qos_controller.py   # QoS 강등 정책
│   ├── vision/
│   │   ├── camera.py           # RGB + Depth 캡처
│   │   ├── tracker.py          # RTMPose + RTMDet
│   │   └── body_estimator.py   # Body State Estimator
│   ├── physics/
│   │   ├── warp_engine.py      # Warp XPBD solver
│   │   ├── collision.py        # SDF 충돌 처리
│   │   └── fit_engine.py       # 핏 계산
│   ├── rendering/
│   │   ├── gl_renderer.py      # OpenGL 렌더러
│   │   ├── compositor.py       # 카메라+의류 합성
│   │   └── cuda_gl_interop.py  # CUDA-GL 연동
│   ├── display/
│   │   ├── gl_widget.py        # QOpenGLWidget
│   │   ├── frame_provider.py   # 프레임 전달
│   │   └── overlay_bridge.py   # Python-QML 바인딩
│   ├── ui/
│   │   ├── main.qml
│   │   ├── components/
│   │   └── themes/
│   └── tests/
│
├── admin-dashboard/            # React 관리 대시보드
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── tailwind.config.js
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── routes/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── stores/
│   │   ├── api/
│   │   └── lib/
│   └── tests/
│
├── infra/                      # 인프라 설정
│   ├── docker-compose.yml
│   ├── docker-compose.dev.yml
│   ├── nginx/
│   │   └── nginx.conf
│   ├── prometheus/
│   │   └── prometheus.yml
│   └── scripts/
│       ├── setup-dev.sh        # 개발 환경 초기화
│       └── self-test.sh        # 개점 전 셀프테스트
│
├── docs/                       # 문서
│   ├── TECH_STACK_AND_ARCHITECTURE.md
│   ├── FEASIBILITY_REVIEW.md
│   ├── VTON_Research_Report.md
│   ├── 기획서_실시간_가상피팅_서비스.md
│   ├── CODE_CONVENTION.md
│   ├── GIT_CONVENTION.md
│   └── API.md
│
├── data/                       # 데이터/에셋
│   ├── garment_meshes/         # 의류 3D 메쉬
│   ├── textures/               # 텍스처 이미지
│   ├── material_presets/       # 재질 파라미터 프리셋
│   └── seed/                   # 시드 데이터
│
├── CLAUDE.md
├── AGENTS.md
├── plan.md
├── TASKS.md
├── .gitignore
├── .env.example
└── Makefile                    # 공통 명령어
```

### 5.2 개발 도구 표준

| 도구 | 버전/설정 | 용도 |
|------|----------|------|
| **Python** | 3.11+ | 백엔드 + 파이프라인 |
| **Node.js** | 20+ | 대시보드 |
| **uv** | latest | Python 패키지 관리 |
| **pnpm** | latest | Node.js 패키지 관리 |
| **Ruff** | latest | Python 린터 + 포맷터 (Black 호환 + isort) |
| **ESLint + Prettier** | latest | TypeScript 린터 + 포맷터 |
| **pre-commit** | latest | Git 훅 (린팅, 포맷팅, 타입 체크) |
| **pytest** | 8.0+ | Python 테스트 |
| **pytest-bdd** | 7.0+ | BDD 시나리오 |
| **Vitest** | 1.2+ | React 테스트 |
| **Playwright** | 1.41+ | E2E 테스트 |

### 5.3 린팅/포맷팅 규칙

**Python (Ruff):**
```toml
[tool.ruff]
line-length = 100
target-version = "py311"

[tool.ruff.lint]
select = ["E", "F", "I", "N", "W", "UP", "B", "SIM", "C4"]

[tool.ruff.format]
quote-style = "double"
```

**TypeScript (ESLint + Prettier):**
- strict mode 활성화
- `any` 타입 금지 → `unknown` 사용
- 미사용 변수/import 금지
- 세미콜론 없음, 작은따옴표, trailing comma

---

## 6. 리스크 관리 매트릭스

### 6.1 기술 리스크

| ID | 리스크 | 확률 | 영향 | 완화 전략 | 컨틴전시 플랜 | 모니터링 시점 |
|----|--------|:----:|:----:|----------|-------------|:----------:|
| **R1** | Warp XPBD 시각적 품질 부족 | 높음 | 높음 | W2에 기초 실험, 메쉬 500-1000 vertex로 제한, 재질 3그룹 극단적 차이에 집중 | Vertex displacement fallback (정적 변형 맵) | W3 Go/No-Go |
| **R2** | CUDA-GL interop + PySide6 통합 실패 | 중간 | 높음 | NVIDIA 공식 샘플 기반 구현, W2에 PoC | CPU 경유 프레임 복사 (+5-10ms), SharedMemory 대안 | W2 PoC |
| **R3** | 30fps 미달 | 높음 | 높음 | CUDA 스트림 오버래핑, TensorRT 최적화 | QoS 강등 정책으로 최소 20fps 보장 | W4 벤치마크 |
| **R4** | HMR 2.0 매핑 MLP 정확도 | 중간 | 중간 | 캘리브레이션 빈도 조정(5-10초마다) | 캘리브레이션 전용 키포인트만 사용, 사이즈 범주 분류에 집중 | W3 검증 |
| **R5** | Docker 내 PySide6 + OpenGL | 중간 | 중간 | 하이브리드 배포(ADR-007) 채택으로 회피 | — | 회피 완료 |
| **R6** | QML 학습 곡선 | 중간 | 낮음 | 키오스크 수준 UI, Qt 공식 예제 참조 | 최소 UI(버튼 3-4개 + 텍스트)로 제한 | W3 |
| **R7** | 의류 3D 에셋 확보 | 높음 | 높음 | GarmentCodeData + CLO3D, 문헌 값 재질 | 기본 도형(원통/사각) 메쉬로 사이즈 차이만 시연 | W2 확보 |
| **R8** | 신체 측정 정확도 (키/둘레) | 중간 | 높음 | W2 PoC에서 2m 거리 D435i 깊이 실측, Depth 실루엣 키 추정 검증 | 사이즈 분류 75-80% 수용 또는 SHAPY 대안 / 매장 직원 보정 옵션 | W2 PoC |

### 6.2 일정 리스크

| ID | 리스크 | 완화 전략 |
|----|--------|----------|
| **S1** | W2 환경 구축 지연 | Docker Compose, DB 마이그레이션, 프로젝트 스캐폴딩을 병렬 진행. 인프라 담당이 W1 금요일부터 사전 착수 |
| **S2** | 물리 엔진 튜닝 장기화 | W5까지 Level 2(사이즈 차이 시각화) 미달 시 정적 변형으로 전환. 재질 차이(Level 3)는 Phase B로 연기 |
| **S3** | 통합 과정 인터페이스 충돌 | 모듈 간 타입 계약(dataclass)을 W2에 확정. Mock 기반 독립 개발 후 W4에 통합 |
| **S4** | 대시보드 개발 지연 | 대시보드는 크리티컬 패스가 아님. W5까지 최소 기능(의류 CRUD + 세션 목록)만 구현 |

### 6.3 기술 부채 방지 정책

- **W2-W3**: 각 모듈의 인터페이스(dataclass 타입 계약)를 먼저 확정하고, 구현은 인터페이스를 만족하는 방향으로 진행
- **W4 통합 전**: 모듈 간 통합 테스트 시나리오를 BDD로 사전 작성
- **매주 금요일**: 기술 부채 식별 → 다음 주 월요일 오전에 리팩토링 시간 배정
- **PR 규칙**: 린팅 통과 + 테스트 통과 + 최소 1인 리뷰 없이 머지 금지

---

## 7. 팀 역할별 주차 할당

| 주차 | CV/ML | 물리/그래픽스 | 백엔드 | 미러 UI | 인프라/대시보드 | PM/QA |
|:----:|-------|------------|--------|---------|-------------|-------|
| **W2** | RTMPose TensorRT 변환 + 카메라 통합 + 설치 캘리브레이션 스크립트 + D435i 2m Depth PoC | Warp cloth sim 기초 실험 | DB 스키마 + 마이그레이션 + API 스캐폴딩 | PySide6 + QOpenGLWidget 기본 윈도우 | Git 초기화 + Docker Compose + CI | BDD 시나리오 작성 + Fit Engine 스펙 |
| **W3** | Depth Deprojection + 키 추정(EMA) + 선형 치수 | XPBD solver + 충돌 처리 | 의류 CRUD API + JWT 인증 | 카메라 프레임 → OpenGL 표시 | React 대시보드 스캐폴딩 | Fit Engine 구현 + 단위 테스트 |
| **W4** | Body State Estimator + T-pose 캘리브레이션 + SMPL-Anthropometry 둘레 | 재질 파라미터 반영 + 렌더러 연결 | 피팅 세션/이벤트 API + Redis 이벤트 | QML 오버레이 (핏 정보, 사이즈 선택) | 파이프라인 systemd + GPU 설정 | 통합 테스트 시나리오 실행 |
| **W5** | CUDA 스트림 파이프라이닝 (물리 공동) | CUDA-GL interop (미러 UI 공동) | API 통합 테스트 + 에러 핸들링 | 미러 UI 상태 전환 + 터치 | 모니터링 Prometheus + Grafana | QoS Controller + 성능 프로파일링 |
| **W6** | TensorRT 최적화 + 병목 해결 | 물리 엔진 안정화 + 성능 튜닝 | Redis 배치 처리 최적화 | 터치 반응성 + 최종 UI | 관리 대시보드 완성 | BDD 전수 검증 + 사용자 테스트 |
| **W7** | 버그 수정 | 버그 수정 | 데모 데이터 시드 | 버그 수정 | 셀프테스트 스크립트 | 최종 성능 측정 + 발표 자료 |

---

## 8. 통합 검증 전략

### 8.1 인터페이스 검증 포인트

| 인터페이스 | 검증 시점 | 검증 방법 |
|-----------|:--------:|----------|
| Camera → VisionTracker | W2 | RTMPose가 카메라 프레임에서 키포인트 추출 성공 |
| VisionTracker → BodyEstimator | W3 | SMPL 파라미터 출력 + 관절 위치 시각화 |
| BodyEstimator → PhysicsEngine | W4 | 바디 SDF와 의류 메쉬 충돌 처리 동작 |
| PhysicsEngine → Renderer | W4 | 변형된 메쉬가 OpenGL에서 정상 렌더링 |
| Renderer → PySide6 Display | W5 | CUDA-GL interop으로 QOpenGLWidget에 표시 |
| Pipeline → Redis → API | W4 | 피팅 이벤트 Redis Pub/Sub → PostgreSQL 저장 |
| API → Dashboard | W5 | REST API로 대시보드 데이터 정상 표시 |

### 8.2 데이터 무결성 검증

- **DB 레벨**: CHECK, FK, UNIQUE 제약조건으로 1차 방어
- **API 레벨**: Pydantic 스키마 검증으로 2차 방어
- **통합 테스트**: factory-boy로 테스트 데이터 생성, 트랜잭션 격리로 테스트 간 오염 방지
- **Redis 이벤트**: 이벤트 스키마 검증 + 배치 저장 시 실패 이벤트 Dead Letter Queue 처리

---

## 9. 성능 목표 요약

### Phase A 목표 (이 프로젝트 범위)

| KPI | 목표 | 최소 수용 |
|-----|------|----------|
| 평균 FPS | 24fps | 20fps |
| p95 지연 | ≤120ms | ≤180ms |
| 다운타임 | ≤1% | ≤3% |
| 사이즈 클래스 정확도 | ≥80% | ≥75% |
| 관통 비율 | ≤1.5% | ≤3% |
| 지원 의류 | 상반신 3종 | 상반신 1종(티셔츠) |
| 지원 사이즈 | S/M/L/XL | S/M/L |

---

## 부록 A: 주요 라이브러리 버전 (확정)

TECH_STACK_AND_ARCHITECTURE.md 부록 참조. 본 plan의 ADR에 따른 추가 확정:

| 라이브러리 | 용도 | 비고 |
|-----------|------|------|
| pyrealsense2 >= 2.55 | RealSense D435i SDK | ADR-008 |
| ruff >= 0.2 | Python 린터/포맷터 | ADR 추가 |
| pre-commit >= 3.6 | Git 훅 | ADR 추가 |
| factory-boy >= 3.3 | 테스트 데이터 | CLAUDE.md |
