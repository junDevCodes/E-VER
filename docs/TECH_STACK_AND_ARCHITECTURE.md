# 기술 스택 및 아키텍처 결정 근거 문서 (v2.2 — WebAR)

> **문서 버전**: 2.3
> **최종 갱신**: 2026-03-17
> **작성 기준**: 순수 엔지니어링 관점 — 라이선스, 성능, 생태계, 팀 역량
> **문서 역할**: 구현 근거 문서. Launch 범위/계약 판단은 `FINAL_PLANNING_DOCUMENT.md`, `REQUIREMENTS_SPECIFICATION.md`, `API_SPECIFICATION.md`, `ERD.md`를 우선한다.

---

## 1. 개요

### 1.1 v1 → v2 전환 배경

v1(매장 미러)은 NVIDIA GPU가 장착된 전용 디바이스를 전제로 설계되었다.
TensorRT, CUDA-GL interop, Warp XPBD 등 네이티브 GPU 스택에 의존하여
고성능을 달성했으나, 다음 한계가 명확했다.

| 항목 | v1 매장 미러 | v2 WebAR |
|------|-------------|----------|
| 배포 단위 | 매장별 전용 디바이스 | 브라우저 URL 접속 |
| 하드웨어 의존 | NVIDIA GPU 필수 | GPU 없어도 동작 |
| 사용자 접근성 | 매장 방문 필수 | 온라인 어디서나 |
| 유지보수 | 매장별 원격 관리 | 서버 배포 1회 |
| 확장성 | 디바이스 수 = 매장 수 | 동시 접속 100명+ (목표, 수평 확장 전제) |

**결론**: 온라인 의류 쇼핑몰 연동을 목표로, 브라우저 기반 WebAR로 전환한다.

### 1.2 기술 선정 기준

1. **라이선스**: MIT/Apache 2.0 우선, AGPL/상업용 라이선스 제외
2. **성능**: 모바일 30fps 이상 렌더링 + 트래킹 동시 달성
3. **생태계**: npm 주간 다운로드 수, GitHub 스타, 문서 품질, 커뮤니티 활성도
4. **팀 역량**: React/TypeScript + Next.js 경험 활용 극대화

---

## 2. 기술 스택 상세

### 2.1 3D 렌더링: Three.js + react-three-fiber (R3F)

**선정 근거**:
- WebGL 2.0 기본 지원 + WebGPU renderer 공식 개발 중
- React 컴포넌트 모델과 완벽 통합 (선언적 씬 그래프)
- 가상 시착 오픈소스 레퍼런스 최다 (Shopify AR, Snap AR 등 참조)
- npm 주간 다운로드 200만+ (2026년 2월 기준)
- glTF/GLB 네이티브 로더, Draco/KTX2 확장 지원

**대안 비교**:

| 라이브러리 | 장점 | 탈락 사유 |
|-----------|------|----------|
| Babylon.js | PBR 품질 우수, WebGPU 지원 | 번들 크기 1.5MB+(gzip), React 통합 비공식 |
| PlayCanvas | 에디터 내장, 모바일 최적화 | SaaS 종속(에디터), 자체 호스팅 제한 |
| A-Frame | 선언적 HTML 태그 | 대규모 씬 성능 제한, 커스텀 셰이더 어려움 |

**라이선스**: MIT

#### WebGPU 전환 로드맵

| 항목 | 현재 | 전환 조건 | 전환 시기 |
|------|------|----------|----------|
| Three.js 렌더러 | WebGLRenderer | WebGPURenderer가 stable + Safari 지원 시 | P3 이후 |
| ONNX Runtime | WebGL ep (P2 미설치) | WebGPU ep 성능이 WebGL 대비 2x+ | P2 depth 통합 시 WebGPU 우선 시도 |
| MediaPipe | WebGL delegate | Google 공식 WebGPU 지원 발표 시 | 미정 |

> Three.js r168부터 WebGPURenderer 실험적 지원. MVP에서는 WebGLRenderer 단독 사용하며, WebGPU는 P2 ONNX Runtime 통합 시 ep 수준에서 먼저 도입 검토.

---

### 2.2 Body Tracking: MediaPipe Pose Landmarker (MVP: Lite, P1: Lite+Heavy 캡처 전환)

**선정 근거**:
- 33개 키포인트 + 3D 좌표(x, y, z) + 월드 좌표(미터 단위) + 세그멘테이션 마스크(인물 실루엣, 체표면 너비 측정에 활용)
- 모델 등급별 FPS:

| 모델 | 모바일 FPS | 데스크톱 FPS | 비고 |
|------|-----------|------------|------|
| **Lite (MVP 채택)** | 30-60fps | 60fps+ | 현재 BodyTracker.ts 하드코딩 |
| Full | 30-45fps | 45-60fps | 중간 정밀도, 벤치마크/대체 후보 |
| Heavy | 25-30fps | 30-45fps | 최고 정밀도 ~15% 향상, 측정 캡처 시 전환 |

- 브라우저 네이티브 실행 (WASM + WebGL delegate)
- Google 공식 지원, 장기 유지보수 보장
- **현 구현 상태**: Lite 모델 단일 사용 (`pose_landmarker_lite.task` 하드코딩). Heavy/Full 런타임 전환은 미구현. **운영 전략**은 MVP에서 Lite 단일, P1에서 측정 캡처 시점에만 Heavy 전환(별도 PoseLandmarker 인스턴스 프리로드 후 교체)이다. Full은 운영 기본 경로가 아니라 벤치마크/대체 후보로 유지한다.

**대안 비교**:

| 라이브러리 | 키포인트 | 3D 지원 | FPS(모바일) | 라이선스 | 탈락 사유 |
|-----------|---------|---------|------------|---------|----------|
| MediaPipe Lite/Heavy | 33 | O (월드 좌표) | 30-60 | Apache 2.0 | **채택** (MVP: Lite, P1: Heavy 캡처 전환) |
| TF.js MoveNet | 17 | X (2D만) | 30-50 | Apache 2.0 | 3D 미지원, 키포인트 부족 |
| OpenPose | 25 | O | N/A(웹 미지원) | AGPL | 라이선스 불가, 웹 미지원 |
| BodyPix | 17 | X | 15-25 | Apache 2.0 | 성능 부족, 공식 지원 종료됨 (deprecated) |

**라이선스**: Apache 2.0

#### Person Continuity (다중 인원 대응)

기본 numPoses=1로 운영하여 추론 비용을 최소화한다. 다중 인원 대응은 IoU 기반 소프트 처리로 구현하며, numPoses>1은 추론 비용이 선형 증가하므로 필요 시에만 활성화한다. IoU 기반 Person Lock으로 기준 사용자를 프레임 간 연속 추적한다. YOLO는 운영 detector로 전환하지 않으며, 기존 자산은 IoU 후보 선택 로직 재활용 범위로 한정한다.

