# Gate Alpha Phase 1: GA-1 /fit-test AR 기초 환경

## 1. 대상 작업

- 기준 문서: `docs/plans/plan.md` §7 Gate Alpha
- 상세화 대상: GA-1 (/fit-test AR 기초 환경 구축)
- 목적: /fit-test 페이지에 비전 파이프라인을 연결하고, VideoTexture 기반 AR 오버레이 기초를 구성하여, 이후 PoseMapper·SkinnedMesh·의류가 올라갈 수 있는 무대를 만든다.

## 2. 범위

### 포함

1. **/fit-test 비전 파이프라인 통합**
   - 기존 WebcamBackground의 카메라 스트림을 MediaPipe Pose 입력과 공유.
   - QualityGate + BodyMeasurement 결과를 상태로 관리.
   - vision-harness의 useVisionHarness 훅을 참조하되, /fit-test용으로 경량화.

2. **VideoTexture AR 오버레이 컴포지팅**
   - 카메라 피드를 Three.js VideoTexture 배경 quad로 전환.
   - Scene 배경 투명 (`gl.alpha: true`).
   - 기존 Stage/OrbitControls → AR 전용 구성으로 전환.

3. **접이식 디버그 오버레이**
   - FPS, landmark count, gate verdict, measurement 요약.
   - 기본: 접힌 상태 (FPS + 측정 상태 한 줄).
   - 펼침: 전체 디버그 수치 (vision-harness 수준).
   - 토글: 우상단 버튼.

4. **빌드 + 테스트 통과 확인**

### 제외

- PoseMapper MHR 매핑 구현 (GA-2)
- GLB 에셋 로딩·캐싱 (GA-3)
- SkinnedMesh 바인딩·LBS 구동 (GA-4)
- F1~F6 기능
- vision-harness 페이지 수정 (기존 유지)

## 3. 선행 조건

- 임베디드 비전 (E0~E5) 완료 ✅ (501건 테스트)
- `ever/frontend/lib/vision/` 모듈 정상 동작 ✅
- `/vision-harness` 통합 검증 완료 ✅

## 4. 참조 자산

| 파일 | 역할 |
|---|---|
| `ever/frontend/app/(main)/fit-test/page.tsx` | 현재 /fit-test 페이지 (WebcamBackground + VirtualFittingScene + ClothingList) |
| `ever/frontend/components/home/WebcamBackground.tsx` | 현재 카메라 피드 (자체 getUserMedia + `<video>`) |
| `ever/frontend/components/home/VirtualFittingScene.tsx` | 현재 R3F Canvas (World 컴포넌트 렌더링) |
| `ever/frontend/scene/World.tsx` | 현재 3D 월드 (Stage + OrbitControls + Lights) |
| `ever/frontend/app/vision-harness/hooks/useVisionHarness.ts` | 비전 통합 훅 참조 (2042 LOC, 카메라→포즈→QG→측정 전체 파이프라인) |
| `ever/frontend/lib/vision/camera.ts` | 카메라 세션 관리 |
| `ever/frontend/lib/vision/pose-lite-session.ts` | MediaPipe Pose Lite 래퍼 |
| `ever/frontend/lib/vision/quality-gate/index.ts` | QualityGate evaluateFrame + reduceState |
| `ever/frontend/lib/vision/body-measurement/index.ts` | measureBody 전체 파이프라인 |

## 5. 핵심 결정

### 5-1. 카메라 피드 공유 전략

- **현재**: WebcamBackground가 자체 `getUserMedia()` + `<video>` 렌더링.
- **변경**: 공유 videoRef 패턴:
  - `<video>` element는 hidden (또는 offscreen).
  - 동일 video를 MediaPipe Pose 입력 + Three.js VideoTexture 소스로 사용.
  - WebcamBackground의 미러 CSS 대신 Three.js에서 UV flip 처리.
- **이유**: 카메라 스트림 1개로 비전 추론 + 3D 배경을 동시 구동. 스트림 2개 열면 디바이스 충돌.

### 5-2. Scene 구성 변경

| 항목 | 현재 (World.tsx) | 변경 (AR 모드) |
|---|---|---|
| Camera | Perspective (R3F 기본) | Orthographic 또는 고정 FOV Perspective |
| Controls | OrbitControls | 제거 (AR에서 사용자가 카메라 조작하지 않음) |
| Stage | drei Stage (환경맵, 그림자) | 제거 (배경은 카메라 피드) |
| Background | Scene.background (기본) | 투명 (alpha: true) + VideoTexture fullscreen quad |
| Lights | PointLight(0,0,0) | AmbientLight + DirectionalLight (GB-3에서 동적 조정) |

