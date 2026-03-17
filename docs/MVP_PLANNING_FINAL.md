# MVP 기획 확정본

> 문서 목적: 현재까지 확정된 핵심 기획 결정을 한 곳에 압축 정리한 운영 기준 문서
> 기준 일자: 2026-03-11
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

### 3.2 2단계: preset 선택 + body morph

- 측정치 기반으로 가장 가까운 body preset을 선택한다.
- preset 위에 `BodyShapeProfile`과 morph coefficient를 적용해 신체 메시를 coarse morph한다.
- Level 2는 `preset + coarse morph` 구조다.
- Level 3로 갈수록 preset 비중은 줄고, 연속적인 body parameter와 morph coefficient 비중이 커진다.

### 3.3 3단계: 의류 적용 + 포즈 반영 + 실사 합성

- 의류는 body-first fitting 구조를 따른다.
- 순서: `body preset 선택 -> body mesh coarse morph -> garment adjustment -> PoseMapper -> Three.js 합성`
- PoseMapper는 측정 단계가 아니라, 사용자 포즈를 바디/의류 본 회전에 반영하는 렌더링 직전 단계다.
- 최종 화면은 `실사 배경 + body 기준 위 garment 3D 오버레이 + 핏 UI`다.

### 3.4 4단계: 핏 평가 + 세션 저장

- 실시간으로 fit type, suitability, accuracy grade를 계산한다.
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

- 1차 목표
- 11개 신체 치수 + `BodyShapeProfile` 기반
- body preset 선택 + body mesh coarse morph + garment adjustment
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

### 6.1 Level 2 taxonomy

- 기본 구조: `base_gender(2: female/male) x size_band x upper_body_silhouette x torso_or_pelvis_profile`
- posture와 extreme 체형은 taxonomy 확장보다 residual morph로 우선 처리한다.

### 6.2 초기 preset 세트

- 초기 권장 수량: `female 6 + male 6 = 총 12개`
- 목적: 전체 조합 완성이 아니라 대표 body anchor 우선 확보
- 각 성별 6개 구성 원칙:
  - 기준형 1
  - 소형/대형 extreme 2
  - 상체형/몸통형 차이 2
  - 중간 메움 1
- 실행 원칙:
  - 구현 착수는 `기준형 2 + extreme 2 = 최소 4개 anchor`만으로 먼저 진행 가능
  - Stage A 검증 종료 전까지는 대표 12개 anchor를 자산 트랙에서 병렬 제작한다
  - Launch 콘텐츠 고정 시점에는 12개 anchor가 모두 준비되어 있어야 하며, 미완료 시 Launch 범위를 4개 anchor 기반 파일럿으로 축소하지 않고 Launch 일정을 재조정한다

### 6.3 preset의 장기 역할

- Level 2와 초기 Level 3에서는 초기화 키로 사용
- 장기적으로는 preset 의존도를 줄이고 morph coefficient 중심 구조로 이동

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

- 책임 범위: preset taxonomy, PresetSelector, BodyMorphResult, morph coefficient 설계

### 8.3 백엔드

- 책임 범위: fitting session, preset/garment metadata API, `asset_status`/`image_fit_status`/`try_on_support` 전달, 저장/오케스트레이션

### 8.4 공동 계약

- `BodyMeasurement`
- `BodyShapeProfile`
- `PresetSelectorOutput`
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