> **MediaPipe Pose Landmarker 한계**:
> - 다중 인원 감지 시 개인별 안정적 라벨링(ID 부여) 미지원 → Person Lock으로 보완
> - 랜드마크 33개 고정 — 손가락 말단·발가락 등 세밀 관절 미포함 → 손 추적 필요 시 Hand Landmarker 별도 파이프라인 검토(P2 이후)
> - numPoses>1 시 추론 비용 선형 증가 → 기본 numPoses=1, 다중 인원은 IoU 기반 소프트 처리

| Stage | 기능 | 우선순위 | 현 구현 상태 |
|-------|------|---------|------------|
| Stage 1 | Primary Person Lock (IoU 기반) | P0 (필수) | **미구현** — IoU Lock 로직 미포팅 |
| Stage 2 | Multi-Person Awareness (numPoses=3) | P0 (필수) | **미구현** — numPoses=1 고정 |
| Stage 3 | Re-Identification (체형 + 의류 색상 히스토그램) | P1 (시간 여건 상 미달성 시 P2 하향) | 미구현 |

- 구현 파일: `src/ar/PersonTracker.ts` — **현재: 실루엣 너비 추출 + 팔 클리핑 전용**. IoU Lock은 별도 `PersonLock.ts` 분리 또는 PersonTracker 내 통합 필요
- 재활용: webcam-baseline `selectLockedRoiCandidate` IoU 로직 → **미포팅**, 구현 시 포팅 예정 (YOLO detector 자체는 미채택)
- 성능: PersonTracker(실루엣 추출) < 0.5ms/프레임. IoU Lock + Multi-Person 추가 시 비용 증가 예상

---

### 2.2b Depth Sensing: Depth Anything V2 Metric Depth

> **스코프 조정**: Depth Anything V2 통합은 MVP에서 P2로 하향하며, 신체 측정은
> `silhouette_bmi`, `keypoint`, `user_input` 경로로 폴백한다.
> **현황 업데이트 (2026-03)**: Python baseline(`webcam-baseline`)에서 Depth Anything V2 Small ONNX 통합이
> 완료되었으며(WASM ~8.9초 초기화, 추론 ~15-50ms, 비동기 비차단), 4경로 측정(`silhouette_depth`/`silhouette_bmi`/`keypoint`/`user_input`)
> 및 BMI 연속 보간 캘리브레이션이 검증되었다. 웹 포팅(TypeScript) 시 기술 불확실성은 해소된 상태이며,
> P2 분류는 일정 우선순위 기준으로 유지한다.

**선정 근거**:
- 단안 카메라 영상으로부터 depth map을 추정 (Metric Depth는 절대 스케일을 목표로 하나 보정/품질 게이트가 필요할 수 있음)
- ONNX Runtime Web으로 브라우저 네이티브 실행 (WebGL/WebGPU backend)
- MediaPipe 키포인트와 결합하여 신체 치수(cm) 추정 품질을 개선

**운영 정책 (필수)**:
- Depth는 **기본 비활성화 또는 저주기(예: 1~5Hz)** 로만 실행한다 (Pose 30Hz/Render 60Hz와 분리)
- ONNX 초기화 실패/메모리 압박/저사양/열화(thermal throttling) 감지 시 자동 비활성화하고 폴백(`silhouette_bmi`/`keypoint`/`user_input`)을 사용한다
- Depth 출력은 환경에 따라 오차가 커질 수 있으므로, UI에는 "정확도" 대신 **신뢰도(표시용) + 품질 상태(좋음/보통/나쁨)** 를 함께 노출한다

**최적화 방향**:
- 추론은 Web Worker(non-blocking)로 분리하여 메인 스레드 렌더링 영향 제거
- WebGPU EP 우선 시도 → 미지원 시 WebGL EP → WASM EP 순서로 자동 폴백
- 입력 해상도 다운스케일링(518→256) 옵션으로 모바일 추론 시간 40%+ 절감 검토
- 추론 결과 temporal smoothing(EMA)으로 프레임 간 depth 노이즈 억제
- 모델 양자화(INT8/FP16) 적용 가능성 검토 — 정확도 trade-off 평가 필요

**모델 스펙**:

| 항목 | 값 |
|------|-----|
| 모델 | Depth Anything V2 Metric Depth (Small) |
| 입력 해상도 | 384×384 (FP16, SRS 기준) / 518×518 (설정 전환 옵션) |
| 출력 | 단안 depth map (float32, 절대 스케일을 목표로 함) |
| 모델 크기 (ONNX, FP16) | ~25MB |
| 추론 시간 (데스크톱) | WebGPU < 40ms / WebGL < 100ms *(SRS NFR-001-13 기준, 384×384 FP16)* |
| 추론 시간 (모바일) | WebGL < 200ms *(SRS NFR-001-14 기준, 384×384 FP16)* |
| 초기화 시간 | Cold < 8초, Warm(IndexedDB 캐시) < 3초 *(Python baseline 실측: ~8.9초)* |
| 런타임 | ONNX Runtime Web (WebGL/WebGPU backend) |

> **성능 수치 기준**: 위 수치는 SRS NFR-001-13/14의 보수적 상한값이다. 이전 문서의 낙관적 수치(WebGPU ~15ms 등)는 최신 GPU + 최적 드라이버 환경에서의 이상적 수치이므로, 실측 벤치마크 수행 전까지 SRS 상한을 기준으로 한다.

**대안 비교**:

| 모델 | 절대 스케일 목표 | 웹 호환 | 모델 크기 | 탈락 사유 |
|------|----------|---------|----------|----------|
| **Depth Anything V2 Metric** | O (미터) | O (ONNX) | ~25MB (FP16 Small) | **채택(단, 보정/폴백 전제)** |
| MiDaS v3.1 | X (상대) | O (ONNX) | ~100MB | 절대 스케일 미지원 |
| ZoeDepth | O (미터) | △ (PyTorch) | ~350MB | 웹 실행 어려움, 무거움 |
| DepthPro (Apple) | O (미터) | X | ~500MB | 웹 미지원, 라이선스 제한 |

**라이선스**: Apache 2.0 (코드 기준). 모델 가중치/재배포 조건은 별도 확인이 필요하다.

#### Depth 운영 Tier화

디바이스 성능에 따라 Depth 추론 주기를 자동 선택한다.

| Tier | 주기 | 조건 | 설명 | 단계 | 현 구현 |
|------|------|------|------|------|--------|
| Tier 0 | 비활성 | 저사양/ONNX 실패/메모리 부족 | Depth 완전 비활성, `silhouette_bmi`/`keypoint`/`user_input` 폴백 | **MVP** (현재 기본 상태) | **현재 상태** |
| Tier 1 | 1-2Hz | 모바일 중사양 | 최소 주기, 거리 추정 + 측정 보조 | **MVP 스코프** (DepthSensor 구현 시) | **미구현** — DepthSensor.ts 미존재 |
| Tier 2 | 5Hz | 데스크톱/모바일 고사양 | 표준 주기, 측정 갱신 → premium grade 도달 | **P2** — WebGPU 성숙 후 | 미구현 |
| Tier 3 | 5Hz + 캘리브레이션 | 데스크톱 고사양 + 사용자 키 입력 보정 | 최고 정밀도 | **P2** — Tier 2 안정화 후 | 미구현 |