### 5-3. 비전 파이프라인 통합 방식

- vision-harness의 useVisionHarness (2042 LOC)는 디버그 UI, side-pose 상태 머신, 전송 UI 등이 포함된 복합 훅.
- /fit-test용은 **핵심 루프만 추출**: 카메라 → 포즈 → QualityGate → 측정.
- 상태 관리: Zustand store (이미 프로젝트에 설치됨) 또는 React Context.
- 디버그 정보는 store에서 구독하여 오버레이 컴포넌트에 전달.

### 5-4. 디버그 오버레이 사양

- **접힌 상태**: `FPS: 30 | Gate: pass | Grade: standard | Conf: 0.85`
- **펼친 상태**: 전체 정보 — 5-check 개별 결과, 18+α 필드, 측정 방법, 프레임 카운트, 에러 상태.
- **위치**: 화면 우상단 (z-40, ClothingList z-20 위).
- **스타일**: 반투명 배경 (`bg-black/60`), 모노스페이스 텍스트.

### 5-5. /fit-test 기존 UI 유지 원칙

- `/fit-test` 페이지의 기존 레이아웃(WebcamBackground + VirtualFittingScene + ClothingList)은 구조적으로 유지.
- WebcamBackground → 내부 구현만 변경 (자체 렌더링 → 공유 videoRef).
- VirtualFittingScene → Canvas 설정 변경 (alpha: true, VideoTexture 배경).
- ClothingList → 변경 없음.

## 6. 세부 작업 단위

| ID | 작업 | 설명 |
|---|---|---|
| GA-1-01 | 공유 카메라 소스 추출 | WebcamBackground에서 videoRef를 props/context로 노출. hidden `<video>` + shared ref. |
| GA-1-02 | MediaPipe Pose 연결 | 공유 videoRef를 PoseLiteSession 입력으로 전달. 랜드마크 + segmentationMask 루프 동작 확인. |
| GA-1-03 | QualityGate + 측정 상태 훅 | /fit-test용 경량 비전 훅 (`useFitTestVision`). evaluateFrame → measureBody → 상태 갱신. |
| GA-1-04 | VideoTexture 배경 quad | Three.js VideoTexture로 카메라 피드를 fullscreen quad에 매핑. UV flip (미러). |
| GA-1-05 | Scene AR 전환 | Canvas alpha:true. Stage/OrbitControls 제거. AmbientLight + DirectionalLight 기본 조명. |
| GA-1-06 | AR 전용 카메라 | Orthographic 또는 고정 Perspective. 카메라 비율을 비디오 해상도에 맞춤. |
| GA-1-07 | 접이식 디버그 오버레이 | 접기/펼치기 토글. FPS, gate, grade, confidence 표시. 비전 상태 구독. |
| GA-1-08 | 빌드 통과 | `pnpm build` 성공. |
| GA-1-09 | 테스트 회귀 확인 | 기존 501건 통과, 회귀 없음. |

## 7. 실행 순서

```text
GA-1-01 (공유 카메라) → GA-1-02 (MediaPipe) → GA-1-03 (비전 훅)
                                                     ↓
GA-1-04 (VideoTexture) → GA-1-05 (Scene AR) → GA-1-06 (카메라)
                                                     ↓
                                              GA-1-07 (오버레이)
                                                     ↓
                                          GA-1-08~09 (빌드/테스트)
```

## 8. 완료 기준

- /fit-test 페이지에서 카메라 피드가 Three.js VideoTexture로 표시된다.
- Scene 배경이 투명이며, 카메라 피드 위에 3D 객체가 렌더링 가능한 상태다.
- MediaPipe Pose가 카메라 피드에서 랜드마크를 추출한다.
- QualityGate 결과가 디버그 오버레이에 실시간 표시된다.
- BodyMeasurement 결과가 디버그 오버레이에 표시된다.
- 접이식 디버그 오버레이가 동작한다 (접기/펼치기 토글).
- 기존 501건 테스트 통과, `pnpm build` 성공.

## 9. 다음 연결 작업

- GA-2: PoseMapper — MediaPipe 랜드마크 → MHR 126본 쿼터니언 매핑.
- GA-3: 에셋 로딩 — rigged_avatar.glb (IndexedDB) + 의류 GLB (DRACOLoader).
- GA-1에서 구축한 Scene + 비전 파이프라인 위에 포즈 → 의류 렌더링이 얹어진다.
