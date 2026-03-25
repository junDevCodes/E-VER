# MVP 기획 확정본

> 문서 목적: 현재까지 확정된 핵심 기획 결정을 한 곳에 압축 정리한 운영 기준 문서
> 기준 일자: 2026-03-18
> 적용 범위: WebAR 실시간 3D 가상 피팅 MVP/P1 중심
> 단, 카탈로그/에셋 계약은 후속 2D 보조 시착과 공유되므로 `image_fit_status`, 공용 `garment_images`, `try_on_support` 메타데이터를 함께 고려한다.

---

## 1. 제품 목표

- 목표는 가상 공간 연출이 아니라, 실시간 영상 위에서 사용자가 실제로 옷을 입은 것처럼 보이는 3D 피팅 경험이다.
- 품질 목표는 모든 기기에서 완전한 실사를 보장하는 것이 아니라, 고사양 데스크톱의 공식 범위 안에서 거의 실사급에 근접한 라이브 피팅을 우선 달성하는 것이다.
- 모바일은 동일 품질을 강제하지 않고, 설득력 있는 실시간 피팅과 graceful fallback을 목표로 한다.

---

## 2. 공식 품질 범위

### 2.1 near-photoreal 공식 보장 범위

- 디바이스: 고사양 데스크톱/노트북
- 인원: 단일 사용자
- 시점: 정면 ~ 3-쿼터 (약 0~35도)
- 거리: 1.5~2.5m (권장 1.8~2.2m)
- 조명: 실내 정면광 또는 약한 측면광, 강한 역광 제외
- 의류: 캐주얼 상의 및 캐주얼 상의+하의
- 동작: 정지, 팔 벌림, 팔 올림, 가벼운 torso twist, 한 발 전진, 경량 squat

### 2.2 비보장 범위

- 긴 코트/레이어드 재킷
- 원피스/스커트
- 강한 광택/반투명/얇은 소재
- 완전 측면/후면 뷰
- 점프, 달리기, 깊은 스쿼트, 앉기
- 손/가방/머리카락에 의한 심한 가림

---

## 3. 서비스 흐름

### 3.1 1단계: 사용자 신체 측정

- MediaPipe Pose + PersonTracker + QualityGate로 신체 데이터를 산출한다.
- 산출물은 `BodyMeasurement`, `BodyShapeProfile`, `accuracy_grade`, `confidence_score`이다.
- MVP 모델 전략은 Lite 단일 추적이다.
- P1에서는 상시 추적은 Lite로 유지하고, 측정 캡처 구간에서만 Heavy를 선택적으로 사용한다.
- YOLO detector 전환은 운영 경로에 포함하지 않고, 기존 자산은 IoU 후보 선택 로직 재활용 범위로 제한한다.

### 3.2 2단계: SAM3DBody shape_params 기반 동적 바디 생성

> **[설계 변경]** 정적 바디 프리셋 12종 → SAM3DBody shape_params 동적 캐시로 전환.

- 측정치 기반으로 SAM3DBody shape_params를 계산하고 동적으로 바디 메시를 생성/캐시한다.
- `BodyShapeProfile`과 morph coefficient를 적용해 신체 메시를 생성한다.
- Level 2는 `SAM3DBody shape_params + coarse morph` 구조다.
- Level 3로 갈수록 연속적인 body parameter와 morph coefficient 정밀도가 향상된다.

### 3.3 3단계: 의류 적용 + 포즈 반영 + 실사 합성

- 의류는 body-first fitting 구조를 따른다.
- 순서: `SAM3DBody shape_params → body mesh 동적 생성 → 사이즈별 독립 GLB 로드 → PoseMapper(자체 쿼터니언 솔버) → Three.js AR 오버레이 합성`
- PoseMapper는 측정 단계가 아니라, 사용자 포즈를 바디/의류 본 회전에 반영하는 렌더링 직전 단계다.
- 최종 화면은 `실사 배경 + body 기준 위 garment 3D 오버레이 + 핏 UI`다.

### 3.4 Two-Phase Hybrid Fitting

**Two-Phase Hybrid Fitting**: Phase 1(즉시) -- 비전 측정 -> 사이즈 매칭 -> 해당 사이즈 GLB 로드. Phase 2(선택, 10-30초 후) -- SAM3DBody shape_params로 정밀 보강, 교차검증 후 사이즈 재판정. (archive §6 참조)

- Phase 1은 즉시 반응을 제공하여 UX 연속성을 확보한다.
- Phase 2는 사용자 선택(옵트인) 또는 자동 백그라운드 보강으로, 정밀도가 향상되면 사이즈를 재추천한다.

### 3.5 5단계: 핏 평가 + 세션 저장

- 실시간으로 Size Matching Algorithm 기반 추천 사이즈와 accuracy grade를 계산한다. **[설계 변경]** fit type/suitability_pct → P3 연기, Size Matching Algorithm으로 대체.
- fitting session과 측정 결과를 저장한다.

---

## 4. 측정 정책

### 4.1 측정 방법

- `silhouette_depth`: premium, P2 이후
- `silhouette_bmi`: standard, MVP/P1 우선 경로
- `keypoint`: estimate, MVP fallback
- `user_input`: MVP fallback

### 4.2 accuracy grade

- `premium`: +/-1cm, silhouette + depth
- `standard`: +/-2cm, silhouette 또는 구조화된 user input
- `estimate`: +/-5cm, keypoint only

### 4.3 Person Continuity

- P0: IoU 기반 Person Lock
- P1: 체형 특징 + 상반신 의류 색상 히스토그램 기반 ReID
- P2 이후: 얼굴 기하/임베딩은 정책 확정 후 별도 검토