자동 선택 기준: GPU tier + ONNX Runtime 지원 여부 + 열화(thermal throttling) 감지

> **MVP 스코프 명시**: Tier 0(비활성, 현재 기본)과 Tier 1(1-2Hz, DepthSensor 구현 시)만 MVP 범위. Tier 2-3은 WebGPU EP 성숙 + 모바일 GPU 성능 향상 후 P2에서 구현한다. premium grade는 Depth Anything V2 통합(P2) 후 활성화되며, **MVP에서는 standard/estimate만 도달 가능**하다.

---

### 2.3 포즈→본 매핑: PoseMapper (Kalidokit 대체)

**선정 근거**:
- MediaPipe Pose Landmarker v2 (`@mediapipe/tasks-vision`) 33 키포인트 → VRM 본 회전값(쿼터니언) 직접 변환
- MVP 13본 VRM Humanoid 매핑: Hips, Spine, Chest, **Neck**, Head, UpperArm L/R, LowerArm L/R, UpperLeg L/R, LowerLeg L/R — PoseMapper.ts BONE_MAP 및 kalidokit PoseSolveResult와 일치
- P1 확장 3본: UpperChest(shoulder twist 활용), Hand L/R — 총 16본
- P2 확장 2본: Foot L/R — 총 18본
- 본별 1-Euro 필터 적용으로 시각적 지터 최소화
- 의존성 제로, 자체 구현으로 v2 API와 완전 호환

> **PoC 결과 (Kalidokit 평가)**:
> Kalidokit은 구버전 `@mediapipe/pose` (v1 API) 기준으로 설계되어
> `@mediapipe/tasks-vision` (v2 API)와 랜드마크 포맷이 비호환이었다.
> - Tier A (어댑터 레이어): v1↔v2 포맷 변환 오버헤드 + 유지보수 부담
> - **Tier B (직접 쿼터니언 솔버): 채택** — v2 landmarks에서 직접 본 회전 계산, 1-Euro 필터 내장
> - Tier C (전면 재작성): 불필요 — Tier B로 충분
>
> 구현 파일: `src/ar/PoseMapper.ts`, `src/lib/kalidokit/index.ts` (Tier B 솔버)

**라이선스**: MIT (자체 구현)

#### Light Estimation (조명 추정)

카메라 피드에서 조명 방향과 역광을 실시간 추정하여 3D 렌더링 조명을 환경에 매칭한다.

| Tier | 기능 | 비용 | 갱신 주기 | 현 구현 |
|------|------|------|----------|--------|
| Tier 0 | 고정 조명 (P0) | 0ms | — | **미구현** (SRS FR-002-11 P0: AmbientLight 0.6 + DirectionalLight 0.4 고정값 → 우선 구현 대상) |
| Tier 1 | 역광 감지 (약한/강한 2단계) | < 0.3ms | 1Hz | **미구현**, MVP(P0) |
| Tier 2 | 방향 추정 + SH L1 환경 조명 | < 0.5ms | 0.5Hz | **미구현**, P2 |
| Tier 3 | 색온도 매칭 | < 0.1ms | 0.2Hz | **미구현**, P2 |

- 구현 파일: `src/ar/LightEstimator.ts` (현재 `throw Error` 셸 상태), `src/scene/LightingSetup.tsx`
- 재활용: webcam-baseline Luma/Blur 측정 로직 → **미포팅**
- Three.js 연동: DirectionalLight + AmbientLight + LightProbe(Tier 2)
- **현재 상태**: LightEstimator 전체 Tier가 미구현(셸). Tier 0 고정 조명과 Tier 1 역광 감지는 MVP 대상이며, 방향 추정은 P2에서 활성화한다

---

### 2.4 Cloth Simulation: 우선순위 기반 계층화

> 상세 설계는 `docs/CLOTH_SIMULATION.md` 참조

**우선순위 계층**:

| 우선순위 | 방식 | 설명 |
|---------|------|------|
| **P0 (MVP)** | SkinnedMesh 본 바인딩 | PoseMapper 본 회전으로 의류 SkinnedMesh 변형, VRM 아바타 본 구조에 의류 바인딩 |
| **P1 (MVP 필수)** | Normal Map Animation | 관절 각도 → 주름 노멀맵 블렌딩, LBS 한계(Candy-Wrapper, 주름 부재) 보완. GPU 비용 < 0.5ms |
| **P2** | VAT 프리베이크 | Blender cloth sim → glTF VAT, 물리 연산 제로 |
| **P3 (스코프 아웃)** | 런타임 물리 (WebGPU XPBD) | 6주 6명 팀에서 구현 비현실적, 도전 과제로 분류 |

**선정 근거**:
- SkinnedMesh 본 바인딩(P0)은 포즈 추종의 기반이지만, LBS(Linear Blend Skinning) 고유 한계로
  Candy-Wrapper 효과, 주름/접힘 부재, 드레이프 부재 등 시각 결함이 발생한다
- Normal Map Animation(P1)은 GPU 비용 < 0.5ms로 이러한 LBS 결함을 효과적으로 보완하므로 MVP 필수
- P0 + P1 조합으로 정면 시착 기준 충분한 시각 품질 확보 (업계 표준: EA DICE, Activision CoD GDC 2019)
- 런타임 물리는 MVP 범위 밖으로 분류하여 개발 리스크 제거

---

### 2.5 물리 엔진: Rapier.js (@react-three/rapier) — P3 후속, MVP 미포함

> **⚠️ MVP 스코프 제외**: Rapier.js는 P3(런타임 물리) 스코프 아웃이며, P0(SkinnedMesh) + P1(Normal Map)에서 물리 엔진이 불필요하다.
> `@react-three/rapier` WASM 바이너리 ~2.1MB(gzip ~800KB)가 번들에 포함되면 사용자 다운로드 증가.
> **결정**: MVP 번들에서 제거 (P3 필요 시 재설치). `package.json`에서 `@react-three/rapier` 제거 권장.

**선정 근거 (P3 진입 시)**:
- Rust WASM 네이티브 빌드로 Ammo.js 대비 2~3배 빠른 성능
- TypeScript 타입 정의 내장, R3F 공식 통합 (@react-three/rapier)
- 충돌 감지(의류-바디 관통 방지) + 강체 물리(액세서리) 용도
- Cloth sim을 SkinnedMesh+Normal Map+VAT로 대체하므로 SoftBody 불필요

**대안 비교**:

| 라이브러리 | 장점 | 단점 | 비고 |
|-----------|------|------|------|
| **Rapier.js** | Rust WASM 네이티브, 빠르고 가벼움, TS 타입 내장, R3F 공식 통합 | SoftBody 미지원 | **P3 채택 예정** |
| Ammo.js | C++ Bullet 포팅, SoftBody(btSoftBody) 지원 | 무거움(1MB+ WASM), API 혼란(C++ 직접 매핑), TS 타입 미흡 | SoftBody 불필요하므로 탈락 |
| Cannon-es | 경량, TS 지원 | 기능 부족, 유지보수 불안정 | 생태계 부족 |

**라이선스**: MIT (Apache 2.0 dual)

---

### 2.6 아바타: three-vrm + VRM

**선정 근거**:
- VRM 포맷은 일본 pixiv에서 유지보수하는 3D 아바타 표준 (glTF 확장)
- PoseMapper와 VRM Humanoid 본 구조 직접 매핑 (Kalidokit 대체 후에도 호환 유지)
- 풀바디 리깅 + 표정(BlendShape) + 시선(LookAt) 내장
- three-vrm은 Three.js 공식 생태계, R3F에서 바로 사용 가능
- VTuber 분야에서 검증된 안정성 (Wawa Sensei 튜토리얼 등 레퍼런스 다수)

**라이선스**: MIT

---

### 2.6b Fit Evaluation Engine

**개요**: 사용자의 실측 신체 치수와 의류 실측 치수를 비교하여 핏 타입(슬림핏/레귤러핏/오버핏)을 자동 분류하고, 적합도(%) 및 정확도(%)를 실시간 산출하는 엔진이다.

**핏 타입 정의**:

| 코드 | 한국어 | 기준 (의류 치수 - 신체 치수) |
|------|--------|---------------------------|
| `slim` | 슬림핏 | 여유량 < 3cm |
| `regular` | 레귤러핏(적정핏) | 여유량 3~8cm |
| `oversize` | 오버핏 | 여유량 > 8cm |

**측정 항목** (기획 11개, 실루엣/랜드마크 양 경로 공통):

| # | 항목 | 코드 필드 | 구현 상태 | 비고 |
|---|------|----------|----------|------|
| 1 | 어깨너비 | `shoulder_width_cm` | ✅ 구현 | |
| 2 | 가슴둘레 | `chest_circumference_cm` | ✅ 구현 | silhouette only |
| 3 | 허리둘레 | `waist_circumference_cm` | ✅ 구현 | |
| 4 | 힙둘레 | `hip_circumference_cm` | ✅ 구현 | silhouette only |
| 5 | 키 | `height_cm` | ✅ 구현 | |
| 6 | 팔길이(좌) | `arm_length_left_cm` | ⚠️ 좌우 평균 반환 | 좌우 분리 데이터 존재, 평균만 반환 중 |
| 7 | 팔길이(우) | `arm_length_right_cm` | ⚠️ 좌우 평균 반환 | 상동 |
| 8 | 다리 안쪽 길이(좌) | `inseam_left_cm` | ⚠️ 좌우 평균 반환 | 상동 |
| 9 | 다리 안쪽 길이(우) | `inseam_right_cm` | ⚠️ 좌우 평균 반환 | 상동 |
| 10 | 상체 길이 | `torso_length_cm` | ✅ 구현 | |
| 11 | 넥-힙 길이 | `neck_to_hip_cm` | ❌ 미구현 | shoulder_mid → hip_mid 수직 거리, torso와 유사 |
| (추가) | 다리 길이 | `leg_length_cm` | ✅ 구현 | 기획서 11개에 없으나 구현에 존재, 추가 반영 검토 |

> 실루엣 경로: 세그멘테이션 마스크 체표면 너비 기반 (옷 두께 포함 오차 존재)
> 랜드마크 경로: 키포인트 관절 중심 기반 (체표면 갭 오차 존재)
> 정확도 등급: premium(±1cm, 실루엣+depth — P2), standard(±2cm, 실루엣 또는 user_input — MVP), estimate(±5cm, 키포인트 — MVP)

**정확도 상한**: 99 (표시용 신뢰도 캡, 실제 실측 정확도를 의미하지 않음)

---

### 2.6c SDK Architecture

