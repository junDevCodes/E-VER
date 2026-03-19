# 아바타 트래킹 기술 결정 및 구현 정렬 문서

> 문서 목적: 현재 코드, 기존 설계 문서, 외부 레퍼런스를 냉정하게 대조해 아바타/의류 추적 경로를 하나의 표준으로 정리한다.
> 작성일: 2026-03-19
> 상태: 채택안 제시

---

## 1. 한 줄 결론

현재 프로젝트의 표준 경로는 다음으로 고정한다.

`MediaPipe Pose Landmarker(Lite 실시간 + Heavy 측정 캡처 선택) -> Person Lock/QualityGate -> 직접 PoseMapper(world landmark 기반) -> VRMHumanoid 본 스키마 기반 body preset/garment skeleton -> Three.js 합성`

즉, **Kalidokit 중심 경로는 표준에서 제외**하고, **body-only 추종 프로토타입을 body-first garment fitting 구조로 재정렬**한다.

---

## 2. 현재 상태 진단

### 2.1 지금 실제로 동작하는 것

- 웹캠 비디오에서 MediaPipe Pose Landmarker를 호출한다.
- 랜드마크 스무딩과 간단한 추적 유지 로직이 있다.
- body preset GLB를 화면에 맞춰 위치/스케일링하고 본 회전을 적용한다.
- 측정 결과를 기반으로 body preset을 선택하는 API 연동은 존재한다.

### 2.2 지금 빠져 있는 것

- 실제 garment GLB를 body skeleton에 결합해 렌더하는 서비스 경로
- 문서 기준 PersonTracker / QualityGate / Person Lock
- body morph / residual morph / garment adjustment
- Depth Anything V2 기반 depth 경로
- true VRM 로더 경로의 확실한 활성화

### 2.3 현재 코드의 핵심 문제

#### 문제 1. 실제 서비스 경로가 body-following에서 멈춰 있다

`AnimatedGarment.tsx`는 `url`을 props로 받지만 실제로는 `bodyPresetUrl`만 사용해 body preset scene만 렌더한다.

해석:
- 현재 구현은 "아바타가 사용자 동작을 따라감" 단계까지는 왔다.
- 하지만 "의류가 바디 위에 착의되어 함께 따라감" 단계는 아직 아니다.

#### 문제 2. 포즈 경로가 2개로 갈라져 있다

- 경로 A: `poseSolver.ts`의 Kalidokit 기반 PoseRig
- 경로 B: `landmarkPoseSolver.ts`의 직접 쿼터니언 계산

이 상태는 유지보수 비용이 높고, 디버깅 시 원인 추적이 어렵다.

#### 문제 3. 문서 표준과 런타임 표준이 다르다

상세 문서들은 직접 PoseMapper를 표준으로 선언했지만, 실제 코드에서는 Kalidokit 경로가 여전히 주 경로 역할을 한다.

#### 문제 4. VRM 전략과 자산 전략이 완전히 일치하지 않는다

- 문서는 VRMHumanoid를 표준 본 구조로 밀고 있다.
- 실제 시드 자산과 body preset asset URL은 `.glb` 중심이다.
- 현재 로더는 일반 `useGLTF` 기반이라 true VRM 로더 경로가 확실히 보장되지 않는다.

#### 문제 5. Person Lock이 사실상 없다

- 첫 번째 감지 결과를 바로 쓰는 구조다.
- 다중 인원, 잠깐의 가림, 화면 진입/이탈 상황에서 주체가 흔들릴 수 있다.

#### 문제 6. body morph가 없고 전역 위치/스케일 보정만 있다

현재 정합은 어깨/힙 4점 기반의 전역 스케일과 위치 맞춤이 중심이다.

해석:
- MVP용으로는 이해 가능한 출발점이다.
- 그러나 문서가 목표로 하는 body-first fitting과 near-photoreal 인상까지 가기에는 부족하다.