---

## 5. 바디 가상화 로드맵

### 5.1 Level 2

> **[설계 변경]** body preset 12종 → SAM3DBody shape_params 동적 캐시. FitType → Per-size 독립 GLB(S~3XL).

- 1차 목표
- 11개 신체 치수 + `BodyShapeProfile` 기반
- SAM3DBody shape_params 동적 바디 생성 + 사이즈별 독립 GLB(S~3XL) 로드
- 목표는 실시간 영상에서 높은 시각적 설득력을 갖는 피팅 경험

### 5.2 Level 3

- Level 2의 비보장 범위를 줄이는 확장 단계
- depth-derived body parameter, compositing, 조명, garment refinement를 순차적으로 고도화

### 5.3 Level 3 우선순위

1. `occlusion / compositing`
2. `lighting / contact shadow`
3. `body refinement`
4. `garment deformation refinement`

이유:
- near-photoreal 인상은 먼저 합성 티 제거에서 결정된다.
- 그 다음 몸 실루엣 정합이 중요하다.
- 의류 거동 고도화는 그 이후 추가 품질 향상 단계다.

---

## 6. preset 전략

### 6.1 SAM3DBody shape_params 기반 동적 바디 생성

> **[설계 변경]** 정적 바디 프리셋 12종 taxonomy → SAM3DBody shape_params 동적 캐시로 전환.
> 고정 anchor가 불필요해지며, shape_params로 연속적인 체형 표현이 가능하다.

- 기본 구조: 측정치 + BodyShapeProfile → SAM3DBody shape_params 계산 → 동적 바디 메시 생성/캐시
- posture와 extreme 체형도 shape_params 연속 공간에서 표현 가능

### 6.2 ~~초기 preset 세트~~ (설계 변경으로 폐기)

> **[설계 변경]** 정적 preset 12종 제작 계획은 SAM3DBody shape_params 동적 캐시로 대체되어 폐기됨.
> shape_params는 측정치에서 실시간 계산되므로 사전 제작 anchor가 불필요하다.

### 6.3 shape_params의 장기 역할

- Level 2에서는 측정치 기반 shape_params 계산으로 바디 메시 생성
- Level 3로 갈수록 shape_params 정밀도 향상과 morph coefficient 연동으로 개인화 강화

---

## 7. 검증 단계

### 7.1 Stage A: 상의 단독

- 우선 의류:
  - 남성 반팔 티셔츠
  - 남성 맨투맨/후드
  - 남성 캐주얼 셔츠
  - 여성 캐주얼 티셔츠
  - 여성 캐주얼 셔츠/맨투맨
- 목적:
  - body morph, preset, garment adjustment, PoseMapper 정합 문제를 먼저 제거
- 데스크톱 합격 기준 요약:
  - 평균 FPS >= 50
  - P95 FPS >= 45
  - 정지 지터 <= 5px @ 720p
  - 어깨/목/밑단 정합 <= 2cm equivalent
  - 관통 < 2% frames
  - 내부 사실성 평가 평균 >= 4.0/5

### 7.2 Stage B: 상의+하의 동시

- 우선 조합:
  - 남성 티셔츠 + 스트레이트 팬츠
  - 남성 맨투맨/후드 + 조거/와이드 팬츠
  - 남성 셔츠 + 슬랙스/데님
  - 여성 티셔츠 + 스트레이트 팬츠
  - 여성 맨투맨/셔츠 + 캐주얼 팬츠
- 목적:
  - waist/hip 정합, 상하의 경계, 골반/인심, 2벌 동시 성능 검증
- 데스크톱 합격 기준 요약:
  - 평균 FPS >= 45
  - P95 FPS >= 40
  - 허리선/밑단 정합 <= 3cm equivalent
  - 하의 길이/인심 정합 <= 4cm equivalent
  - 상하의 간섭/관통 < 3% frames
  - 내부 사실성 평가 평균 >= 3.8/5

---

## 8. 협업 경계

### 8.1 임베디드 비전

- 책임 범위: `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement/BodyShapeProfile 산출`

### 8.2 데이터

- 책임 범위: SAM3DBody shape_params 설계, BodyMorphResult, morph coefficient 설계. **[설계 변경]** preset taxonomy/PresetSelector → SAM3DBody shape_params 동적 캐시

### 8.3 백엔드

- 책임 범위: fitting session, preset/garment metadata API, `asset_status`/`image_fit_status`/`try_on_support` 전달, 저장/오케스트레이션

### 8.4 공동 계약

- `BodyMeasurement`
- `BodyShapeProfile`
- ~~`PresetSelectorOutput`~~ **[설계 변경]** 제거 — SAM3DBody shape_params 동적 캐시로 대체
- `BodyMorphResult`
- `GarmentAdjustmentInput`

---

## 9. 핵심 비범위

- 모든 기기에서 동일한 near-photoreal 보장
- 디지털 트윈 수준의 완전 body reconstruction
- 런타임 cloth physics 기반 범용 드레이프
- 완전한 self-occlusion
- coat/dress/skirt 중심 초기 검증

---

## 10. 한 줄 기준

이 MVP는 `고사양 데스크톱의 캐주얼 상의/상하의 범위에서 거의 실사급에 근접한 라이브 피팅`을 우선 달성하고, 모바일은 `설득력 있는 실시간 피팅 + graceful fallback`을 제공하는 방향으로 확정한다.
graceful fallback에는 카탈로그 폴백과, `image_fit_status='available'`인 상품의 2D 보조 시착 진입점이 포함된다.