> **⚠️ Post-MVP 참고 설계**: SDK 모듈화(@autofit/* 패키지 분리)는 Launch MVP 구현 범위에 포함되지 않는다.
> 현재 런칭 경로는 `frontend/` 단일 Next.js 앱이며, 본 절은 후속 임베드 제품화를 위한 참고 설계다.

**개요**: AutoFit 가상 시착 기능을 외부 쇼핑몰에 통합할 수 있도록 모듈러 ES module SDK로 확장하는 경우의 설계 방향이다.

**SDK 코어 모듈 구성**:

| 모듈 | 설명 |
|------|------|
| `@autofit/core` | 초기화, 설정, 라이프사이클 관리 |
| `@autofit/body-tracker` | MediaPipe + Depth Anything V2 통합 바디 트래킹 |
| `@autofit/fit-evaluator` | 신체 측정 + 핏 평가 엔진 |
| `@autofit/renderer` | Three.js + R3F 기반 3D 렌더링 |
| `@autofit/ui` | 시착 UI 컴포넌트 (선택적) |

**오프라인 지원 방향**: Service Worker + IndexedDB로 ONNX 모델과 GLB 에셋을 로컬 캐시하는 방식을 검토하되, Launch MVP에서는 미구현으로 둔다.

---

### 2.7 프론트엔드

| 항목 | 선택 | 근거 |
|------|------|------|
| 프레임워크 | Next.js 15 (App Router) | SSR/SSG 선택적 활용, AR 페이지는 클라이언트 렌더링 |
| 언어 | TypeScript (strict) | 타입 안전성, 3D 좌표/본 타입 필수 |
| 빌드 | Next.js (Turbopack dev) | 내장 번들러, HMR 지원 |
| 상태 관리 | Zustand | 세밀한 상태 제어, 리렌더링 최적화 |
| 서버 상태 관리 | TanStack Query 5.x | API 캐싱, 자동 리페치, 옵티미스틱 업데이트 |
| 스타일 | Tailwind CSS 3 | 유틸리티 퍼스트, 반응형 |
| 3D | Three.js 0.172 + R3F 8.18 + drei | 씬 그래프 선언적 관리 |
| UI 컴포넌트 | Shadcn/ui (계획) | 커스텀 용이, Tailwind 기반 — 현재 미설치, CLI 기반 복사 방식 |

#### 번들 분할 전략 (Code Splitting)

NFR-001-10 "카탈로그 < 500KB, 피팅 추가 < 2.5MB" 요구사항 달성을 위한 라우트 기반 코드 분할:

| 라우트 | 청크 구성 | 예상 크기 (gzip) | 로딩 시점 |
|--------|----------|-----------------|----------|
| `/catalog` | Next.js + Tailwind + TanStack Query + UI | < 500KB | 즉시 |
| `/fitting` (lazy) | Three.js + R3F + three-vrm + PoseMapper | ~1.5MB | "가상 시착" 클릭 시 |
| MediaPipe (lazy) | WASM + `pose_landmarker_lite.task` | ~10MB (캐시 후 0) | AR 진입 시 (카탈로그 진입 시 백그라운드 프리페치) |
| ONNX Runtime (lazy, P2) | WASM + depth model FP16 | ~25MB (캐시 후 0) | 측정 모드 진입 시 |
| 관리자 (lazy) | 통계 차트 + 관리 UI | 별도 청크 | 관리자 라우트 접근 시 |

> **핵심 결정**: Three.js는 피팅 라우트에서만 lazy load. 카탈로그의 3D 미리보기가 필요하면 별도 경량 뷰어(model-viewer 등) 검토. MediaPipe WASM은 카탈로그 진입 시 `<link rel="preload">`로 백그라운드 프리페치.

#### 버전 호환성 매트릭스

| 의존성 | 실제 설치 | 호환 참고사항 |
|--------|----------|-------------|
| Three.js | 0.172.0 | R3F 8.18 호환 ✓ |
| @react-three/fiber | 8.18.x | Three.js 0.172 호환 ✓ |
| three-vrm | 설치 확인 필요 | Three.js 0.172 호환 여부 확인 |
| @mediapipe/tasks-vision | 설치 확인 필요 | v2 API 사용 |
| Next.js | **15.x** | App Router, Turbopack dev mode |
| Zustand | **5.x** | `create()` API 변경, persist middleware 호환 확인 |
| TanStack Query | 5.x | 안정 |

---

### 2.8 백엔드

| 항목 | 선택 | 근거 |
|------|------|------|
| 프레임워크 | FastAPI | async 네이티브, OpenAPI 자동 생성 |
| ORM | SQLAlchemy 2.0 + Alembic | async 세션, 마이그레이션 관리 |
| 인증 | JWT (PyJWT + passlib) | 무상태 인증, 프론트엔드 호환 |
| 캐시/Pub-Sub | Redis 7 | 에셋 메타 캐시, 세션 이벤트 |

> **참고**: python-jose 대신 **PyJWT 2.10+ 채택 완료** (`pyproject.toml`에 `PyJWT>=2.10.0`). python-jose는 미사용.

---

### 2.9 데이터베이스

| 항목 | 선택 | 근거 |
|------|------|------|
| RDBMS | PostgreSQL 16 | 의류 카탈로그, 피팅 세션, JSON 필드 |
| 캐시 | Redis 7 | 에셋 URL 캐시, 세션 임시 데이터 |

---

### 2.10 3D 에셋 포맷

| 항목 | 선택 | 근거 |
|------|------|------|
| 메쉬 | glTF 2.0 / GLB | 웹 3D 표준, Three.js 네이티브 지원 |
| 압축 | Draco | 메쉬 크기 80~90% 감소 |
| 텍스처 | KTX2 (Basis Universal) | GPU 직접 디코딩, 메모리 75% 절약 |
| 리깅 | glTF 스킨 + 본 | 표준 리깅, VRM Humanoid 본 구조 호환 |

#### 에셋 로딩 및 캐싱 전략

| 전략 항목 | 구현 방안 |
|----------|----------|
| 에셋 프리로드 시점 | 카탈로그 목록 진입 시 상위 3개 의류 GLB 프리로드 (백그라운드) |
| 브라우저 캐시 | `Cache-Control: public, max-age=604800, immutable` + 파일명 해시 기반 캐시 버스팅 |
| 에셋 버전 관리 | `garment_variants.model_url`에 해시 suffix (`garment_123_abc1234.glb`) |
| MediaPipe 모델 캐시 | Cache API + IndexedDB로 WASM 모델 영구 캐시 (재방문 즉시 사용) |
| ONNX 모델 캐시 (P2) | 동일 Cache API 전략, NFR-001-18 상한 < 150MB |
| CDN 무효화 | 에셋 재생성 시 새 URL(hash suffix) 발급 → CDN 자동 무효화 |

---

### 2.11 패키지 관리

| 영역 | 도구 | 근거 |
|------|------|------|
| Python (BE) | uv | pip 대비 10~100배 빠른 설치 |
| Node.js (FE) | pnpm | 디스크 효율적, 엄격한 의존성 |

---

### 2.12 테스트

| 영역 | 도구 | 근거 |
|------|------|------|
| BE 단위/BDD | pytest + pytest-bdd | Given/When/Then 시나리오 |
| FE 단위 | Vitest | Vite 네이티브, Jest 호환 |
| FE E2E | Playwright | 크로스 브라우저, WebGL 캔버스 캡처 |
| 3D 시각 회귀 | Playwright + 스크린샷 비교 | 렌더링 결과 픽셀 비교 |

---

### 2.13 인프라

| 항목 | 선택 | 근거 |
|------|------|------|
| 컨테이너 | Docker Compose | BE + DB + Redis 통합 |
| 정적 서빙 | Nginx | FE 빌드 결과물 + 리버스 프록시 |
| 모니터링 | Prometheus + Grafana | API 레이턴시, 에셋 로드 시간 |
| CI/CD | Jenkins | GitLab Webhook 연동, 모노레포 변경 감지, Docker 빌드/배포 |

---

## 3. 아키텍처 다이어그램

### 3.1 전체 데이터 플로우

```
┌─────────────────────────────────────────────────────────────────────┐
│                        브라우저 (Next.js + R3F)                        │
│                                                                     │
│  ┌──────────┐    ┌───────────────┐                                  │
│  │ 웹캠     │───▶│ MediaPipe     │                                  │
│  │ (Camera  │    │ Pose          │                                  │
│  │  API)    │    │ Landmarker    │                                  │
│  └──────────┘    │ (Lite, MVP)   │                                  │
│                  └───────┬───────┘                                  │
│                          │ 33 keypoints + segmentation mask         │
│                          │                                          │
│          ┌───────────────┼───────────────┐                          │
│          │               │               │                          │
│          ▼               │               ▼                          │
│  ┌───────────────┐       │       ┌───────────────┐                  │
│  │ 렌더링 경로    │       │       │ 측정 경로      │                  │
│  │ (30-60Hz)     │       │       │ (1Hz)          │                  │
│  │               │       │       │                │                  │
│  │ 1-Euro Filter │       │       │ PersonTracker  │                  │
│  │      ↓        │       │       │ (실루엣 추출)  │                  │
│  │ PoseMapper    │       │       │      ↓         │                  │
│  │ (13본 쿼터니언)│       │       │ Body Measurer  │                  │
│  │      ↓        │       │       │ (11 항목, cm)  │                  │
│  │ VRM 본 업데이트│       │       │      ↓         │                  │
│  │      ↓        │       │       │ Fit Evaluation │                  │
│  │ SkinnedMesh   │       │       │ (적합도/핏타입)│                  │
│  │ + NormalMap(P1)│       │       │      ↓         │                  │
│  │      ↓        │       │       │ UI 오버레이    │                  │
│  │ Three.js 렌더 │       │       └───────────────┘                  │
│  └───────────────┘       │                                          │
│                          │                                          │
│                          ▼                                          │
│  ┌──────────────────────────────┐                                   │
│  │ Depth Anything V2 (P2, 비동기)│                                   │
│  │ Web Worker, 1-2Hz            │──▶ Body Measurer (premium 보정)   │
│  └──────────────────────────────┘                                   │
│                                                                     │
│  ┌──────────────────────┐    ┌──────────────────────┐              │
│  │ UI (카탈로그/사이즈) │    │ 상태관리 (Zustand) │              │
│  └──────────────────────┘    └──────────────────────┘              │
│                                                                     │
│  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐              │
│  │ Post-MVP SDK Layer (@autofit/*, 참고)             │              │
│  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘              │
└────────────────────────────────────┬────────────────────────────────┘
                                     │ REST API (HTTPS)
                                     ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         서버 인프라                                  │
│                                                                     │
│  ┌────────────┐    ┌──────────┐    ┌──────────┐    ┌────────────┐  │
│  │   Nginx    │───▶│ FastAPI  │───▶│PostgreSQL│    │   Redis    │  │
│  │ (정적서빙 │    │ (BE API) │    │   16     │    │     7      │  │
│  │ +리버스PX)│    │          │◀──▶│          │    │(캐시/PubSub)│  │
│  └────────────┘    └──────────┘    └──────────┘    └────────────┘  │
│                                                                     │
│  ┌──────────────────────┐    ┌──────────────────────┐              │
│  │ Prometheus + Grafana │    │    에셋 스토리지      │              │
│  │   (모니터링)         │    │  (glTF/GLB/KTX2)     │              │
│  └──────────────────────┘    └──────────────────────┘              │
└─────────────────────────────────────────────────────────────────────┘
```

> **도식 핵심 변경**: (1) PersonTracker 단계 추가, (2) 렌더링 경로(30-60Hz)와 측정 경로(1Hz)를 **병렬 분기**로 표현, (3) SDK Layer를 점선(계획)으로 변경, (4) Depth를 비동기 P2 경로로 분리

### 3.2 렌더링 파이프라인 상세

```
병렬 파이프라인 아키텍처 (스케줄 분리)

═══════════════════════════════════════════════════════════════
■ 렌더링 경로 (requestAnimationFrame, 30-60Hz)
═══════════════════════════════════════════════════════════════

1. 카메라 프레임 캡처
   │
2. MediaPipe Pose Landmarker 추론 (Lite, MVP) → 33 키포인트
   │
3. 1-Euro Filter 적응형 스무딩
   │
4. PoseMapper 포즈→본 매핑 (13본 쿼터니언)
   │
5. VRM 아바타 본 업데이트 (three-vrm)
   │
6. 의류 SkinnedMesh 본 바인딩 (P0) + Normal Map 블렌딩 (P1)
   │
7. R3F 렌더 (WebGL) + 핏 평가 UI 오버레이


═══════════════════════════════════════════════════════════════
■ 측정 경로 (1Hz, 매 60프레임당 1회)
═══════════════════════════════════════════════════════════════

1. MediaPipe 결과 (키포인트 + 세그멘테이션 마스크) 수신
   │
2. PersonTracker: 실루엣 추출 + 팔 클리핑
   │
3. Body Measurer: 11개 신체 치수(cm) 계산
   │  ├── 실루엣 경로: 세그멘테이션 마스크 너비 기반
   │  └── 키포인트 경로: 관절 중심 기반 (폴백)
   │
4. Fit Evaluation: 핏 타입 분류 + 적합도% 산출
   │
5. UI 오버레이 갱신


═══════════════════════════════════════════════════════════════
■ Depth 경로 (비동기, P2, Web Worker)
═══════════════════════════════════════════════════════════════

1. Depth Anything V2 Metric Depth 추론 (1-2Hz, non-blocking)
   │
2. depth map → 부위별 depth 값 추출
   │
3. Body Measurer에 depth 보정 데이터 전달 → premium grade 도달
```

---

## 4. 브라우저 호환성 매트릭스

| 브라우저 | Cloth 모드 (목표) | Cloth 모드 (현재) | Depth 모델 | 예상 FPS | 비고 |
|---------|-----------------|-----------------|-----------|---------|------|
| **데스크톱 Chrome 120+** | SkinnedMesh + NormalMap | SkinnedMesh 미구현 | Depth (WebGPU, P2) | 55-60fps | 최적 경험 |
| **데스크톱 Edge 120+** | SkinnedMesh + NormalMap | 상동 | Depth (WebGPU, P2) | 55-60fps | Chromium 기반 |
| **데스크톱 Firefox 최신** | SkinnedMesh + NormalMap | 상동 | Depth (WebGL, P2) | 40-55fps | ONNX WebGL fallback |
| **데스크톱 Safari 17.4+** | SkinnedMesh + NormalMap | 상동 | Depth (WebGL, P2) | 40-55fps | WebGL 2.0 기반 |
| **Android Chrome 120+** | SkinnedMesh + NormalMap | 상동 | Depth 저주기/비활성화 | 25-40fps | 모바일 GPU 제한 |
| **Android Chrome (저사양)** | SkinnedMesh only | 상동 | Depth 비활성화 | 25-35fps | NormalMap+Depth 생략 |
| **iOS Safari 17+** | SkinnedMesh + NormalMap | 상동 | Depth 비활성화(기본) | 25-35fps | WebKit 메모리/열 제약 |
| **iOS Safari 16 이하** | SkinnedMesh only | 상동 | Depth 비활성화 | 25-30fps | MediaPipe 성능 제한 |

> **현재 구현 상태**: SkinnedMesh 의류 본 바인딩(P0), NormalMap(P1) 모두 미구현. 현재 모든 환경에서 "SkinnedMesh only" 이전 단계. Depth Anything V2는 P2 스코프.

### ONNX Runtime Web 전제조건(요약)

- `webgpu` execution provider는 `navigator.gpu` 지원 여부에 따라 활성화된다.
- `wasm` execution provider에서 threads/SIMD를 쓰려면 `crossOriginIsolated`(COOP/COEP)가 필요할 수 있다.
- 전제조건 미충족 시 성능이 크게 떨어질 수 있으므로, 런타임에서 탐지 후 Depth 기능을 자동 비활성화한다.

### 기능 감지 및 자동 선택

```typescript
// 런타임 기능 감지 순서
const tier = detectRenderTier();

function detectRenderTier(): 'full' | 'skinned-normalmap' | 'skinned-only' {
  // 1단계: WebGL 2.0 + GPU 성능 확인
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'skinned-only';

  const gpuTier = estimateGPUTier(gl);

  // 2단계: GPU 성능 충분 + ONNX Runtime 지원 → 풀 기능 (NormalMap + Depth(선택/저주기))
  if (gpuTier >= 3 && supportsONNXRuntime()) {
    return 'full';  // SkinnedMesh + NormalMap (+ Depth Anything V2 선택)
  }

  // 3단계: 중간 성능 → NormalMap만 (Depth 비활성화)
  return 'skinned-normalmap';  // SkinnedMesh + Normal Map
}
```

---

## 5. GPU 파이프라인 기술 스택 (Colab 서버 사이드, Post-Launch/internal)

> **런타임 환경**: Google Colab (NVIDIA Blackwell 102GB / A100 80GB)
> **서빙 구조**: 5개 서비스 각각 Gradio endpoint 제공 (`share=True`)
> **호출 방식**: Launch 공식 사용자 경로에는 미노출. Post-Launch/internal 파이프라인에서 async job 또는 운영자 트리거 방식으로 사용한다.
> **상세 설계**: `docs/AI_VTON_PROTOTYPE.md` 참조

Colab GPU 런타임에서 실행되는 AI 모델 및 서비스이다.
이들은 클라이언트(브라우저)가 아닌 **Colab / 외부 GPU 런타임**에서 실행된다.
Launch 카탈로그 시착은 사전 등록된 3D 에셋을 사용하며, 본 절은 Post-Launch/internal GPU 파이프라인의 참고 기술 스택이다.

### 5.1 T-Pose 정규화 모델

| 항목 | 선택 | 근거 |
|------|------|------|
| 이미지 생성 | FLUX.2 Klein 9B (Black Forest Labs) | 9B 증류 모델, 4~8 스텝 생성, in-context conditioning으로 참조 이미지 기반 변환 |
| VLM 분석 | Qwen2.5-VL-3B-Instruct (Alibaba) | 의류 캡셔닝 + 방향 감지 + 로고 감지 3종 작업, bfloat16, SDPA attention |
| 파이프라인 | diffusers (git HEAD) | `Flux2KleinPipeline` — 최신 FLUX.2 지원 |
| 텍스트 인코더 | Qwen3-8B (FLUX.2 내장) | CLIP이 아닌 151K 어휘, 512 토큰, 119개 언어 지원 |

**대안 비교 (VLM):**

| 모델 | 파라미터 | 장점 | 탈락 사유 |
|------|---------|------|----------|
| **Qwen2.5-VL-3B** | 3B | SDPA 네이티브, bfloat16, 안정적 캡션 | **채택** |
| Florence-2 (Microsoft) | 0.7B | 경량, 빠른 추론 | transformers 5.x `lm_head` 가중치 연결 버그로 캡션 품질 저하 |
| LLaVA-1.5 | 7B/13B | 범용 VLM | VRAM 과다, 의류 특화 프롬프트 튜닝 필요 |

### 5.2 AI 인프라

| 항목 | 선택 | 근거 |
|------|------|------|
| 런타임 | Google Colab (Blackwell 102GB / A100 80GB) | GPU VRAM 충분, 빠른 실험 반복 |
| 코드 관리 | Notebook/Recipe 기반 관리 (AI OpenSource Harness) | Colab 환경에서 반복 배포·수정 용이 |
| API 서빙 | Gradio (`share=True`) | 공개 URL 즉시 생성, AI endpoint와 데모를 동일 구조로 운영 가능 |
| 호출 방식 | 운영자 트리거 또는 async job | Launch 사용자 경로에는 노출하지 않음 |
| 운영 방식 | 외부 GPU 런타임 오케스트레이션 | 초기 MVP에서 셀프호스트 GPU 운영 부담 축소 |
| 의존성 | diffusers (git HEAD), transformers ≥5.0, accelerate ≥1.12 | 최신 모델 파이프라인 호환 |

> Launch에서는 카탈로그용 3D 에셋을 사전 등록한다.
> T-Pose/TRELLIS.2 경로는 Post-Launch/internal `generate-3d` 승격 후보로 유지한다.

### 5.3 Colab GPU 서비스 요약

| 서비스 | 용도 | 핵심 모델 | VRAM | Gradio API |
|--------|------|----------|------|------------|
| flux2-tpose | 의류 사진 → T-Pose 정규화 | FLUX.2 Klein 9B + Qwen2.5-VL-3B | ~35GB | `/convert` |
| TRELLIS.2 | T-Pose → 3D GLB 메쉬 | Trellis2ImageTo3DPipeline (DINOv3) | ≥24GB | Gradio API |
| SAM 3D Body | 전신 사진 → 리깅 3D 아바타 | SAM 3D Body DINOv3 + MHR TorchScript | ≥16GB | Gradio API |
| SwiftTry | 비디오 + 의류 → 시착 비디오 | DWPose + SAM2 + SD1.5 MotionModules | ~6GB | 전처리+추론 |
| FLUX.2 VTON | 사진 + 의류 → 사이즈별 시착 이미지 | FLUX.2 Klein 9B + VTON LoRA + Qwen3 | ~40GB | 계획 중 |

### 5.4 SAM 3D Body (바디 아바타 생성)

| 항목 | 선택 | 근거 |
|------|------|------|
| 체형 추론 | SAM 3D Body DINOv3 (`facebook/sam-3d-body-dinov3`) | Meta HMR 기반, gated 모델, 45차원 shape params 추출 |
| T-Pose 생성 | MHR TorchScript (`mhr_model.pt`) | pymomentum-gpu 미호환 → TorchScript 대체 |
| 리깅 + 익스포트 | Blender 4.2 LTS (헤드리스) | FBX 임포트 → 정점 오버라이드 → GLB 익스포트, 스킨 검증 |

### 5.5 SwiftTry (비디오 VTON)

| 항목 | 선택 | 근거 |
|------|------|------|
| 포즈 추출 | DWPose (ONNX, YOLOX + Wholebody) | 134 키포인트, 빠른 추론 |
| 마스크 생성 | SAM2 Image Predictor (`facebook/sam2.1-hiera-large`) | per-frame negative points 지원 (Video Predictor는 미지원) |
| 시착 추론 | SwiftTry (SD1.5 + MotionModules, AAAI 2025) | 25 DDIM 스텝, CFG 3.5, v-prediction |
| Colab 호환 | diffusers 0.24+패치 5개 | Colab 네이티브 torch 2.9 유지, diffusers 호환 패치 |

### 5.6 FLUX.2 VTON (이미지 VTON + 사이즈 제어)

| 항목 | 선택 | 근거 |
|------|------|------|
| 베이스 모델 | FLUX.2 Klein 9B | Klein이 Base 대비 구도 보존 우수 |
| VTON LoRA | `fal/flux-klein-9b-virtual-tryon-lora` (Apache 2.0) | 가상 시착 전용 LoRA |
| 사이즈 제어 | SiCo 방향성 팽창 + Poisson 합성 | 어깨 앵커 고정 + 좌우/하단 차등 확장 |
| 텍스트 제어 | Qwen3-8B + FITSPEC v4 (비율 기반) | 체형별 동적 프롬프트 생성 |

### 5.7 TRELLIS.2 포팅 상태

| 항목 | 상태 |
|------|------|
| 입력 스키마 | 단일 RGBA 이미지 1장 |
| 서빙 방식 | Google Colab A100 + Gradio endpoint |
| 출력 | GLB with PBR (Albedo + Normal + Roughness + Metallic) |
| 통합 해석 | 정면 T-Pose 이미지를 주 shape 입력으로 사용하고, 후면 이미지는 texture/QA 참조로 분리 |

---

## 6. v1 → v2 기술 매핑

| v1 (매장 미러) | v2 (WebAR) | 전환 근거 |
|---------------|-----------|----------|
| RTMPose + TensorRT | MediaPipe Pose Landmarker | 브라우저 네이티브, GPU 불필요 |
| CUDA-GL interop | WebGL/WebGPU | 브라우저 표준 그래픽 API |
| Warp XPBD (NVIDIA) | SkinnedMesh + NormalMap + VAT | 본 바인딩 MVP, 런타임 물리 스코프 아웃 |
| OpenGL + moderngl | Three.js + R3F | React 통합, 선언적 씬 그래프 |
| PySide6 + QML | Next.js + Tailwind | 웹 UI, 모바일 반응형 |
| CUDA 스트림 파이프라이닝 | requestAnimationFrame 루프 | 브라우저 이벤트 루프 기반 |
| systemd 서비스 | Nginx 정적 서빙 | 서버 배포 1회, CDN 가능 |

---

## 부록 A: 의존성 라이선스 요약

### A.1 클라이언트 사이드 (브라우저)

| 패키지 | 라이선스 | 상업 이용 |
|--------|---------|----------|
| Three.js | MIT | O |
| react-three-fiber | MIT | O |
| @react-three/drei | MIT | O |
| MediaPipe | Apache 2.0 | O |
| PoseMapper (자체 구현, Kalidokit 참고) | MIT | O |
| Rapier.js | MIT / Apache 2.0 | O |
| three-vrm | MIT | O |
| Draco | Apache 2.0 | O |
| Basis Universal (KTX2 트랜스코더) | Apache 2.0 | O |
| React | MIT | O |
| Vite | MIT | O |
| Zustand | MIT | O |
| Tailwind CSS | MIT | O |
| TanStack Query | MIT | O |
| Shadcn/ui | MIT | O |
| Depth Anything V2 | Apache 2.0 (코드 기준) | O |
| ONNX Runtime Web | MIT | O |

### A.2 서버 사이드 (백엔드 API)

| 패키지 | 라이선스 | 상업 이용 |
|--------|---------|----------|
| FastAPI | MIT | O |
| SQLAlchemy | MIT | O |
| PostgreSQL | PostgreSQL License | O |
| Redis | BSD-3 | O |
| TRELLIS.2 4B | MIT | O |
| Hunyuan3D-2mini-Turbo | Tencent 라이선스 | 확인 필요 (폴백용) |
| StableMaterials | 확인 필요 | 확인 필요 (폴백 PBR 생성용) |
| UniRig | MIT | O (후속 검토용) |
| xatlas | MIT | O |
| trimesh | MIT | O |
| rembg | MIT | O |
| open_clip_torch | MIT | O |

### A.3 GPU 서버 사이드 (외부 GPU 런타임)

| 패키지 | 라이선스 | 상업 이용 | 비고 |
|--------|---------|----------|------|
| FLUX.2 Klein 9B | 확인 필요 | 확인 필요 | Black Forest Labs 모델, 라이선스 조건 별도 확인 |
| Qwen2.5-VL-3B-Instruct | Apache 2.0 | O | Alibaba Qwen |
| SAM 3D Body DINOv3 | Meta 라이선스 | 확인 필요 | gated 모델, Meta 라이선스 동의 + HF_TOKEN 필요 |
| SwiftTry | 확인 필요 | 확인 필요 | VinAI Research, AAAI 2025 |
| SAM2 (hiera-large) | Apache 2.0 | O | Meta, 마스크 생성 |
| VTON LoRA (fal) | Apache 2.0 | O | FLUX.2 Klein VTON LoRA |
| diffusers | Apache 2.0 | O | HuggingFace |
| transformers | Apache 2.0 | O | HuggingFace |
| Gradio | Apache 2.0 | O | API 서빙 |

> 모델 가중치/데이터셋 라이선스 및 재배포 조건(특히 Depth 모델, FLUX.2, VTON LoRA)은 별도 확인이 필요하다.
> TRELLIS.2 (MIT)가 기본 Image-to-3D 모델이며, Hunyuan3D-2mini-Turbo (Tencent)는 폴백용이다.
> StableMaterials 모델의 라이선스 조건은 프로덕션 배포 전 별도 확인이 필요하다.

> 클라이언트/서버 핵심 의존성은 MIT/Apache 2.0/BSD 계열로 상업적 사용에 제한 없음.
> GPU 서버 런타임 모델(FLUX.2)은 프로덕션 배포 전 라이선스 재검토 필수.

---

## 6. 기술 위험 및 검증 계획

| # | 연결지점 | 위험도 | 검증 방법 | 소요 | 현 상태 |
|---|---------|--------|----------|------|--------|
| 1 | ~~Kalidokit v2 어댑터~~ | ~~HIGH~~ | PoseMapper(Tier B 직접 쿼터니언 솔버) 채택 | — | **✅ 해결됨** |
| 2 | VRM + 의류 SkinnedMesh | HIGH | Blender 수동 리깅 1벌 → 런타임 bind | 1주 | **미구현** — 의류 SkinnedMesh 런타임 bind 코드 없음 |
| 3 | 카메라 + 세그멘테이션 마스크 기반 인물-배경 분리 | MEDIUM | 세그멘테이션 마스크 → 의류 클리핑/오클루전 처리 | 3-5일 | **미구현** |
| 4 | Person Lock Stage 1-3 | MEDIUM | numPoses=3 + IoU + 재식별 테스트 | 4-5일 | **미구현** — IoU Lock 없음, numPoses=1 고정 |
| 5 | 조명 추정 Tier 1-3 | LOW-MED | 역광/측광/순광 3조건 테스트 | 3-4일 | **미구현** — LightEstimator.ts `throw Error` 셸 |
| 6 | TRELLIS.2 의류 품질 | HIGH | 실물 사진 5종 테스트 | 1-2주 | **미검증** |
| 7 | Normal Map + MToon | MEDIUM | Custom shader PoC | 2-3일 | **미구현** |
| 8 | 측정 로직 포팅 | LOW | Python↔TS 수치 동일성 | 3-5일 | **✅ 부분 완료** — CrossValidation.test.ts 70 cases, BodyMeasurer.ts 포팅 완료 |