---

## 3. 외부 레퍼런스 비교

### 3.1 Mesekai

레퍼런스:
- https://github.com/Neleac/Mesekai

관찰:
- `@mediapipe/tasks-vision` 기반이다.
- avatar bone 목록을 직접 잡고, custom solver로 회전을 계산한다.
- Tasks v2 시대에 맞는 구조다.

평가:
- 현재 프로젝트와 가장 닮아 있다.
- Kalidokit 의존도를 낮추고 direct solver 쪽으로 가는 참고 사례로 적합하다.

### 3.2 Kalidoface 3D / Kalidokit

레퍼런스:
- https://github.com/yeemachine/kalidoface-3d
- https://github.com/yeemachine/kalidokit

관찰:
- Holistic + Kalidokit + VRM이라는 고전적 VTuber 경로다.
- Kalidokit README는 라이브러리가 deprecated 되었음을 명시한다.

평가:
- 빠른 프로토타입에는 강하다.
- 하지만 현재 프로젝트의 장기 표준으로 채택하기에는 수명이 짧고, MediaPipe Tasks v2 이후 구조와도 거리감이 있다.

### 3.3 human-three-vrm

레퍼런스:
- https://github.com/vladmandic/human-three-vrm

관찰:
- VRM 로딩과 업데이트 루프는 깔끔하다.
- body 회전 계산은 단순 angle heuristic 중심이다.

평가:
- `three-vrm` 런타임 운용 패턴 참고에는 좋다.
- 피팅 정합을 요구하는 garment/body 추적 핵심 솔버로는 부족하다.

### 3.4 공식 소스에서 확인한 운영상 포인트

- MediaPipe PoseLandmarker의 `detectForVideo()`는 동기 경로다.
- `three-vrm`는 `VRMLoaderPlugin` 등록을 전제로 VRM을 읽는다.

평가:
- 실시간 루프에서 추론 주기 관리, 프레임 스킵, 필요 시 워커 분리가 중요하다.
- "VRM 지원"을 말하려면 로더 경로부터 명확히 정리해야 한다.

---

## 4. 최종 채택안

### 4.1 채택 기술

#### A. 포즈 추정

- 기본: `MediaPipe Pose Landmarker Lite`
- 측정 캡처 구간: `MediaPipe Pose Landmarker Heavy`
- 추적 운영: `numPoses = 3` 후보 수집 + Person Lock
- 측정/단일 사용자 고정 경량 경로: `numPoses = 1` 선택 가능

이유:
- 현재 문서와 실제 성능 요구에 가장 잘 맞는다.
- 상시 Heavy는 모바일/저사양 브라우저에서 비용이 크다.
- Person Lock을 실제로 구현하려면 최소한 2개 이상 후보를 받아야 한다.

#### B. 포즈-본 매핑

- 표준: `직접 PoseMapper`
- 입력:
  - 본 회전 계산: `world landmarks`
  - 화면 정합/오버레이 위치 계산: `normalized landmarks`

이유:
- 좌표계 역할을 분리해야 한다.
- Kalidokit 경로와 직접 솔버 경로를 동시에 유지할 이유가 없다.
- 본 회전은 결국 자산 bind pose와 본 축 보정이 핵심이므로 프로젝트 제어권이 높은 커스텀 솔버가 낫다.

운영 규칙:
- `normalized landmarks`와 `world landmarks`는 같은 타입으로 보이더라도 같은 좌표계가 아니다.
- direct solver는 입력 좌표계에 따라 변환 규칙을 분기해야 한다.
- 특히 `world landmarks`에는 `normalized`용 중심 보정이나 깊이 축 스케일을 재사용하지 않는다.

#### C. 본 구조 표준

- 표준: `VRMHumanoid bone schema`
- 런타임 수용:
  - 1차: GLB + VRM 호환 bone alias 허용
  - 2차: true VRM asset 로딩 경로 정식화

이유:
- 지금 자산은 GLB가 많다.
- 파일 확장자보다 중요한 것은 본 스키마다.
- 따라서 당장은 GLB 호환을 열어두되, 자산 제작 표준은 VRMHumanoid로 고정하는 것이 현실적이다.

런타임 규칙:
- `.vrm` 자산은 `VRMLoaderPlugin`을 등록한 네이티브 로더 경로로 읽는다.
- `.glb/.gltf` 자산은 `VRMCompat` 기반 호환 경로로 읽는다.
- 네이티브 VRM은 `rotateVRM0`와 공통 렌더 준비를 한 번만 적용한다.

#### D. 렌더 구조

- `body preset`
- `garment skinned mesh`
- 두 객체는 동일 skeleton 규약 또는 weight transfer 기반 skeleton을 공유

이유:
- body-only 추종은 try-on이 아니다.
- garment가 body를 기준으로 움직여야 fitting으로 볼 수 있다.

#### E. 추적 안정화

- 최소 `Person Lock`
- 최소 `QualityGate`
- 최소 `tracking hold`

이유:
- 가상 피팅은 사용자 주체가 흔들리면 바로 신뢰를 잃는다.
- 정교한 ReID 전에도 IoU 기반 잠금만 있어도 체감 품질이 크게 오른다.

---

## 5. 버릴 것

### 5.1 Kalidokit 중심 표준

버린다.

사유:
- 공식 README 기준 deprecated
- 현재 문서 표준과 충돌
- 런타임 경로가 둘로 갈라짐

### 5.2 의류 없는 body-following 경로를 서비스 경로로 간주하는 판단

버린다.

사유:
- 이 경로는 디버그 프로토타입으로는 유효하다.
- 하지만 제품 가치의 핵심인 garment fitting을 수행하지 않는다.

### 5.3 true VRM 전환 전까지 모든 GLB를 비표준으로 보는 태도

버린다.

사유:
- 현재 자산 현실과 맞지 않는다.
- GLB를 즉시 폐기하면 프로젝트 진행 속도만 느려진다.

정리:
- **본 스키마는 VRM**
- **파일 포맷은 단계 전환**

---

## 6. 목표 아키텍처

```text
Webcam
  -> MediaPipe Pose Landmarker Lite
  -> Person Lock / QualityGate
  -> Smoothing
  -> PoseMapper
      -> world landmarks: local bone quaternion 계산
      -> normalized landmarks: screen overlay transform 계산
  -> BodyPresetSelector
  -> BodyTransform / BodyMorph
  -> GarmentAttachment / GarmentAdjustment
  -> Three.js / R3F Composite
```

핵심 원칙:

- 본 회전 계산과 화면 위치 정합을 같은 함수에 섞지 않는다.
- body preset과 garment를 별개 객체로 두되 skeleton 계약은 공유한다.
- 문서의 Level 2 목표는 `body-first fitting`이지 `avatar mimic` 자체가 아니다.

---

## 7. 현재 코드베이스 기준 실행 순서

### Phase 1. 서비스 경로 복구

목표:
- body preset만 따라가는 구조를 끝낸다.

실행:
- `AnimatedGarment.tsx`를 `TrackedTryOnRig` 수준으로 재구성
- body preset 로드
- garment 로드
- garment skeleton binding 또는 runtime fallback binding 연결
- 렌더 결과가 body+garment 동시 추종이 되도록 정리

완료 기준:
- `garmentUrl`이 실제 렌더에 쓰인다.
- 의류가 body preset과 함께 포즈를 따른다.

### Phase 2. 포즈 경로 단일화

목표:
- Kalidokit 제거

실행:
- `poseSolver.ts`의 Kalidokit 의존 제거
- `PoseMapper`를 직접 솔버 기준으로 재정의
- `AnimatedGarment`는 단일 pose source만 사용

완료 기준:
- body 본 회전 경로가 1개다.
- 좌표계 변환 규칙이 문서화된다.

### Phase 3. Person Lock / QualityGate 추가

목표:
- 추적 주체 흔들림 제거

실행:
- `usePoseTracker.ts`에서 1차 감지 결과 직접 사용 제거
- IoU 또는 중심점/스케일 연속성 기반 primary person 선택
- 품질 상태를 visibility, 프레임 크기, 다중 인원, 유실로 확장

완료 기준:
- 다중 인원 진입 시 추적 주체가 쉽게 바뀌지 않는다.

### Phase 4. body-first fitting 정렬

목표:
- preset 선택과 morph/garment adjustment 연결

실행:
- preset 선택 결과를 body transform만이 아니라 garment adjustment 입력에도 연결
- 최소 residual adjustment 파라미터 정의
- 현재 런타임은 `preset metadata -> BodyMorphResult -> garment scale 조합` 경로를 사용한다.

완료 기준:
- 문서의 `preset -> body -> garment` 순서가 런타임에서 보인다.

### Phase 5. VRM 정식화

목표:
- 자산/로더/본 구조를 완전히 표준화

실행:
- true VRM asset 투입 시 `VRMLoaderPlugin` 경로 활성화
- GLB 호환 경로는 유지하되 secondary path로 격하

완료 기준:
- VRM 자산은 네이티브 경로로, GLB는 compat 경로로 분리된다.

---

## 8. 파일별 권장 책임 재정의

### 프론트엔드

- `hooks/usePoseTracker.ts`
  - Pose 추론
  - Person Lock
  - QualityGate
  - smoothing

- `lib/pose/PoseMapper.ts` 또는 동등 파일 신설
  - world landmarks -> bone local quaternion
  - bind pose / bone axis correction

- `components/scene/AnimatedGarment.tsx`
  - 이름과 책임이 맞지 않으므로 재구성 필요
  - body + garment 통합 렌더 오케스트레이터로 정리

- `lib/garment/trackedModelTransform.ts`
  - 화면 오버레이용 루트 transform 계산 전담
  - bone rotation 계산 책임 분리 유지

- `lib/avatar/VRMCompat.ts`
  - GLB compat bridge 유지
  - true VRM 경로가 활성화되면 확실히 분기

- `lib/avatar/avatarLoader.ts`
  - true VRM 여부 판별
  - `VRMLoaderPlugin` 등록
  - native VRM 초기 회전/렌더 준비

- `lib/bodyPreset/bodyFirstFitting.ts`
  - preset metadata -> `BodyMorphResult` 계산
  - fit type / garment scale hint / residual scale 조합
  - 런타임 최종 garment scale 산출

### 백엔드/자산

- body preset DB는 계속 유지
- asset pipeline은 VRMHumanoid bone schema를 더 엄격히 검증
- garment rigging 산출물의 필수 본 체크를 자동화

---

## 9. 최종 판단

이 프로젝트에서 가장 큰 착시는 "이미 아바타가 사람을 따라가니 핵심은 끝났다"는 생각이다.

냉정하게 보면 아직 아니다.

현재 구현은 다음 단계까지는 왔다.

- Pose 추론
- body preset 선택
- body preset follow

하지만 제품 핵심은 아직 남아 있다.

- garment attachment
- body-first fitting
- 추적 안정화
- 단일 PoseMapper 표준화

따라서 현재 시점의 가장 올바른 방향은 다음이다.

1. **Kalidokit 의존을 표준에서 제거한다.**
2. **직접 PoseMapper를 단일 경로로 만든다.**
3. **VRMHumanoid bone schema를 자산 표준으로 고정한다.**
4. **GLB compat는 유지하되 과도기 경로로만 본다.**
5. **body-following이 아니라 garment-following body-first fitting을 서비스 기준으로 삼는다.**

이 문서를 기준으로 이후 구현/리팩토링 우선순위를 판단한다.
