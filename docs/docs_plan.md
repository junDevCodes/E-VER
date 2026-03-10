# 기획서 검토 보고서 (비전 개발자 관점)

> 검토일: 2026-03-10
> 검토자: 시니어 비전 개발자
> 검토 대상: `docs/planning/` (4문서) + `docs/design/` (6문서)
> 교차 참조: `contract_api/service.py`, `contract_api/contracts.py`, `frontend/src/ar/BodyMeasurer.ts`

---

## 이슈 검토 규칙

> **모든 이슈를 검토할 때 아래 절차를 반드시 따른다.**
>
> 1. **이슈 설명**: 무엇이 문제인지, 어떤 문서/코드 간 불일치가 있는지 구체적으로 설명한다.
> 2. **해결책 상세 검토**: 제안된 해결책에 대해 실제 코드/문서를 대조하여 타당성을 검토하고, 수정 범위·영향·리스크를 분석한 뒤 최종 수정 방향을 합의한다.
> 3. **수정 실행**: 합의된 방향대로 문서/코드를 수정한다.
> 4. **검증**: 수정 후 관련 문서/코드 간 정합성을 재확인한다.
>
> ### 기획 문서 검토 원칙
>
> **이 문서들은 기획본이며, 현재 구현과 다르거나 아직 구현되지 않은 부분이 존재할 수 있다.**
> 불일치가 발견될 때 단순히 "구현 기준으로 문서를 맞추는 것"이 아니라, **기술적·서비스적 가치가 더 높고 실현 가능한 방안을 채택**한다.
>
> - **기획이 구현보다 나은 경우**: 기획을 유지하고, 구현 로드맵(P0/P1/P2)에 반영한다.
> - **구현이 기획보다 나은 경우**: 기획을 구현 기준으로 수정한다.
> - **둘 다 부족한 경우**: 더 나은 대안을 제시하고 기획에 반영한다.
> - 어떤 경우든, **현재 구현 상태**(완료/미구현)와 **목표 상태**(MVP/P1/P2)를 명확히 구분 표기한다.

---

## 검토 순서

1. REQUIREMENTS_SPECIFICATION.md (기획 기반)
2. FINAL_PLANNING_DOCUMENT.md (기획 통합)
3. TECH_STACK_AND_ARCHITECTURE.md (기술 스택)
4. BUSINESS_PLANNING_DOCUMENT.md (사업 기획)
5. AR_BODY_TRACKING.md (핵심 비전 설계)
6. ASSET_PIPELINE.md (3D 에셋 파이프라인)
7. CLOTH_SIMULATION.md (의류 시뮬레이션)
8. WEBAR_ARCHITECTURE.md (시스템 아키텍처)
9. API_SPECIFICATION.md (API 명세)
10. ERD.md (DB 스키마)

---

## 문서 간 공통 이슈 (Cross-cutting)

### [CC-01] CRITICAL — accuracy_grade 수치 불일치

| 문서 | premium | standard | estimate |
|------|---------|----------|----------|
| **REQUIREMENTS_SPECIFICATION.md** | **±2cm** | **±4cm** | **±6cm** |
| FINAL_PLANNING_DOCUMENT.md | ±1cm | ±2cm | ±5cm |
| AR_BODY_TRACKING.md | ±1cm | ±2cm | ±5cm |
| TECH_STACK_AND_ARCHITECTURE.md | ±1cm | ±2cm | ±5cm |
| API_SPECIFICATION.md | ±1cm | ±2cm | ±5cm |
| contracts.py (코드) | ±1cm | ±2cm | ±5cm |

- **SRS(REQUIREMENTS_SPECIFICATION.md)만 수치가 다름** — 나머지 문서 + 구현 코드 모두 ±1/±2/±5 사용
- **판정**: SRS 수치가 잘못됨, 코드 기준(±1/±2/±5)으로 SRS 수정 필요
- contracts.py (line 440-442):
  - premium: 핵심 ±1.0cm, 둘레 ±2.0cm
  - standard: 핵심 ±2.0cm, 둘레 ±3.5cm
  - estimate: 핵심 ±5.0cm, 둘레 ±8.0cm

### [CC-02] CRITICAL — premium grade 도달 불가 (구현 Gap)

- **기획서**: Path1 (silhouette + Depth Anything V2) → premium(±1cm)
- **현 구현** (BodyMeasurer.ts line 336-342):
  ```typescript
  if (scaleSource === 'user_input' && usingSilhouette) grade = 'standard';
  else if (scaleSource === 'user_input' || scaleSource === 'world_landmark') grade = 'standard';
  else grade = 'estimate';
  ```
- premium을 반환하는 코드 경로가 **존재하지 않음**
- **근본 원인**: Depth Anything V2가 BodyMeasurer에 통합되지 않음
- depth_meta 필드가 contracts.py에 정의되어 있으나 BodyMeasurer.ts에서 미사용
- **제안**: depth 모델 통합 전까지 premium grade를 API/문서에서 "P2 예정" 표기하거나, user_input + silhouette 조합을 premium으로 잠정 승격

### [CC-03] MEDIUM — 측정 항목 기획서 vs 구현 불일치

| 항목 | 기획서 (FR-001-09) | BodyMeasurer.ts | 비고 |
|------|-------------------|-----------------|------|
| shoulder_width | O | O | |
| chest_circumference | O | O (silhouette only) | |
| waist_circumference | O | O | |
| hip_circumference | O | O (silhouette only) | |
| height | O | O | |
| arm_length_left | O (좌우 분리) | X (평균만) | 구현이 평균 반환 |
| arm_length_right | O (좌우 분리) | X (평균만) | 구현이 평균 반환 |
| inseam_left | O (좌우 분리) | X (평균만) | 구현이 평균 반환 |
| inseam_right | O (좌우 분리) | X (평균만) | 구현이 평균 반환 |
| torso_length | O | O | |
| **neck_to_hip** | **O** | **X (미구현)** | 기획서 정의 항목 누락 |
| **leg_length** | **X** | **O (추가 구현)** | 기획서에 없는 항목 |

- **제안**: 좌우 분리는 데이터가 이미 있으므로 간단히 추가 가능. neck_to_hip은 shoulder mid → hip mid로 계산 가능 (torso와 유사). leg_length를 기획서에 추가 반영할지 결정 필요.

### [CC-04] MEDIUM — superellipse vs ellipse 모델 불일치

- SRS FR-001-09: "super-ellipse 모델" 명시
- 실제 구현: Ramanujan II 타원(ellipse) 근사 (`ellipsePerimeter()`)
- superellipse는 `(x/a)^n + (y/b)^n = 1` 형태로 n 파라미터 필요
- 현 구현은 n=2 (일반 타원)으로 충분히 실용적
- **제안**: SRS를 "ellipse (Ramanujan II approximation)"으로 수정하거나, BMI-based n 파라미터 도입 여부 결정

---

## 문서별 상세 이슈

---

### 1. REQUIREMENTS_SPECIFICATION.md (`docs/planning/`) — 상세 점검 완료

> 교차 참조 파일: `BodyTracker.ts`, `PersonTracker.ts`, `BodyMeasurer.ts`, `QualityGate.ts`, `contracts.py`, `service.py`

#### [SRS-01] CRITICAL — accuracy_grade 수치 (→ CC-01 참조)
- **위치**: FR-001-09 line 59 — "premium(±2cm), standard(±4cm), estimate(±6cm)"
- 코드(contracts.py:440-442) 및 다른 9개 문서 모두 ±1/±2/±5
- **수정 필요**: `premium(±2cm)` → `premium(±1cm)`, `standard(±4cm)` → `standard(±2cm)`, `estimate(±6cm)` → `estimate(±5cm)`

#### [SRS-02] CRITICAL — FR-001-09 측정 파이프라인 6단계 vs 구현 Gap

FR-001-09에 정의된 6단계 파이프라인을 구현 코드와 대조:

| 단계 | SRS 명세 | 구현 상태 | 파일 | 비고 |
|------|---------|----------|------|------|
| (1) | 정면 실루엣(팔 클리핑) → 너비 | **✅ 구현됨** | `PersonTracker.ts` | arm polyline 클리핑, band scan |
| (2) | 측면 실루엣(3D 회전검증 85°~95°) → 깊이 프로필 | **❌ 미구현** | 없음 | 측면 촬영 자체가 현재 미지원 |
| (3) | 초타원(Superellipse) 둘레 산출 | **⚠️ 부분** | `BodyMeasurer.ts:128-137` | ellipse(Ramanujan II) 사용, superellipse 아님 |
| (4) | 키포인트-실루엣 교차검증, 의류 두께 보정(adaptive fusion) | **❌ 미구현** | 없음 | keypoint vs silhouette 차이 비교 로직 없음 |
| (5) | BMI 기반 ANSUR 회귀 교차검증 | **⚠️ 부분** | `BodyMeasurer.ts:106-122` | ANSUR 회귀 아닌 BMI 보간(lerpBmiFactor) |
| (6) | 측면 실루엣 해부학적 특징점(대전자/C7) 길이 보정 | **❌ 미구현** | 없음 | 측면 실루엣 미지원이므로 불가 |

- **핵심 Gap**: 6단계 중 3단계 미구현(2,4,6), 2단계 부분 구현(3,5)
- (2)번 측면 실루엣: contract_api에서도 `alignment_side`가 정의되어 있으나, BodyMeasurer.ts에 side view 처리 로직 없음
- (4)번 adaptive fusion: 기획 의도(오버핏 의류 착용 시 보정)는 좋으나, 구현 난이도 높음
- **제안**:
  - SRS의 파이프라인을 "현재 구현" vs "향후 구현"으로 단계 구분
  - (3) superellipse → ellipse (Ramanujan II)로 용어 수정
  - (5) ANSUR regression → BMI continuous interpolation으로 수정
  - (2)(4)(6)은 P2 로드맵으로 이동

#### [SRS-03] MEDIUM — FR-001-09 측면 검증 3중 앙상블 미구현

- SRS: "World Landmark 3D 어깨/힙 회전각 + visibility 비대칭 + nose-ear 기하 3중 앙상블로 진짜 측면(85°~95°)만 허용"
- 구현 상태: 측면 감지 로직 자체 미구현
- contracts.py에 `alignment_side` 필드가 존재하지만, BodyMeasurer.ts에서 사용하지 않음
- **제안**: P2로 분류하되, 구현 시 3중 앙상블 중 World Landmark 회전각(z-axis rotation of shoulder vector)이 가장 신뢰도 높음 → 이것만 우선 구현 권장

#### [SRS-04] MEDIUM — FR-001-04/05 2-Tier 모델 전략 vs 구현

- SRS: "상시 Lite → 측정 캡처 시 Heavy 전환"
- **현 구현** (BodyTracker.ts:9-10):
  ```
  POSE_MODEL_URL = '.../pose_landmarker_lite/...'
  ```
  - Lite 모델만 하드코딩, Heavy 전환 로직 없음
  - `config.modelAssetPath`로 외부 주입 가능하나, 런타임 전환 미구현
- **영향**: 측정 정확도가 Lite 모델 기준으로 제한됨. Heavy 모델은 랜드마크 정밀도 ~15% 향상
- **제안**:
  - 현재 Lite 사용이 실용적 (성능 우선)
  - Heavy 전환은 캡처 시점에만 필요 → 구현 시 별도 `PoseLandmarker` 인스턴스를 백그라운드 프리로드 후 교체 (측정 트리거 시)
  - SRS에 "MVP에서는 Lite 단일 모델, P1에서 2-tier 전환" 명시 권장

#### [SRS-05] MEDIUM — FR-001-12 ReID 4-Tier 상세도

- SRS 4-Tier 정의는 매우 상세하고 잘 설계됨
- 현 구현 상태: **Tier 0만 부분 구현** (PersonTracker.ts에 IoU Lock 없음 — 실루엣 추출만)
  - PersonTracker.ts는 "실루엣 너비 추출 + 팔 클리핑" 전문이며, Person Lock(IoU)은 미구현
  - IoU Lock 구현 위치가 지정되지 않음
- Tier 1(HSV 히스토그램): 추가 모델 불필요, 세그멘테이션 마스크 ROI에서 계산 가능 → 구현 가능
- Tier 2/3: P2 이후로 합리적
- **제안**:
  - PersonTracker.ts에 IoU Lock 로직 추가 또는 별도 파일(`PersonLock.ts`) 분리
  - SRS와 AR_BODY_TRACKING.md 간 용어 통일 (4-Tier 기준)

#### [SRS-06] MEDIUM — FR-001-09 의류 두께 자동 보정 현실성

- SRS: "키포인트(의류 무관) vs 실루엣(의류 포함) 차이로 의류 두께를 추정하여 자동 보정"
- 비전 관점 분석:
  - 키포인트: 관절 중심(의류 무관) → 실제 신체 너비에 근접
  - 실루엣: 체표면 포함 의류 → 의류 두께 포함
  - 차이 = 의류 두께 추정 → 이론적으로 합리적
- **실제 문제**:
  - 키포인트 어깨 너비: 좌/우 어깨 관절 간 거리 (11-12번) → 이미 신체 내부
  - 실루엣 어깨 너비: 의류 포함 체표면 → 더 넓음
  - 차이가 "의류 두께"라기보다 "관절 중심 vs 체표면 경계" 차이
  - 오버핏/슬림핏에 따라 차이 변동이 큼
- **제안**: adaptive fusion 대신 "오버핏 경고 + 사용자 안내"가 더 실용적. SRS를 "P2 연구 과제"로 조정

#### [SRS-07] LOW — FR-001-14/15 역광 감지

- luma ratio 0.4/0.6 임계값: 합리적 수치
- 현 구현: contracts.py에 `luma_min: 60.0, luma_max: 200.0` 절대값 기반 → SRS의 ratio 기반과 다른 접근
- **차이**: SRS는 얼굴 ROI luma / 배경 luma "비율", 구현은 절대 luma 값
- 비율 기반이 더 환경 적응적이므로 SRS 방식이 우수
- **제안**: MVP에서는 절대값(구현)으로 충분, P1에서 ratio 방식으로 개선

#### [SRS-08] LOW — FR-001-08 Depth Anything V2 "실패 시 자동 비활성화"

- SRS: "실패 시 자동 비활성화" → graceful degradation
- QualityGate.ts(line 27-31): `GRADE_THRESHOLDS`에서 depth 미사용 시 estimate 등급
- BodyMeasurer.ts: depth 입력 자체를 받지 않으므로 "비활성화"가 기본 상태
- **제안**: depth 통합 시 try-catch + fallback 로직 필요. SRS 방향은 올바름

#### [SRS-09] LOW — QualityGate.ts standard grade 판정 오류

- QualityGate.ts(line 45-49): standard 판정 조건에 `input.depthAvailable` 필수
  ```typescript
  } else if (
    input.poseConfidence >= GRADE_THRESHOLDS.standard.minConfidence &&
    input.depthAvailable
  ) {
    grade = 'standard';
  }
  ```
- **문제**: depth 없이는 standard 도달 불가 → `user_input + silhouette`가 standard인 BodyMeasurer.ts와 불일치
- BodyMeasurer.ts: `user_input` → standard (depth 없이도)
- **제안**: QualityGate의 standard 조건을 `depthAvailable || silhouetteAvailable`로 수정하거나, BodyMeasurer의 grade 판정과 통합

#### [SRS-10] MEDIUM — NFR-001-13/14 Depth 성능 수치 vs TECH_STACK 불일치

| 문서 | WebGPU (desktop) | WebGL (desktop) | WebGL (mobile) |
|------|-----------------|-----------------|----------------|
| **SRS** (NFR-001-13/14) | **< 40ms** | **< 100ms** | **< 200ms** |
| TECH_STACK | ~15ms | ~40ms | - |

- SRS가 더 보수적(현실적), TECH_STACK이 과도하게 낙관적
- Python baseline 실측: WASM ~8.9초 (이건 초기화 포함이므로 추론만은 다름)
- **제안**: TECH_STACK 수치를 SRS 기준으로 보수적으로 수정

#### [SRS-11] LOW — FR-002-03 주름 표현 단계적 폴백

- SRS: "프리베이크 방식 우선, 불가 시 관절 구동 주름맵 + strain 기반 절차적 주름"
- CLOTH_SIMULATION.md: P0(SkinnedMesh) → P1(Normal Map) → P2(VAT) 계층과 일치
- SRS의 "6~100장 연속 스펙트럼" 표현이 CLOTH_SIMULATION.md보다 더 유연한 정의
- **제안**: 이슈 없음, 잘 정의됨

#### [SRS-12] LOW — FR-002-11 조명 P0 고정값

- SRS: AmbientLight(0.6) + DirectionalLight(0.4, 상단 45°)
- "카메라 auto-exposure로 절대 밝기 추정이 불가" — 정확한 비전 관점 판단
- 방향 추정이 강도보다 안정적이라는 설계 판단도 올바름
- **제안**: 이슈 없음, 비전 관점에서 합리적

---

### 2. FINAL_PLANNING_DOCUMENT.md (`docs/planning/`) — 상세 점검 완료

> 교차 참조: SRS, BodyTracker.ts, PoseMapper.ts, BodyMeasurer.ts, PersonTracker.ts, ERD.md

#### [FPD-01] OK — accuracy_grade 수치
- line 838/867/1340: ±1/±2/±5 — 코드와 일치, 문제 없음

#### [FPD-02] CRITICAL — Section 8.1 AR 파이프라인 도식에 PersonTracker 누락

- **위치**: line 648-685 (파이프라인 5단계 도식)
- 현재 흐름: `MediaPipe → 1-Euro Filter → Body Measurer → Fit Evaluation → PoseMapper → Three.js`
- **문제점 2가지**:
  1. **PersonTracker 단계 누락**: MediaPipe 출력 → PersonTracker(IoU Lock + 실루엣 추출 + 팔 클리핑) → Body Measurer 순서여야 함. 현재 PersonTracker.ts가 실루엣 너비를 추출하며 이것이 Body Measurer의 핵심 입력
  2. **PoseMapper 순서 오류**: 도식에서 PoseMapper가 Fit Evaluation 이후에 위치하지만, 실제로는 MediaPipe 출력을 직접 소비하여 PoseMapper → Three.js 렌더링(30-60Hz)과 Body Measurer → Fit Evaluation(1Hz)은 **병렬 경로**
- **수정 제안 (도식)**:
  ```
  MediaPipe Pose Landmarker
    │
    ├──▶ [1-Euro Filter] → [PoseMapper] → [Three.js 렌더링]  (30-60Hz 실시간 경로)
    │
    └──▶ [PersonTracker] → [Body Measurer] → [Fit Evaluation] → [UI 오버레이]  (1Hz 측정 경로)
  ```

#### [FPD-03] CRITICAL — Section 8.1 프레임 버짓에서 측정 경로와 렌더링 경로 미분리

- **위치**: line 733-746
- 현재 버짓이 모든 단계를 직렬로 나열 (총 < 20ms)
- **문제**: 측정(Body Measurer + Fit Evaluation)은 매 프레임 실행하지 않음 (1Hz ≈ 60프레임당 1회)
- 렌더링 경로(카메라 캡처 + MediaPipe + 1-Euro + PoseMapper + 본 업데이트 + 렌더)만 매 프레임 실행
- **제안**: "실시간 경로(rAF)" vs "측정 경로(1Hz)" 분리 표기

#### [FPD-04] MEDIUM — Section 8.1 모델 선택표 vs 구현 불일치

- **위치**: line 688-697
- 문서: "데스크톱: Heavy (정확도 우선), 모바일: Full"
- **구현** (BodyTracker.ts:10): `pose_landmarker_lite` 하드코딩
- Heavy/Full/Lite 런타임 전환 로직 없음
- 폴백 조건 "FPS < 25 지속 3초 → 다운그레이드" 미구현
- **제안**: 현 구현 상태(Lite 단일)를 반영하여 문서 수정하거나, 2-tier 전환 구현 계획 명시

#### [FPD-05] MEDIUM — Section 7.1 시스템 아키텍처 도식 불완전

- **위치**: line 544-586
- 도식에서 `MediaPipe → PoseMapper → Three.js` 직렬 표현
- **누락**: PersonTracker, QualityGate, BodyMeasurer가 별도 박스 없음
- Depth Anything V2 → Body Measurer 연결은 있으나, MediaPipe segmentation mask → PersonTracker → Body Measurer 경로 없음
- Cloth Simulation Layer 박스가 데이터 흐름과 연결되지 않고 독립적으로 존재
- **제안**: Section 8.1의 파이프라인과 정합성 맞추기 (PersonTracker 추가, 병렬 경로 표현)

#### [FPD-06] MEDIUM — Section 8.7 Depth 성능 수치 3문서 간 불일치

| 항목 | FINAL_PLANNING | SRS (NFR-001-13/14) | TECH_STACK |
|------|---------------|---------------------|------------|
| WebGPU desktop | **~15ms** | < 40ms | ~15ms |
| WebGL desktop | **~25ms** | < 100ms | ~40ms |
| WebGL mobile | **~40ms** | < 200ms | — |

- FINAL_PLANNING이 가장 낙관적, SRS가 가장 보수적
- **비전 관점**: SRS의 보수적 수치가 가장 현실적
- 현 baseline 실측: ONNX WASM 초기화 ~8.9초, 추론 단독 수백ms
- **제안**: SRS 수치를 기준으로 FINAL_PLANNING과 TECH_STACK 수정

#### [FPD-07] MEDIUM — Section 8.7 Focal Length 취득 순서의 기술적 오류

- **위치**: line 1139-1143
- "`MediaStreamTrack.getCapabilities()` (지원 시)" 로 focal length 취득 명시
- **기술적 사실**: `getCapabilities()`는 `focusDistance`(초점 거리, 피사체까지의 거리)를 반환할 수 있으나, **카메라 센서의 focal length(초점 거리 mm)는 제공하지 않음**
- 브라우저 API로 카메라 내부 파라미터(intrinsic matrix)를 얻는 표준 방법은 존재하지 않음
- 현 구현: `FALLBACK_FOCAL_PX = 903.0` 고정값 (contracts.py:421)
- **제안**: 1번 항목을 삭제하고, "브라우저 API로 focal length 취득 불가 → 기본값 폴백 + 사용자 키 입력 보정" 으로 수정

#### [FPD-08] MEDIUM — FR-002-11 조명 매칭 우선순위 SRS와 불일치

- **위치**: line 170
- FPD: "추정된 조명 방향에 맞춰 3D 의류 렌더링 조명을 매칭한다" — 우선순위 표기 없음 (P0으로 읽힘)
- SRS FR-002-11: "P0: 고정 조명 AmbientLight(0.6)+DirectionalLight(0.4). P2: 방향 추정"
- **제안**: FPD에도 SRS와 동일하게 P0=고정/P2=방향추정 명시

#### [FPD-09] MEDIUM — Section 8.2 PoseMapper 13본 — 하반신 하체 본 누락

- **위치**: line 757-772
- 매핑 테이블: leftUpperLeg, rightUpperLeg까지만 있음
- **누락**: `leftLowerLeg`, `rightLowerLeg` (무릎~발목 본)
- **영향**: 무릎 이하 본이 트래킹되지 않음 → 바지/치마의 무릎 굽힘 표현 불가
- MediaPipe 키포인트 25(왼무릎), 26(오른무릎), 27(왼발목), 28(오른발목) 데이터는 존재하므로 추가 가능
- **제안**: lowerLeg 본 매핑 추가 (25→27, 26→28 키포인트 사용) + PoseMapper.ts에도 반영 필요

#### [FPD-10] LOW — Section 8.3 VRM 프리셋 테이블에 torso_length, neck_to_hip 누락

- **위치**: line 788-801
- 프리셋 테이블 컬럼: 어깨폭, 가슴, 허리, 힙, 팔길이, 인심, 키 (7항목)
- Section 8.4 측정 항목 (line 817-829): torso_length_cm, neck_to_hip_cm 포함 (11항목)
- ERD body_presets: torso_length, neck_to_hip 컬럼 있음
- **제안**: 프리셋 테이블에 torso_length, neck_to_hip 컬럼 추가

#### [FPD-11] LOW — Section 8.5 Normal Map Animation 에셋 파이프라인 연동

- **위치**: line 949-957
- 의류 타입별 노멀맵 수(T셔츠 3장, 셔츠 4장 등)가 정의됨
- 그러나 Section 8.6 에셋 파이프라인의 Step 2(Blender 헤드리스)에 노멀맵 프리베이크 단계 없음
- Blender cloth simulation → Normal Map 베이킹 자동화 스크립트 필요
- **제안**: Step 2에 "포즈별 Normal Map 베이킹 (3~4장/의류)" 단계 추가

#### [FPD-12] LOW — Section 8.5 "P1: MVP 필수" vs SRS "P1: 단계적 폴백"

- FPD: "P0만으로는 Candy-Wrapper/주름 부재 등 품질 부족 → P1 MVP 필수"
- SRS FR-002-03: "프리베이크 방식 우선, 불가 시 절차적 주름으로 보조"
- SRS가 더 유연한 접근 (폴백 허용), FPD는 P1을 필수로 고정
- **제안**: MVP에서 P1 없이도 최소 동작 가능하도록 "P1: MVP 강력 권장, P0 단독 폴백 허용" 으로 조정

#### [FPD-13] LOW — Section 9.2 엔티티 관계 ERD v3와 불일치

- **위치**: line 1168-1183
- FPD: `garments → garment_variants → fit_evaluations`
- ERD v3: `garments → garment_sizes → garment_variants`, `garment_sizes → fit_evaluations`
- garment_sizes 테이블(정규화)이 FPD 관계도에 반영되지 않음
- **제안**: ERD v3 기준으로 관계도 업데이트

#### [FPD-14] LOW — Section 8.6 에셋 상품 이미지 촬영 가이드

- **위치**: line 1080-1091
- 촬영 가이드가 포함됨 (해상도, 배경, 조명, 구도, 다각도)
- ASSET_PIPELINE.md 디자인 문서에는 이 가이드 없음
- **판정**: FPD에 있는 것은 좋으나, ASSET_PIPELINE.md에도 동일 내용 반영 필요

#### [FPD-15] OK — 33개 키포인트 정의, 1-Euro Filter, 오클루전 처리

- Section 8.1의 키포인트 목록, 1-Euro 파라미터, visibility 기반 오클루전 처리 전략 모두 기술적으로 올바름
- visibility 3단계 (≥0.5 정상, 0.3~0.5 블렌딩, <0.3 이전값 유지) — 좋은 설계
- 이슈 없음

---

### 3. TECH_STACK_AND_ARCHITECTURE.md (`docs/planning/`) — 상세 점검 완료

> 교차 참조: BodyTracker.ts, PersonTracker.ts, PoseMapper.ts, BodyMeasurer.ts, QualityGate.ts, LightEstimator.ts, ClothSimulator.ts, kalidokit/index.ts, package.json, pyproject.toml

#### [TSA-01] MEDIUM — Section 2.2b Depth Anything V2 성능 수치 과도하게 낙관적

- **위치**: line 133-134
- 문서: "WebGPU ~15ms / WebGL ~40ms (desktop)", "WebGL ~50-80ms (mobile)"
- **비전 관점**: 100MB ONNX 모델 추론에 이 수치는 이상적 환경 기준
  - Python baseline 실측: WASM 초기화 ~8.9초, 추론 단독 수십~수백ms
  - ONNX Runtime Web WebGL은 GPU 가속이 있으나, 텐서 전송 오버헤드 + 셰이더 컴파일 비용 미반영
  - WebGPU 15ms는 최신 GPU + 최적 드라이버에서만 달성 가능
  - SRS(NFR-001-13/14)의 보수적 수치(`<40ms WebGPU, <100ms WebGL, <200ms mobile`)가 더 현실적
- **3문서 비교**:

| 항목 | TSA (본 문서) | FPD | SRS |
|------|-------------|-----|-----|
| WebGPU desktop | ~15ms | ~15ms | < 40ms |
| WebGL desktop | ~40ms | ~25ms | < 100ms |
| WebGL mobile | ~50-80ms | ~40ms | < 200ms |

- **제안**: SRS 수치를 상한 기준으로 통일. 실측 벤치마크 수행 후 업데이트

#### [TSA-02] MEDIUM — Section 2.2 제목 "Heavy" 모델 vs 구현 Lite 모델 불일치

- **위치**: line 59 — 섹션 제목: "Body Tracking: MediaPipe Pose Landmarker (**Heavy**)"
- **현 구현** (BodyTracker.ts:9-10):
  ```
  POSE_MODEL_URL = '.../pose_landmarker_lite/...'
  ```
  - Lite 모델 하드코딩, Heavy/Full 전환 로직 없음
  - `config.modelAssetPath`로 외부 주입 가능하나, 런타임 전환 미구현
- FPS 테이블(line 63)도 Heavy 기준으로 작성됨 — Lite 기준 FPS와 다름
- v2 Task API에는 `pose_landmarker_lite.task`, `pose_landmarker_full.task`, `pose_landmarker_heavy.task` 세 모델 존재 (명칭은 올바름)
- **제안**:
  - 제목을 "MediaPipe Pose Landmarker (Lite, MVP)" 또는 "Heavy, 현 MVP: Lite"로 수정
  - FPS 테이블에 Lite 행 추가 (Lite 모바일 30-60fps / 데스크톱 60fps)
  - 2-tier 전환(Heavy↔Lite) 미구현 사실 명시

#### [TSA-03] MEDIUM — Section 2.2b Depth Tier 2-3 MVP 비현실적

- **위치**: line 148-159
- Tier 0(비활성) → Tier 1(1Hz) → Tier 2(5Hz) → Tier 3(5Hz + 캘리브레이션)
- **비전 관점**:
  - Tier 2(5Hz = 200ms/frame): depth 추론 50-200ms + pose 추론 8-30ms + 렌더링 4-15ms → **프레임 예산 초과**
  - Tier 3에 "focal length 확보" 조건 포함 → 브라우저 API로 focal length 취득 불가 (→ FPD-07)
  - 현 구현: DepthSensor/DepthScheduler 파일 **존재하지 않음** (`frontend/src/ar/DepthSensor*` 검색 결과 없음)
- **제안**:
  - Tier 0-1만 MVP 스코프로 명시
  - Tier 2-3은 "WebGPU 성숙 + 모바일 GPU 성능 향상 후" 조건 추가
  - Tier 3의 "focal length 확보" 조건 삭제 또는 "사용자 수동 입력" 으로 수정

#### [TSA-04] MEDIUM — Section 2.5 Rapier.js: 설치됨 but 미사용, 번들 크기 낭비

- **위치**: line 221-237
- 문서: "충돌 감지(의류-바디 관통 방지) + 강체 물리(액세서리) 용도"
- **구현 현황**:
  - `package.json`: `@react-three/rapier: ^1.5.0` **설치 완료**
  - `ClothSimulator.ts`: Rapier 참조하나 `throw new Error('Not implemented')` 셸 상태
  - `frontend/src/` 내 Rapier import 사용처: ClothSimulator.ts 1곳 (코멘트만)
  - 실제 import 문 없음 — 다만 node_modules에 포함되어 **번들 크기에 영향**
- Rapier.js WASM 바이너리 ~2MB — tree-shaking 불가 시 사용자 다운로드 증가
- P0(SkinnedMesh 본 바인딩)에서 물리 엔진 불필요, P3(Runtime Physics)는 scoped out
- **제안**:
  - MVP에서 `@react-three/rapier`를 devDependencies로 이동하거나 제거
  - 문서에 "P3 이후에만 필요, MVP 번들에서 제외" 명시
  - Vite build에서 Rapier가 번들에 포함되는지 확인 필요

#### [TSA-05] MEDIUM — Section 2.2 Person Continuity Stage 1-2가 P0(필수)이나 미구현

- **위치**: line 87-95
- 문서 정의:

| Stage | 기능 | 우선순위 |
|-------|------|---------|
| Stage 1 | Primary Person Lock (IoU 기반) | **P0 (필수)** |
| Stage 2 | Multi-Person Awareness (numPoses=3) | **P0 (필수)** |
| Stage 3 | Re-Identification | P1 |

- **현 구현** (PersonTracker.ts):
  - 실루엣 너비 추출 + 팔 클리핑만 구현 (325행)
  - **IoU Lock 로직 없음** — `selectLockedRoiCandidate` 포팅 안 됨 (grep 결과: 0건)
  - **numPoses=3 미구현** — BodyTracker.ts line 37: `numPoses: config?.numPoses ?? 1`
  - PersonTracker.ts에 Person Lock/Continuity 관련 코드 없음
- 문서 line 94: "재활용: webcam-baseline `selectLockedRoiCandidate` IoU 로직" → **미포팅**
- 문서 line 95: "성능: PersonTracker < 0.5ms/프레임" → 현재 실루엣 추출만 기준이므로 정확하나, IoU + Multi-Person 추가 시 비용 증가
- **제안**:
  - P0 라벨을 유지하되, "현 구현: 실루엣 추출만, IoU Lock/Multi-Person 미구현" 상태 표시
  - Stage 1(IoU Lock) 구현 시 PersonTracker.ts에 통합하거나 별도 `PersonLock.ts` 분리
  - numPoses>1 사용 시 MediaPipe 추론 비용 선형 증가 주의

#### [TSA-06] MEDIUM — Section 2.3 PoseMapper 본 목록: UpperChest vs 실제 구현 neck 불일치

- **위치**: line 167-168
- 문서: "13개 VRM Humanoid 본 매핑 (Hips, Spine, Chest, **UpperChest**, Head, ...)"
- **실제 구현** (kalidokit/index.ts PoseSolveResult, line 31-45):
  ```
  hips, spine, chest, **neck**, head, leftUpperArm, leftLowerArm, ...
  ```
- PoseMapper.ts BONE_MAP(line 35-49): `neck: 'neck'` — UpperChest 없음
- **차이**: 문서에서 "UpperChest"라 표기한 본이 실제로는 "neck"
- 비전 관점: neck 본은 nose↔shoulderMid 방향벡터로 계산 (kalidokit line 340-341) — 해부학적으로 목 회전에 해당, UpperChest와는 다른 본
- VRM 1.0 Humanoid 본 구조: `neck`과 `upperChest`는 별도 본 — 현재 `neck`만 매핑되고 `upperChest`는 미매핑
- **제안**:
  - 문서의 "UpperChest"를 "Neck"으로 수정
  - 가슴 상부 트래킹이 필요하면 upperChest 본 추가 매핑 검토 (shoulder line twist 활용 가능)

#### [TSA-07] MEDIUM — Section 2.3 LightEstimator 완전 미구현 (Tier 0 포함)

- **위치**: line 182-196
- 문서: Tier 0(Luma Gate, 매 프레임, ~0ms) ~ Tier 3(색온도 매칭)
- 문서 line 193: "구현 파일: `src/ar/LightEstimator.ts`, `src/scene/LightingSetup.tsx`"
- **실제 구현** (LightEstimator.ts:15-21):
  ```typescript
  estimate(_videoFrame: HTMLVideoElement): LightEstimate | null {
    throw new Error('Not implemented');
  }
  ```
  - **Tier 0(Luma Gate)조차 미구현** — 모든 Tier가 셸 상태
  - "재활용: webcam-baseline Luma/Blur 측정 로직" (line 194) → **미포팅**
- **제안**:
  - 현 구현 상태를 문서에 반영 ("미구현, P1 이후")
  - Tier 0(고정 조명)은 SRS FR-002-11에서 이미 P0으로 정의 → 고정값 반환으로 우선 구현 가능
  - Tier 1 이상은 P2 이후로 분류

#### [TSA-08] MEDIUM — Section 3.1/3.2 아키텍처 도식 3가지 이슈

- **위치**: line 391-472

**이슈 1: PersonTracker 누락** (→ FPD-02, WA-01과 동일 패턴)
- 도식(line 396-398): `웹캠 → MediaPipe → PoseMapper → Three.js` 직렬
- PersonTracker(실루엣 추출 + 팔 클리핑)가 MediaPipe와 BodyMeasurer 사이에 필요

**이슈 2: 렌더링 파이프라인(3.2) 직렬 나열**
- 10단계가 모두 직렬로 나열됨
- 실제 구현: PoseMapper 경로(30-60Hz)와 Measurement 경로(1Hz)는 **병렬**
- Step 5(신체 치수 계산)와 Step 7(PoseMapper)는 같은 프레임에서 실행되지 않음

**이슈 3: SDK Layer 표기**
- 도식에 `SDK Layer (@autofit/*)` 박스가 포함되어 있으나, Section 2.6c에서 "6주 일정 내 비현실적, 후속 작업" 으로 명시
- **제안**: 도식에서 SDK Layer를 점선 박스 또는 "(계획)" 표기

- **종합 수정 제안**: Section 3.2 렌더링 파이프라인을 병렬 경로로 재작성
  ```
  MediaPipe Pose Landmarker
    ├──▶ [1-Euro Filter] → [PoseMapper] → [VRM 본 업데이트] → [렌더링]  (30-60Hz)
    └──▶ [PersonTracker] → [Body Measurer] → [Fit Evaluation] → [UI]    (1Hz)
  ```

#### [TSA-09] LOW — Section 2.7 Shadcn/ui 미설치

- **위치**: line 319
- 문서: "UI 컴포넌트: Shadcn/ui"
- **실제** (package.json): `@shadcn/ui` 또는 관련 패키지 미설치 (grep 결과: 0건)
- Shadcn/ui는 npm 패키지가 아닌 CLI로 컴포넌트를 복사하는 방식이므로, `components/ui/` 디렉토리 존재 여부로 확인해야 하나 해당 디렉토리도 미존재
- **제안**: 사용 계획이 있으면 유지, 아니면 "계획" 표기

#### [TSA-10] LOW — Section 2.8 python-jose 우려 문구 불필요

- **위치**: line 332
- 문서: "python-jose는 메인테이너 활동이 감소... PyJWT로 마이그레이션한다"
- **실제** (pyproject.toml:13): `PyJWT>=2.10.0` — 이미 PyJWT 사용 중, python-jose 미사용
- 우려 사항이 이미 해결되었으나 문서에 경고성 문구가 남아 있음
- **제안**: "PyJWT 채택 완료" 로 문구 업데이트

#### [TSA-11] MEDIUM — Section 2.6b 측정 항목 11개 vs 구현 불일치 (→ CC-03 참조)

- **위치**: line 266-281
- 문서: 11개 항목 정의 (shoulder, chest, waist, hip, height, arm_left, arm_right, inseam_left, inseam_right, torso, neck_to_hip)
- **현 구현** (BodyMeasurer.ts MeasurementResult):
  - `armLengthCm` → 좌우 평균값 반환, 좌우 분리 없음
  - `inseamLengthCm` → 좌우 평균값 반환, 좌우 분리 없음
  - `legLengthCm` → 문서 11개 항목에 **없는 추가 항목**
  - `neck_to_hip_cm` → **미구현** (torso와 유사하나 별도 계산 필요)
- 정확도 등급 정의(line 281): "premium(±1cm, 실루엣+depth), standard(±2cm, 실루엣), estimate(±5cm, 키포인트)" — 코드와 일치 ✓
- **제안**:
  - arm_length_left/right, inseam_left/right 좌우 분리 (데이터 이미 계산됨, 평균만 하지 않으면 됨)
  - neck_to_hip 구현 (shoulder_mid → hip_mid 수직 거리, torso_length와 유사)
  - leg_length를 기획서 측정 항목에 추가 여부 결정

#### [TSA-12] LOW — Section 6 기술 위험 표: 완료/미완료 상태 불일치

- **위치**: line 576-586

| Risk # | 항목 | 문서 상태 | 실제 상태 |
|--------|------|----------|----------|
| 1 | Kalidokit v2 | **해결됨** ✓ | PoseMapper.ts 구현 완료 ✓ |
| 2 | VRM + 의류 SkinnedMesh | HIGH | **미구현** — 의류 SkinnedMesh 런타임 bind 코드 없음 |
| 3 | 카메라 + 3D depth mask | MEDIUM | **용어 혼동**: "세그멘테이션 마스크 → depth buffer"는 부정확. 세그멘테이션 마스크는 인물 마스크이며 depth buffer와 다름 |
| 4 | Person Lock Stage 1-3 | MEDIUM | **미구현** — IoU Lock 없음, numPoses=1 고정 |
| 5 | 조명 추정 Tier 1-3 | LOW-MED | **미구현** — LightEstimator.ts `throw Error` 셸 |
| 6 | TRELLIS.2 의류 품질 | HIGH | 미검증 |
| 7 | Normal Map + MToon | MEDIUM | 미구현 |
| 8 | 측정 로직 포팅 | LOW | **부분 완료** — CrossValidation.test.ts 70 cases 존재, BodyMeasurer.ts 포팅 완료 |

- **제안**: Risk #8을 "해결됨" 또는 "부분 완료"로 업데이트. Risk #3 설명 수정: "세그멘테이션 마스크 기반 인물-배경 분리 → 의류 클리핑/오클루전 처리"

#### [TSA-13] LOW — Section 4 브라우저 호환성: NormalMap 기재 but 미구현

- **위치**: line 476-487
- 모든 브라우저 행에 "SkinnedMesh + NormalMap" 표기
- **현 상태**: NormalMap Animation(P1) 미구현, SkinnedMesh 의류 바인딩(P0)도 미구현
- "Android Chrome 저사양: SkinnedMesh only" — 현재 모든 환경이 이 수준
- **제안**: 현 구현 수준을 별도 컬럼 또는 주석으로 표기 ("현재: 구현 전, 목표: ...")

---

### 4. BUSINESS_PLANNING_DOCUMENT.md (`docs/planning/`) — 상세 점검 완료

> 비기술 사업 기획 문서. 비전 파이프라인 세부사항 없음 (의도적). 비전 관련 수치 주장만 교차 검증.

#### [BPD-01] MEDIUM — Section 7.1 "20밀리초 이내" 처리 시간 과대 주장

- **위치**: line 258
- 문서: "전체 처리 과정이 20밀리초(0.02초) 이내에 완료되어, 초당 50~60회 화면을 갱신"
- **비전 관점**:
  - 20ms는 TECH_STACK의 데스크톱 프레임 버짓(16.67ms 60fps)보다도 여유로운 수치
  - 실제: MediaPipe Lite 추론 8-30ms + PoseMapper 1ms + Three.js 렌더링 4-15ms = 13-46ms
  - 모바일: 합계 35-50ms → 20-28fps
  - 데스크톱에서도 20ms는 Lite 모델 + 단순 씬에서만 달성 가능
- **제안**: "데스크톱에서 약 16~20밀리초, 모바일에서 약 30~50밀리초" 또는 "초당 30~60회" 표기

#### [BPD-02] LOW — Section 8.3 Rapier.js 기술 스택 목록 포함

- **위치**: line 322
- 문서: "물리 엔진: Rapier.js — 의류와 신체 간 겹침 방지 (오픈소스)"
- Rapier.js는 P3(scoped out)에서만 사용 예정 (→ TSA-04)
- 사업 기획서에 "현재 사용 중인 기술"로 표기하면 이해관계자에게 오해 유발
- **제안**: Rapier.js 행 삭제하거나 "(P3 예정)" 표기 추가

#### [BPD-03] LOW — Section 10.4 모바일 고사양 45fps 낙관적

- **위치**: line 430-431
- "Galaxy S24, iPhone 15 → 초당 45회 렌더링, 높은 품질"
- Heavy 모델 기준이면 30fps도 어려움, Lite 모델이면 달성 가능
- Section 10.1의 "신체 추적 모바일 30fps / 데스크톱 60fps"와 일관성 확인 필요
  - 10.1은 30fps, 10.4는 45fps → **같은 문서 내 불일치**
- **제안**: 10.4를 10.1 기준으로 정합 — "모바일 고사양: 초당 30~40회"

#### [BPD-04] OK — 비전 관련 기술 설명 전반

- Section 7.1 MediaPipe 33 키포인트, PoseMapper Tier B, 1-Euro Filter — 정확한 설명 ✓
- Section 5.2 11개 신체 치수 항목 — 기술 문서와 일치 ✓
- Section 9 에셋 제작 과정 — ASSET_PIPELINE.md와 일관 ✓
- Section 13.1 단일 카메라 한계, 둘레 수학적 근사값 + 신뢰도 표시 — 올바른 비전 관점 ✓
- 전반적으로 비기술 대상 문서로서 잘 작성됨

---

### 5. AR_BODY_TRACKING.md (`docs/design/`) — **핵심 비전 문서** — 상세 점검 완료

> 교차 참조: BodyTracker.ts, PersonTracker.ts, PoseMapper.ts, BodyMeasurer.ts, QualityGate.ts, LightEstimator.ts, kalidokit/index.ts, contracts.py, service.py

#### [ABT-01] CRITICAL — Section 4.3 measureBody() 3-Path grade 판정 vs 구현 불일치

- **위치**: line 834-946 (measureBody 함수 + determineGrade 함수)
- 문서 `determineGrade()` (line 939-946):
  ```typescript
  if (silhouetteWidths !== null && depthM !== null) return 'premium';   // ±1cm
  if (silhouetteWidths !== null) return 'standard';                     // ±2cm
  return 'estimate';                                                    // ±5cm
  ```
- **현 구현** (BodyMeasurer.ts line 336-342): premium 반환 경로 없음 (→ CC-02)
- **추가 이슈**:
  - BodyMeasurer.ts `MeasureInput` 인터페이스에 `depthMap` 필드 없음
  - 문서의 `measureBody()` 서명(line 834-843)에는 `depthMap`, `cameraFocalLength` 파라미터 포함
  - DepthSensor/DepthScheduler 클래스 미구현 (파일 미존재)
- **제안**: depth 통합 전까지 문서의 Path1을 "P2 구현 예정"으로 표기, MeasureInput에 optional depth 필드 추가 계획

#### [ABT-02] MEDIUM — Section 2c Person Continuity 3-Stage vs SRS 4-Tier

- **위치**: line 431-496
- 문서: Stage 1(IoU Lock) → Stage 2(Multi-Person) → Stage 3(Re-ID)
- SRS: Tier 0~3 (4단계)
- **현 구현** (PersonTracker.ts):
  - 실루엣 너비 추출 + 팔 클리핑만 구현
  - **IoU Lock 없음**, `selectPrimary()` 메서드 없음, `handleLost()` 없음
  - 문서의 PersonTracker 인터페이스(line 488-496)와 실제 PersonTracker 클래스 완전 불일치
- 문서 line 474: "재활용: app.js:1032-1050 `selectLockedRoiCandidate` IoU 로직" → **미포팅**
- **제안**: 문서 간 용어 통일, PersonTracker 역할 분리 (실루엣 추출 vs Person Lock)

#### [ABT-03] MEDIUM — Section 2d Light Estimation Tier 2-3 비현실적

- **위치**: line 500-581
- Tier 0: Luma Gate — 문서에서 "구현 완료" 표기 (line 512) → **실제 LightEstimator.ts는 `throw Error` 셸**
- Tier 1: 역광 + 방향성 감지 — "★필수" 표기이나 미구현
- Tier 2: SH L1 — 웹캠 단일 뷰에서 SH 추정은 학술적 가능이나 정확도 매우 낮음
- Tier 3: 색온도 — McCamy CCT 근사 수식 자체는 올바름, 구현 가능
- **제안**: Tier 0 "구현 완료" 표기를 삭제하고 실제 구현 상태 반영

#### [ABT-04] MEDIUM — Section 5.1 Frame Budget 21ms(50-60fps) 모바일에서 비현실적

- **위치**: line 1137-1151
- 총계 < 21ms → "목표: 50~60fps"
  - MediaPipe < 12ms (Heavy, GPU delegate) → **모바일: 20-30ms**
  - Three.js 본 업데이트 + 렌더 < 3ms → **VRM+garment: 8-15ms**
  - PersonTracker < 0.5ms → 합리적
- 모바일 총합: 35-50ms → **최대 20-28fps**
- 문서는 "Depth는 별도 저주기 작업"이라 분리한 점은 올바름
- **제안**: "데스크톱 50-60fps / 모바일 25-35fps 타겟" + 모바일 skip-frame 전략 명시

#### [ABT-05] OK — Section 6 좌표계 변환 NDC → Three.js
- 좌표 변환 정의, 미러링 처리, 깊이 보정 — 모두 기술적으로 올바름 ✓
- kalidokit/index.ts `mpToThree()` (line 206-212)와 일관 ✓

#### [ABT-06] LOW — Section 4.2.1 VRM 프리셋 선택 알고리즘 미구현
- weighted L2 distance 알고리즘 설계는 합리적
- BodyMeasurer.ts에 미포함, 별도 구현 필요
- **제안**: `ar/PresetSelector.ts` 구현 파일 지정

#### [ABT-07] MEDIUM — Section 2b DepthScheduler 비동기 패턴 + timestamp stale
- DepthSensor + DepthScheduler 클래스 설계 (line 248-426) — 전체 미구현
- "requestAnimationFrame 안에서 depth 추론하지 않는다" — 올바른 설계 판단
- **미고려 사항**: depth 결과의 시간 동기화
  - Depth 1-5Hz, Pose 30-60Hz → 최대 1초 delay 가능
  - stale depth로 premium grade 부여 시 오차 증가
- **제안**: depth 결과에 timestamp 포함, N ms 이상 오래된 경우 사용 안 하는 stale 정책

#### [ABT-08] CRITICAL — Section 3.2-3.3 본 매핑 테이블 vs 구현 본 수 불일치 (18 vs 13)

- **위치**: Section 3.2 (line 595-607), Section 3.3 (line 611-619), Section 7.2 (line 1495-1513)
- **문서 내 3가지 다른 본 수**:

| 위치 | 본 수 | 내용 |
|------|------|------|
| Section 3.1 요약 (line 43, 668) | **13** | "13개 VRM Humanoid 본 매핑" |
| Section 3.2+3.3 테이블 | **18** | Spine1, LeftHand, RightHand, LeftFoot, RightFoot 포함 |
| Section 7.2 boneMap 코드 | **17** | Spine1 제외, Hand/Foot 포함 |
| **실제 구현** (PoseSolveResult) | **13** | hips, spine, chest, neck, head, UpperArm×2, LowerArm×2, UpperLeg×2, LowerLeg×2 |

- **구현에 없는 본 (문서에만 존재)**: Spine1, LeftHand, RightHand, LeftFoot, RightFoot
- 요약(13)은 구현과 일치하지만, 상세 테이블(18)은 **5개 본이 추가**로 포함되어 있음
- Section 7.2의 `boneMap` 코드에 LeftHand/RightHand/LeftFoot/RightFoot이 포함되어 있어, 이 코드를 구현에 그대로 복사하면 **존재하지 않는 본을 참조**
- **비전 관점**: Hand/Foot 본은 의류 시착에 직접 영향 없음 (손목/발목까지면 충분). Spine1은 VRM 표준에 있으나 MediaPipe 키포인트로는 Spine과 구분 어려움
- **제안**:
  - Section 3.2-3.3 테이블에서 구현 13본과 "계획" 5본을 구분 표시
  - Section 7.2 boneMap 코드를 구현과 동기화 (13본)
  - Hand/Foot 본 추가 여부는 의류 종류(장갑, 신발)에 따라 결정

#### [ABT-09] MEDIUM — Section 3.5 PoseRigResult 출력 형식: Euler vs 구현 Quaternion

- **위치**: line 636-657
- 문서 `PoseRigResult`: `{ rotation: Euler }` (Euler 각도)
- **실제 구현** (kalidokit/index.ts `BoneRotation`): `{ x, y, z, w }` (쿼터니언)
  - PoseMapper.ts line 108: `bone.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w)`
- **차이의 의미**:
  - Euler: 직관적이지만 짐벌 락(Gimbal Lock) 문제 존재
  - Quaternion: 짐벌 락 없음, Three.js 내부에서 쿼터니언 사용 → 변환 오버헤드 없음
  - 구현의 쿼터니언 방식이 기술적으로 우수
- **제안**: Section 3.5의 PoseRigResult 인터페이스를 쿼터니언 형식으로 수정

#### [ABT-10] MEDIUM — Section 2c.4 PersonTracker 인터페이스 vs 실제 구현 완전 불일치

- **위치**: line 477-496
- 문서 정의 인터페이스:
  ```typescript
  selectPrimary(landmarks, worldLandmarks): number;
  handleLost(timestamp): void;
  getState(): PersonTrackerState;
  ```
- **실제 PersonTracker.ts 메서드**:
  ```typescript
  extractSilhouette(maskData, maskW, maskH, landmarks, videoWidth): SilhouetteWidths | null;
  setArmClipping(enabled): void;
  dispose(): void;
  ```
- 문서의 PersonTracker = Person Continuity 전체 (IoU Lock + silhouette + ReID)
- 실제 PersonTracker = 실루엣 너비 추출 전용 (Person Lock 기능 없음)
- **제안**: 역할 분리를 문서에 반영 — `PersonTracker`(실루엣) + `PersonLock`(IoU/연속 추적, 미구현)

#### [ABT-11] LOW — Section 4.3 Ramanujan 수식 라벨 오류

- **위치**: line 864
- 문서: "Ramanujan **II** 타원 둘레 근사: C ≈ π[3(a+b) - √((3a+b)(a+3b))]"
- **이 수식은 Ramanujan I** (첫 번째 근사)
- 실제 구현 (BodyMeasurer.ts `ellipsePerimeter()`): **Ramanujan II** 사용
  - `C ≈ π(a+b)(1 + 3h/(10 + √(4 − 3h)))` where `h = ((a−b)/(a+b))²`
- Ramanujan II가 더 정확 (상대 오차 < 10⁻⁵ vs Ramanujan I의 < 10⁻³)
- **제안**: 문서의 수식을 Ramanujan II 정확한 형태로 교체

#### [ABT-12] LOW — Section 4.3 focal length `getCapabilities()` 기술 오류 (→ FPD-07)

- **위치**: line 801-803
- "`MediaStreamTrack.getCapabilities()` — `focalLength` 속성이 있으면 직접 사용"
- **기술적 사실**: `getCapabilities()`는 `focusDistance` (피사체까지의 초점 거리)를 제공할 수 있으나, 카메라 센서의 **focal length (mm)** 는 제공하지 않음
- 문서 line 810: "MVP 전략: 기본값 폴백(옵션 2)을 사용" — 이 전략은 올바름
- **제안**: 옵션 1을 삭제하거나 "지원 시" 조건을 "현재 브라우저 미지원"으로 수정

#### [ABT-13] LOW — Section 2.4/5.4 초기화 코드 Heavy 모델 vs 구현 Lite

- **위치**: line 169 (`pose_landmarker_heavy.task`), line 1293 (AdaptiveTracker `'heavy'`)
- BodyTracker.ts: `pose_landmarker_lite.task` 하드코딩
- 문서의 초기화 코드와 AdaptiveTracker 폴백 로직은 미구현
- 동일 이슈 반복 (→ SRS-04, FPD-04, TSA-02)
- **제안**: 문서 코드 예시에 "현재 MVP: Lite 사용" 주석 추가

---

### 6. ASSET_PIPELINE.md (`docs/design/`) — 상세 점검 완료

> 교차 참조: GarmentLoader.ts, BodyMeshManager.ts, ClothSimulator.ts, CLOTH_SIMULATION.md, API_SPECIFICATION.md, ERD.md

#### [AP-01] MEDIUM — Material Anything: API vs ASSET_PIPELINE 정합성

- **API_SPECIFICATION.md** (Section 7, line 773): generate-3d 설명에 "TRELLIS.2 → **Material Anything 재질 생성** → RWT 리깅 → 최적화" — 필수 단계로 기재
- **ASSET_PIPELINE.md** (Section 1, line 18-19): "[선택] Material Anything으로 PBR 보정" — **선택 사항**으로 기재
- **불일치**: API는 필수, ASSET_PIPELINE은 선택
- **비전 관점**: TRELLIS.2 자체가 풀 PBR(Albedo+Normal+Roughness+Metallic)을 출력하므로, Material Anything은 PBR 품질 부족 시에만 필요 → 선택이 합리적
- **제안**: API 설명에서 "Material Anything 재질 생성" → "[선택] Material Anything PBR 보정" 으로 수정하여 ASSET_PIPELINE과 일치시킴

#### [AP-02] OK — 상품 이미지 촬영 가이드라인 (해결됨)

- 초기 점검에서 "촬영 가이드 없음"으로 기재했으나, **Section 8 (line 509-530)에 촬영 가이드 존재** 확인
- 해상도 1024×1024+, 단색 배경, 균일 조명, 화면 70% 차지, 턴테이블 8~12장 — 실용적
- TRELLIS.2 다중 이미지 입력 지원 설명도 포함됨
- **판정**: 이슈 없음, 잘 작성됨

#### [AP-03] OK — 5-Pose 검증 체크리스트

- T-pose, A-pose, 팔 굽힘 90°, 앉기, 걷기 스트라이드 — 5가지 포즈 ✓
- Section 2-3 (line 139-145): 각 포즈별 확인 기준 명시 (클리핑, 봉합선, 역전 등)
- 폴백 결정 트리(line 149-163)도 체계적
- **판정**: 이슈 없음, 잘 설계됨

#### [AP-04] LOW — Auto-rigging 폴백 트리 라이센스

- **위치**: Section 2-3 (line 120-165)
- 폴백 순서: RWT → Auto Weights → UniRig → CLO3D
- 라이센스 현황:

| 도구 | 라이센스 | 비용 | 비고 |
|------|---------|------|------|
| Robust Weight Transfer | **GPL-3.0** | 무료 | 서버 사이드 오프라인 실행 → 배포 문제 없으나 GPL 주의 |
| Blender Auto Weights | GPL-2+ | 무료 | Blender 내장 |
| UniRig | MIT | 무료 | SIGGRAPH 2025, 범용 리깅 |
| CLO3D/MD | **상업 라이센스** | 유료 | 소스 파일 필요 |

- RWT GPL-3.0: Blender 헤드리스 서버에서 실행 → 사용자에게 배포하지 않으므로 GPL 라이센스 문제 없음. 단, RWT 코드를 수정하여 재배포 시 주의
- **제안**: 각 폴백의 라이센스를 문서에 명시, CLO3D 비용 확인

#### [AP-05] MEDIUM — Section 2-2b/2-3 본 매핑 테이블: neck 본 누락

- **위치**: Section 2-2b (line 94-109)
- 문서 본 매핑 테이블: hips, spine, chest, upperArm_L/R, lowerArm_L/R, upperLeg_L/R, lowerLeg_L/R — **12개 행, neck/head 없음**
- **문제**:
  - Section 2-3 의류 타입별 필수 본 (line 167-172): 상의에 `spine, chest, leftShoulder/rightShoulder` — Shoulder 본은 테이블에 없음
  - PoseMapper.ts BONE_MAP: 13본 포함 `neck` — 의류 목둘레 리깅에 neck 본 필수
  - CLOTH_SIMULATION.md Section 2.4 고정 핀(pin bones): 상의에 `neck` 필수로 명시 — 하지만 본 매핑 테이블에 없음
- **교차 불일치**: CLOTH_SIMULATION.md와 ASSET_PIPELINE.md 모두 neck 본이 필요한데, 두 문서의 본 매핑 테이블에서 빠져 있음
- **제안**: 본 매핑 테이블에 `neck` 행 추가. head는 의류 리깅에 불필요하므로 제외 가능

#### [AP-06] LOW — Section 9 디렉토리 구조: Normal Map 에셋 경로 없음

- **위치**: Section 9 (line 558-571)
- 디렉토리 구조에 `assets/optimized/textures/` (공유 텍스처)는 있으나, CLOTH_SIMULATION.md P1에서 요구하는 **관절별 주름 Normal Map 프리셋** 저장 경로가 명시되지 않음
- CLOTH_SIMULATION.md Section 5.3: 의류 타입별 2~4장 노멀맵 프리셋 필요
- **제안**: `assets/optimized/wrinkle-maps/` 또는 의류별 GLB 내 확장(AUTOFIT_wrinkle_maps)으로 포함하는 방식 명시

#### [AP-07] OK — 바디 프리셋 12종 + ERD 정합성

- Section 6 (line 393-423): 남녀 각 6사이즈(XS~XXL) = 12종
- ERD body_presets: gender × size (XS/S/M/L/XL/XXL) UNIQUE 제약 — 일치 ✓
- VRM Humanoid 아마처 + 블렌드 셰이프(shoulder_width, waist, hip) — 올바른 설계

---

### 7. CLOTH_SIMULATION.md (`docs/design/`) — 상세 점검 완료

> 교차 참조: ClothSimulator.ts, GarmentLoader.ts, PoseMapper.ts, ASSET_PIPELINE.md, AR_BODY_TRACKING.md, package.json

#### [CS-01] OK — P0 SkinnedMesh 구현 현실성

- Three.js SkinnedMesh + VRM HumanBone 바인딩 → 기술적으로 즉시 구현 가능 ✓
- Section 2.2 (line 79-91): `bindGarmentToAvatar()` 코드 예시 — 실용적
- Section 2.3 (line 111-155): 오프라인 가중치 전이(권장) + 런타임 가중치 계산 — 올바른 설계
- Section 2.6 (line 176-239): MVP에서 regular만 제작 → 실용적 스코프 조정 ✓

#### [CS-02] MEDIUM — P1 Normal Map Animation 에셋 파이프라인 미연동

- **위치**: Section 5 (line 714-842)
- Section 5.2 (line 722-741): 관절 각도→주름 매핑 — 팔꿈치/무릎/허리 각도 구간별 A→B→C 블렌딩 — 개념적으로 올바름
- Section 5.3 (line 743-753): 의류 타입별 노멀맵 수 정의 (T셔츠 3장, 셔츠 4장 등)
- **문제**: ASSET_PIPELINE.md Step 2 (Blender 헤드리스) 자동화에 **노멀맵 베이킹 단계 없음**
  - Blender cloth sim → 관절 각도별 노멀맵 렌더링 → 의류 GLB에 포함 경로가 미정의
  - 의류 종류별 주름 패턴이 다름 → 범용 생성 어려움, 의류마다 커스텀 필요
  - Section 8.2 glTF 확장 `AUTOFIT_wrinkle_maps`는 정의되어 있으나, 이를 생성하는 파이프라인 없음
- **제안**: P1 진입 전 에셋 파이프라인에 "관절 각도별 주름 노멀맵 베이킹" 단계 추가. Blender Python 자동화 가능

#### [CS-03] LOW — P2 VAT(Vertex Animation Texture) 해상도 제약

- **위치**: Section 4.2.2 (line 586-602)
- 텍스처 레이아웃: 너비=버텍스 수(max 4096), 높이=프레임 수(max 4096)
- **현실적 시나리오**: 의류 8k-15k 버텍스 × 60fps × 2초 = 960k~1.8M → 4096×4096 = 16.7M 이내로 수용 가능
  - 다만, 8k+ 버텍스는 4096 너비 초과 → 여러 텍스처 분할 또는 LOD0 기준 3k~5k 사용
- Section 4.2.1 (line 576-584): 모션별 프레임 수 30~120 → 현실적 범위
- **제안**: "VAT는 LOD0 기준(~4096 버텍스) 메쉬에 적용" 명시 → 이미 에셋 규격 모바일 3k~8k tri 범위와 일치

#### [CS-04] LOW — glTF 커스텀 Extension 로더 호환성

- **위치**: Section 8.2 (line 1146-1188)
- 3개 커스텀 확장 정의:
  - `AUTOFIT_cloth_physics`: 재질 + 핀 + compliance 파라미터 — P3에서만 사용
  - `AUTOFIT_vat`: 시퀀스 + 텍스처 + fps 정보 — P2에서 사용
  - `AUTOFIT_wrinkle_maps`: 관절별 주름맵 배열 + 각도 범위 — P1에서 사용
- GarmentLoader.ts: DRACOLoader 사용 중 → GLTFLoaderPlugin 패턴으로 커스텀 확장 파서 추가 가능
- **MVP 영향 없음** (P0에서 커스텀 확장 미사용), P1 진입 시 `AUTOFIT_wrinkle_maps` 파서 필요
- **제안**: P1 계획에 GLTFLoader 커스텀 플러그인 구현 포함

#### [CS-05] OK — fit_type 분류 기준 문서 간 일관성

- CLOTH_SIMULATION.md Section 2.6: slim/regular/oversize 핏 타입별 메쉬+파라미터 정의 ✓
- AR_BODY_TRACKING.md `evaluateFit()`: slim(<3cm)/regular(3-8cm)/oversize(>8cm) — 일치 ✓
- ERD fit_evaluations: fit_type 없음 (suitability_pct + diff_cm으로 분류) — 저장 시 변환 필요하지만 기능적 일관 ✓

#### [CS-06] MEDIUM — Section 2.2b 본 매핑 테이블: neck 본 누락 (내부 불일치)

- **위치**: Section 2.2b (line 98-106) vs Section 2.4 (line 160-166)
- 본 매핑 테이블 (line 98-106): hips, spine, chest, upperArm×2, lowerArm×2, upperLeg×2, lowerLeg×2 — **neck 없음**
- 고정 핀 테이블 (line 160-166): 상의/아우터에 `neck` 고정 핀 명시 — **neck 필수**
- **내부 모순**: 본 매핑에 없는 `neck`을 고정 핀으로 참조
- PoseMapper.ts BONE_MAP: `neck` 포함 (13본) — 본 매핑 테이블에 추가 필요
- **제안**: Section 2.2b 테이블에 `neck | neck | 목, 상의 고정점` 행 추가

#### [CS-07] LOW — Section 2.5 관통 문제 해결책: Rapier.js 참조 (P3)

- **위치**: Section 2.5 (line 173)
- "관통 문제: 빠른 포즈 변경 시 의류가 바디를 관통할 수 있음 → **Rapier.js 충돌 감지로 보완**"
- Rapier.js는 Section 3 (P3, 스코프 아웃)에서만 사용
- **문제**: P0 한계 설명에서 P3 기능을 해결책으로 제시 → MVP에서 해결 불가하다는 인상 없음
- **제안**: "→ P3에서 Rapier.js로 보완 예정, **MVP에서는 미해결** (빠른 포즈 변경 제한으로 완화)" 로 수정

#### [CS-08] LOW — Section 7.3 메모리 관리: Rapier.js WASM MVP 포함

- **위치**: Section 7.3 (line 1114)
- 메모리 관리 테이블에 "Rapier.js WASM ~2MB" 포함 — MVP 리소스 예산에 함께 나열
- Rapier.js는 P3 scoped out → MVP 번들에 포함되면 2MB 낭비 (→ TSA-04 연동)
- **제안**: "(P3 예정, MVP 미포함)" 표기 추가

#### [CS-09] LOW — Section 2.2 bind() + skeleton 할당 코드 경고 모순

- **위치**: Section 2.2 (line 86-90)
- 코드 주석(line 87): "bind()는 bindMatrix를 리셋하므로, 이미 바인딩된 메쉬에는 `garmentMesh.skeleton = avatarSkeleton`으로 스켈레톤만 교체하는 것이 안전하다"
- 실제 코드(line 89-90): `garmentMesh.skeleton = avatarSkeleton; garmentMesh.bind(avatarSkeleton);` — 둘 다 호출
- **문제**: 주석에서 경고한 패턴을 바로 다음 줄에서 사용
- **제안**: 초기 바인딩이면 `bind()` 단독, 재바인딩이면 `skeleton =` 단독으로 분리. 코드 예시를 용도별로 구분

---

### 8. WEBAR_ARCHITECTURE.md (`docs/design/`) — 상세 점검 완료

> 교차 참조: 전체 frontend/src/ar/, backend/app/, BodyTracker.ts, package.json, pyproject.toml

#### [WA-01] MEDIUM — Section 2 vs Section 3-3 파이프라인 도식 내부 불일치

- **Section 2 시스템 아키텍처 (line 28-80)**: MediaPipe Pose → AR 세션 → Body Measurer → Fit Evaluation → Three.js — **PersonTracker 박스 없음**
- **Section 3-3 AR 렌더링 파이프라인 (line 147-203)**: MediaPipe → **PersonTracker (기준 사용자 선택)** → 1-Euro Filter → Body Measurer — **PersonTracker 포함 ✓**
- **판정**: Section 3-3이 전체 문서 중 가장 정확한 파이프라인 도식 (PersonTracker + 병렬 Depth + LightEstimator 1Hz 모두 포함)
- 그러나 Section 2 시스템 아키텍처 도식에서 PersonTracker가 누락되어 상위 레벨에서 오해 가능
- Section 3-3 PersonTracker 출력: `persons_detected, person_locked` — 이 필드들은 실제 PersonTracker.ts에 미구현 (실루엣 추출만)
- **제안**: Section 2 도식에 PersonTracker 박스 추가. Section 3-3의 PersonTracker 출력 필드를 현재 구현과 동기화

#### [WA-02] OK — COOP/COEP 헤더

- SharedArrayBuffer 사용을 위한 COOP/COEP 헤더 설정 명시됨 ✓
- 실제 frontend Vite 설정에서도 적용 확인
- 이슈 없음

#### [WA-03] OK — Baseline Migration Cross-Validation

- Section 10.4 (line 589-625): 3-레이어 검증 (상수 동일성 → 수치 동일성 → GT 회귀) — 잘 설계됨 ✓
- `CrossValidation.test.ts` 70 cases 구현 완료 (레이어 2 달성)
- 이슈 없음

#### [WA-04] MEDIUM — Section 3-1 기술 스택 버전 불일치

- **위치**: Section 3-1 (line 87-100)
- 문서 기재 vs 실제 설치 (package.json/pyproject.toml):

| 라이브러리 | 문서 버전 | 실제 버전 | 차이 |
|-----------|----------|----------|------|
| Three.js | r160+ | **0.172.0** (r172) | 마이너 업데이트 |
| Vite | **5.x** | **6** | 메이저 업데이트 |
| Zustand | **4.x** | **5** | 메이저 업데이트 |
| PyJWT | 2.8+ | **2.10.0+** | 마이너 업데이트 |
| FastAPI | **0.109+** | **0.115.0+** | 마이너 업데이트 |

- Vite 5→6, Zustand 4→5: 메이저 버전 변경으로 API 차이 존재할 수 있음
- **제안**: 문서의 버전 표기를 실제 설치 버전과 동기화

#### [WA-05] LOW — Section 10.1 마이그레이션 항목: 포팅 미완료

- **위치**: Section 10.1 (line 557-569)
- 마이그레이션 대상 7개 항목 중 포팅 상태:

| 자산 | 원본 | 대상 | 포팅 상태 |
|------|------|------|----------|
| BMI 보정 팩터 | service.py | BodyMeasurer.ts | **✅ 완료** |
| 타원 둘레 Ramanujan II | service.py | BodyMeasurer.ts | **✅ 완료** |
| Depth ratio 상수 | service.py | BodyMeasurer.ts | **✅ 완료** |
| 3-Path 캘리브레이션 | service.py | BodyMeasurer.ts | **✅ 완료** |
| 품질 게이트 임계값 | contracts.py | QualityGate.ts | **✅ 완료** |
| IoU ROI 추적 | app.js:1032-1050 | PersonTracker.ts | **❌ 미포팅** |
| Luma/Blur 측정 | app.js:901-965 | LightEstimator.ts | **❌ 미포팅** (throw Error) |

- 5/7 완료, 2/7 미포팅 (IoU Lock, Luma/Blur)
- **제안**: 문서에 포팅 완료/미완료 상태 표시 추가

#### [WA-06] LOW — Section 9-1 SDK 모듈: DepthSensor.ts 미존재

- **위치**: Section 9-1 (line 486-509)
- SDK `body-tracker/` 모듈에 `DepthSensor.ts` 파일 명시
- **실제**: `frontend/src/ar/DepthSensor.ts` 파일 미존재 (grep 결과 0건)
- Section 9 서두에 "SDK 모듈화는 MVP 이후 후속 작업" 명시 → MVP 영향 없음
- **제안**: "(계획)" 표기 추가

---

### 9. API_SPECIFICATION.md (`docs/design/`) — 상세 점검 완료

> 교차 참조: ERD.md, BodyMeasurer.ts, QualityGate.ts, backend/app/models/, ASSET_PIPELINE.md

#### [API-01] MEDIUM — measurement_method + premium grade: 구현 불가 조합

- **위치**: body_measurements POST 요청 + ERD measurement_method enum
- API: `measurement_method: "silhouette_depth"` → `accuracy_grade: "premium"` 조합 정의
- **현 구현** (BodyMeasurer.ts): premium 반환 코드 경로 없음 (→ CC-02)
- DepthSensor/DepthScheduler 미구현 → 클라이언트가 `silhouette_depth` method를 보낼 수 없음
- **제안**:
  - depth 통합 전까지 `silhouette_depth` method를 API validation에서 경고 또는 거부
  - 또는 API 문서에 "P2 이후 지원 예정" 표기

#### [API-02] MEDIUM — evaluate-fit 클라이언트/서버 이중 계산

- **위치**: `POST /api/v1/garments/{garment_id}/evaluate-fit` + AR_BODY_TRACKING.md Section 4.4
- 클라이언트: `evaluateFit()` (BodyMeasurer.ts 내부 또는 별도 함수) — 실시간 UI 피드백용
- 서버: `POST evaluate-fit` — 영구 저장용
- **문제**: 두 구현의 suitability_pct 계산 로직이 동일한지 보장 메커니즘 없음
  - 클라이언트가 표시하는 적합도%와 서버가 저장하는 적합도%가 다를 수 있음
- **제안**:
  - 방안 1: 클라이언트 계산 결과를 그대로 서버에 POST (서버는 저장만) — 간단하지만 서버 검증 없음
  - 방안 2: 서버만 계산, 클라이언트는 결과만 표시 — 실시간성 희생
  - 방안 3: 교차 검증 테스트 추가 (Python↔TS 수치 동일성) — 현재 가장 현실적

#### [API-03] LOW — generate-3d: Material Anything 필수/선택 불일치 (→ AP-01)

- API Section 7 (line 773): "TRELLIS.2 메쉬 생성 → **Material Anything 재질 생성** → RWT 자동 리깅 → 최적화" — 필수 단계로 나열
- ASSET_PIPELINE.md: "[선택] Material Anything" — 선택 사항
- **제안**: API 설명을 ASSET_PIPELINE과 일치시켜 "[선택]" 표기

#### [API-04] LOW — body-presets 응답: arm_length 좌우 분리 vs ERD 단일

- API body-presets 응답에 별도 좌우 분리 필드가 있다면 ERD body_presets의 `arm_length` (단일) 과 불일치
- **확인 결과**: ERD body_presets 테이블에는 `arm_length NUMERIC(5,1)` — 단일 컬럼
- 프리셋은 좌우 대칭 가정이므로 기능적 문제 없음
- **제안**: API 응답에서 `arm_length` 단일 필드로 통일 (좌우 동일값)

#### [API-05] MEDIUM — body_measurements: API + ERD 좌우 분리 vs 구현 평균값

- **위치**: body_measurements POST 요청 필드 + ERD body_measurements 테이블
- API + ERD 모두: `arm_length_left_cm`, `arm_length_right_cm`, `inseam_left_cm`, `inseam_right_cm` — **좌우 분리**
- **현 구현** (BodyMeasurer.ts): `armLengthCm` (좌우 평균), `inseamLengthCm` (좌우 평균) — **좌우 미분리**
- 서버에 저장 시 left/right 필드에 동일한 평균값을 넣거나, 한쪽만 채우는 상황 발생
- **제안**: BodyMeasurer.ts에서 좌우 분리 반환 (MediaPipe 키포인트에 좌우 데이터 이미 존재, 평균을 제거하면 됨) (→ CC-03 연동)

#### [API-06] OK — generate-3d asset_status 6개 상태

- API: pending → generating → rigging → optimizing → ready / failed (6개)
- ERD garments.asset_status: 동일 6개 CHECK 제약 ✓
- **판정**: 일관적, 이슈 없음

#### [API-07] LOW — garment 상세 응답: variant에 size 필드 혼합

- **위치**: GET /api/v1/garments/{id} 응답 예시 (line 535-570)
- variant 객체에 `shoulder_width_cm`, `chest_cm`, `waist_cm` 등 치수 필드가 포함되어 있음
- 이 필드들은 실제로는 `garment_sizes` 테이블에서 JOIN한 값
- **문제**: variant 응답에 size 필드가 플래트닝되어 있어, 같은 사이즈의 다른 색상 variant에 동일 치수가 중복 전송됨
- **제안**: variant 응답에서 치수를 `size` 중첩 객체로 분리하거나, variant 목록 대신 sizes → variants 계층 구조 사용. 기능적 문제는 아님 (데이터 일관성 보장됨)

---

### 10. ERD.md (`docs/design/`) — 상세 점검 완료

> 교차 참조: API_SPECIFICATION.md, backend/app/models/, BodyMeasurer.ts, AR_BODY_TRACKING.md

#### [ERD-01] OK — body_measurements 테이블: API 명세와 정합

- ERD body_measurements 테이블 컬럼 확인 완료:
  - 측정 항목 11개: shoulder_width, chest_circumference, waist_circumference, hip_circumference, height, arm_length_left, arm_length_right, inseam_left, inseam_right, torso_length, neck_to_hip — **API 명세와 일치 ✓**
  - `measurement_method` enum: silhouette_depth/silhouette_bmi/keypoint/user_input — **API 일치 ✓**
  - `accuracy_grade` enum: premium/standard/estimate — **코드 일치 ✓**
  - `confidence_score` FLOAT (0~1) — QualityGate.ts와 호환 ✓
  - `depth_model_version` VARCHAR(50) DEFAULT 'v2-metric-small' — 현재 미사용이나 향후 대비 ✓
- **light_direction 컬럼**: 초기 점검에서 언급했으나, ERD v3에는 **light_direction 컬럼 없음** (확인 완료, 이전 분석 오류)
- **판정**: API + ERD 정합성 양호

#### [ERD-02] OK — user_body_profiles: 이중 허리 컬럼 설계

- `waist_width_cm` (정면 너비) + `waist_circumference_cm` (둘레) — 둘 다 보존
- 너비 → 둘레 변환에 BMI/depth 정보가 필요하므로, 두 값 모두 저장하는 것은 올바른 설계 ✓
- 좌우 분리: `left_arm_length_cm` / `right_arm_length_cm`, `left_leg_length_cm` / `right_leg_length_cm` — API + 향후 구현과 일치
- 이슈 없음

#### [ERD-03] OK — fit_evaluations: garment_size_id 참조

- `variant_id`(색상 포함)가 아닌 `garment_size_id`(사이즈+핏)를 참조 — 올바른 설계 ✓
- v1→v2 변경 이력에 분리 사유 명시 (치수 비교는 색상과 무관)
- UNIQUE(measurement_id, garment_size_id) — 중복 평가 방지 ✓
- 이슈 없음

#### [ERD-04] CRITICAL — 백엔드 ORM 모델: ERD v3와 심각한 괴리

- **교차 참조**: `backend/app/models/user.py`, `garment.py`, `measurement.py`
- 백엔드 ORM 모델이 ERD v3 설계와 **거의 매칭되지 않음**:

| ERD v3 테이블 | ORM 구현 상태 | 주요 차이 |
|--------------|-------------|----------|
| users | ⚠️ **v1 수준** | `int` PK (ERD: UUID), `hashed_password` 직접 포함 (ERD: user_credentials 분리), role/brand_id/is_active 없음 |
| user_credentials | ❌ **미구현** | ERD v3에서 추가된 인증 분리 테이블 |
| user_oauth_accounts | ❌ **미구현** | ERD v3에서 추가된 OAuth 테이블 |
| user_body_profiles | ❌ **미구현** | ERD v3에서 추가된 신체 프로필 테이블 |
| brands | ❌ **미구현** | garments.brand가 VARCHAR(100) — FK 관계 아님 |
| garments | ⚠️ **v1 수준** | `int` PK, `brand` VARCHAR (ERD: `brand_id` FK), material/price/external_url/asset_status/is_active 없음 |
| garment_images | ❌ **미구현** | |
| garment_sizes | ⚠️ **v1 수준** | `label` vs ERD `size`, `fit_type` 없음, sleeve_length/inseam/rise 없음 |
| garment_variants | ❌ **미구현** | |
| garment_tags, tags | ❌ **미구현** | |
| favorites | ❌ **미구현** | |
| body_presets | ❌ **미구현** | |
| body_measurements | ⚠️ **v1 수준** (measurements) | 테이블명 `measurements` (ERD: `body_measurements`), session_id 없이 user_id 직접 참조, 좌우 분리 없음, method/confidence 없음 |
| fit_evaluations | ❌ **미구현** | |
| fitting_sessions | ❌ **미구현** | |
| refresh_tokens | ❌ **미구현** | |
| sdk_configs | ❌ **미구현** | |

- **구현된 모델 3개**: users, garments, measurements — 모두 ERD v1 수준의 최소 스텁
- **ERD v3 테이블 16개 중 13개 미구현**
- **PK 타입 불일치**: ORM은 `int`, ERD는 `UUID` — 마이그레이션 시 전환 필요
- **비전 관점**: 이 괴리 자체는 개발 진행 과정에서 자연스러우나, ERD v3를 기준으로 ORM 마이그레이션 계획이 필요
- **제안**:
  - ERD v3를 기준 삼아 Alembic 마이그레이션 생성 (UUID PK, 테이블 분리, 신규 테이블 추가)
  - 우선순위: users → brands → garments → garment_sizes → garment_variants → body_measurements → fitting_sessions → fit_evaluations 순서로 마이그레이션
  - 현재 `int` PK → `UUID` 전환은 초기 단계에서 진행하는 것이 비용 최소

#### [ERD-05] LOW — user_body_profiles: leg_length vs body_measurements 불일치

- ERD `user_body_profiles`: `left_leg_length_cm`, `right_leg_length_cm` 컬럼 존재
- ERD `body_measurements`: `leg_length` 컬럼 **없음** (inseam만 존재)
- BodyMeasurer.ts: `legLengthCm` 반환 (구현에는 있으나 API/ERD에 없는 항목)
- **문제**: 측정 파이프라인에서 leg_length를 계산하지만, body_measurements 테이블에 저장할 컬럼이 없음
- user_body_profiles에는 leg_length가 있으나 이는 "사용자 프로필 저장"용 (영구)
- **제안**: body_measurements에 `leg_length_left_cm`, `leg_length_right_cm` 컬럼 추가 검토, 또는 BodyMeasurer에서 leg_length 계산 제거 (inseam으로 대체 가능)

---

## 서비스 파이프라인 도식 종합 검토

### 현재 기획서에 정의된 전체 파이프라인:

```
[Camera Feed]
    │
    ▼
[MediaPipe Pose Landmarker v2 Heavy]
    │ 33 keypoints + segmentation mask + 3D world coords
    │
    ├──▶ [PersonTracker]  ← 기획서 파이프라인 도식에서 누락됨 (FPD-02, WA-01, TSA-08)
    │       │ IoU Lock → Multi-Person → ReID
    │       ▼
    │   [BodyMeasurer]
    │       │ 3-Path: silhouette+depth(P2) / silhouette+BMI / keypoint
    │       │ Ellipse circumference (Ramanujan II)
    │       ▼
    │   [Fit Evaluator]
    │       │ slim/regular/oversize 분류
    │       │ suitability_pct 계산
    │       ▼
    │   [API: POST body-measurements + fit-evaluations]
    │
    ├──▶ [PoseMapper (Tier B)]
    │       │ 13 VRM bone quaternion 계산
    │       │ 1-Euro Filter 적용
    │       ▼
    │   [BodyMeshManager (VRM)]
    │       │ 프리셋 선택 (weighted L2)
    │       │ SkinnedMesh bone 바인딩
    │       ▼
    │   [GarmentWarper (TPS 2D) / SkinnedMesh 3D]
    │       │ cloth simulation (P0: bone bind, P1: normal map)
    │       ▼
    │   [Three.js / R3F Rendering]
    │
    └──▶ [Depth Anything V2 (비동기, P2)]  ← 현재 미통합
            │ metric depth map (1-5Hz, non-blocking)
            │ shoulder_depth_cm, waist_depth_cm
            ▼
        [BodyMeasurer Path1 premium 보정]  ← 현재 미구현 (CC-02)
```

### 파이프라인 이슈 요약:

1. **PersonTracker 단계**: FINAL_PLANNING.md, WEBAR_ARCHITECTURE.md, TECH_STACK.md 파이프라인 도식에서 누락
2. **Depth Anything V2**: 비동기 설계는 올바르나, BodyMeasurer에 통합되지 않아 premium 도달 불가
3. **프리셋 선택**: 측정 후 프리셋을 선택하는 흐름이 파이프라인에 명시적으로 표현되지 않음
4. **Fit Evaluator**: 클라이언트/서버 이중 구현 이슈 (API-02)

---

## 우선순위별 요약

### CRITICAL (즉시 수정 필요)
| ID | 문서 | 이슈 |
|----|------|------|
| CC-01 | SRS | accuracy_grade 수치 ±2/±4/±6 → ±1/±2/±5 수정 |
| CC-02 | 전체 | premium grade 도달 불가 — depth 통합 전까지 로드맵 표기 |
| ABT-01 | AR_BODY_TRACKING | measureBody() 3-Path grade 판정 + DepthSensor 미구현 |
| ABT-08 | AR_BODY_TRACKING | 본 매핑 테이블 18본 vs 요약 13본 vs 구현 13본 내부 불일치 |
| **ERD-04** | **ERD** | **백엔드 ORM 모델 ERD v3와 심각한 괴리 — 16개 테이블 중 13개 미구현, PK 타입 불일치(int vs UUID)** |

### MEDIUM (정합성 수정 권장)
| ID | 문서 | 이슈 |
|----|------|------|
| CC-03 | 전체 | 측정 항목 11개 vs 구현 불일치 (neck_to_hip 누락, 좌우 미분리) |
| CC-04 | SRS | superellipse → ellipse 표기 수정 |
| SRS-03 | SRS / AR_BODY_TRACKING | ReID 4-Tier vs 3-Stage 용어 불일치 |
| FPD-02 | FINAL_PLANNING | 파이프라인 도식 PersonTracker 단계 누락 |
| FPD-05 | FINAL_PLANNING | focal length 브라우저 취득 불가 사실 미기재 |
| TSA-01 | TECH_STACK | Depth Anything V2 성능 수치 과도하게 낙관적 (3문서 불일치) |
| TSA-02 | TECH_STACK | 섹션 제목 "Heavy" 모델 vs 구현 Lite 불일치 |
| TSA-03 | TECH_STACK | Depth Tier 2-3 MVP 비현실적 + DepthSensor 미구현 |
| TSA-04 | TECH_STACK | Rapier.js 설치됨 but 미사용, 번들 크기 낭비 |
| TSA-05 | TECH_STACK | Person Continuity Stage 1-2 P0(필수)이나 IoU Lock 미구현 |
| TSA-06 | TECH_STACK | PoseMapper 본 목록 UpperChest → 실제 구현 neck 불일치 |
| TSA-07 | TECH_STACK | LightEstimator 완전 미구현 (Tier 0 포함 throw Error) |
| TSA-08 | TECH_STACK | 아키텍처 도식 3가지 이슈 (PersonTracker, 병렬 경로, SDK Layer) |
| TSA-11 | TECH_STACK | 측정 항목 11개 vs BodyMeasurer 구현 불일치 (→ CC-03) |
| ABT-02 | AR_BODY_TRACKING | Person Continuity 문서 간 불일치 |
| ABT-03 | AR_BODY_TRACKING | Light Estimation Tier 2-3 비현실적 |
| ABT-04 | AR_BODY_TRACKING | 60fps frame budget 모바일에서 비현실적 |
| ABT-07 | AR_BODY_TRACKING | DepthScheduler 미구현 + timestamp stale 정책 미고려 |
| ABT-09 | AR_BODY_TRACKING | PoseRigResult Euler 표기 vs 구현 Quaternion |
| ABT-10 | AR_BODY_TRACKING | PersonTracker 인터페이스 문서 vs 구현 완전 불일치 |
| AP-01 | ASSET_PIPELINE | Material Anything API(필수) vs ASSET_PIPELINE(선택) 불일치 |
| **AP-05** | **ASSET_PIPELINE** | **본 매핑 테이블 neck 본 누락 — PoseMapper(13본)와 불일치** |
| CS-02 | CLOTH_SIMULATION | Normal Map 에셋 파이프라인 미연동 |
| **CS-06** | **CLOTH_SIMULATION** | **본 매핑 테이블 neck 누락 but 고정 핀에 neck 참조 — 내부 불일치** |
| WA-01 | WEBAR_ARCHITECTURE | Section 2 vs Section 3-3 파이프라인 PersonTracker 내부 불일치 |
| **WA-04** | **WEBAR_ARCHITECTURE** | **기술 스택 버전 불일치 — Vite 5→6, Zustand 4→5 메이저 변경** |
| API-01 | API_SPECIFICATION | premium grade 조합 현재 구현 불가 |
| API-02 | API_SPECIFICATION | evaluate-fit 이중 구현 동일성 미보장 |
| **API-05** | **API_SPECIFICATION** | **body_measurements 좌우 분리 vs BodyMeasurer 평균값 불일치** |
| BPD-01 | BUSINESS_PLANNING | "20ms 이내" 처리 시간 과대 주장 |

### LOW (개선 권장)
| ID | 문서 | 이슈 |
|----|------|------|
| SRS-04 | SRS | 역광 감지 adaptive threshold |
| SRS-05 | SRS | ANSUR regression 미구현 |
| FPD-03 | FINAL_PLANNING | VRM 프리셋 치수 SizeKorea 검증 |
| FPD-04 | FINAL_PLANNING | Normal Map 주름 맵 에셋 연동 |
| TSA-09 | TECH_STACK | Shadcn/ui 미설치 |
| TSA-10 | TECH_STACK | python-jose 우려 문구 불필요 (PyJWT 이미 사용 중) |
| TSA-12 | TECH_STACK | 기술 위험 표 완료/미완료 상태 불일치 |
| TSA-13 | TECH_STACK | 브라우저 호환성 NormalMap 기재 but 미구현 |
| BPD-02 | BUSINESS_PLANNING | Rapier.js P3 scoped out인데 기술 스택에 포함 |
| BPD-03 | BUSINESS_PLANNING | Section 10.1 vs 10.4 모바일 fps 불일치 (30 vs 45) |
| ABT-06 | AR_BODY_TRACKING | 프리셋 선택 로직 구현 파일 지정 |
| ABT-11 | AR_BODY_TRACKING | Ramanujan 수식 라벨 오류 (I을 II로 표기) |
| ABT-12 | AR_BODY_TRACKING | focal length getCapabilities() 기술 오류 (→ FPD-07) |
| ABT-13 | AR_BODY_TRACKING | 초기화 코드 Heavy 모델 vs 구현 Lite |
| AP-04 | ASSET_PIPELINE | Fallback tree 라이센스 명시 |
| **AP-06** | **ASSET_PIPELINE** | **디렉토리 구조에 Normal Map 에셋 경로 없음** |
| CS-03 | CLOTH_SIMULATION | VAT 해상도 제약 명시 |
| CS-04 | CLOTH_SIMULATION | glTF 커스텀 확장 파서 구현 |
| **CS-07** | **CLOTH_SIMULATION** | **P0 관통 문제 해결책으로 P3 Rapier.js 참조 — MVP 미해결 명시 필요** |
| **CS-08** | **CLOTH_SIMULATION** | **메모리 관리 테이블에 Rapier.js WASM MVP 포함 — P3 표기 필요** |
| **CS-09** | **CLOTH_SIMULATION** | **bind() + skeleton 할당 코드가 자체 경고와 모순** |
| API-03 | API_SPECIFICATION | Material Anything 파이프라인 통일 |
| API-04 | API_SPECIFICATION | body-presets arm_length 좌우 vs 단일 |
| **API-07** | **API_SPECIFICATION** | **garment 상세 응답: variant에 size 필드 플래트닝 (데이터 중복)** |
| **WA-05** | **WEBAR_ARCHITECTURE** | **마이그레이션 7개 항목 중 2개 미포팅 (IoU, Luma/Blur) 상태 미반영** |
| **WA-06** | **WEBAR_ARCHITECTURE** | **SDK 모듈 DepthSensor.ts 미존재** |
| **ERD-05** | **ERD** | **user_body_profiles에 leg_length 있으나 body_measurements에 없음** |

---

## 검토 통계

| 구분 | 수량 |
|------|------|
| 검토 문서 | 10개 (완료) |
| 교차 참조 구현 파일 | 18개 (BodyTracker, PersonTracker, PoseMapper, BodyMeasurer, QualityGate, LightEstimator, ClothSimulator, GarmentLoader, BodyMeshManager, GarmentWarper, kalidokit/index, CrossValidation.test, package.json, pyproject.toml, user.py, garment.py, measurement.py, contracts.py) |
| CRITICAL 이슈 | 5개 |
| MEDIUM 이슈 | 29개 |
| LOW 이슈 | 21개 |
| OK (이슈 없음) | 14개 |
| **총 이슈** | **55개** |

### 반복 패턴 Top 5

1. **PersonTracker 파이프라인 누락** (FPD-02, TSA-08, WA-01): 3개 문서의 파이프라인 도식에서 PersonTracker 단계 누락
2. **Heavy 모델 표기 vs Lite 구현** (SRS-04, FPD-04, TSA-02, ABT-13): 4개 문서에서 Heavy 모델 참조, 구현은 Lite
3. **본 매핑 수 불일치** (ABT-08, TSA-06, AP-05, CS-06): 문서마다 13/17/18본, 구현 13본, neck 누락 반복
4. **Depth 성능 수치 낙관적** (SRS-10, FPD-06, TSA-01, BPD-01): 3~4개 문서 간 수치 불일치, SRS가 가장 현실적
5. **Premium grade 도달 불가** (CC-02, ABT-01, API-01, SRS-02): depth 통합 전까지 premium 경로 없음

---

## 이슈 검토 실행 계획

> **원칙**: 반복 패턴은 통합 배치(Batch)로 한 번에 처리. 배치 내 관련 문서를 동시에 수정하여 정합성 보장.
> 배치 간에는 순차적으로 진행하며, 각 배치 완료 시 체크(✅) 표시.

### 반복 패턴 정의 (12개 패턴 + 독립 이슈)

| 패턴 # | 패턴명 | 관련 이슈 | 영향 문서 수 | 최고 우선순위 |
|--------|--------|----------|------------|------------|
| P-01 | 본 매핑 수/neck 불일치 | ABT-08, TSA-06, AP-05, CS-06 | 4 | CRITICAL |
| P-02 | Premium grade + Depth 미통합 | CC-02, SRS-02, SRS-08, SRS-09, ABT-01, ABT-07, TSA-03, API-01, WA-06 | 6 | CRITICAL |
| P-03 | PersonTracker 파이프라인 누락 | FPD-02, FPD-05, TSA-08, WA-01 | 3 | MEDIUM |
| P-04 | Heavy→Lite 모델 표기 불일치 | SRS-04, FPD-04, TSA-02, ABT-13 | 4 | MEDIUM |
| P-05 | 성능 수치/프레임 버짓 낙관적 | SRS-10, FPD-03, FPD-06, TSA-01, ABT-04, BPD-01, BPD-03 | 4 | MEDIUM |
| P-06 | Person Continuity/IoU Lock 미구현 | SRS-03, SRS-05, TSA-05, ABT-02, ABT-10 | 3 | MEDIUM |
| P-07 | 측정 항목 좌우 분리/누락 | CC-03, TSA-11, FPD-10, API-05, ERD-05 | 5 | MEDIUM |
| P-08 | LightEstimator 미구현 | SRS-07, TSA-07, ABT-03, WA-05(일부) | 3 | MEDIUM |
| P-09 | Rapier.js MVP 불필요 참조 | TSA-04, BPD-02, CS-07, CS-08 | 3 | MEDIUM/LOW |
| P-10 | Normal Map 에셋 파이프라인 미연동 | FPD-11, CS-02, AP-06 | 3 | MEDIUM/LOW |
| P-11 | focal length getCapabilities() 기술 오류 | FPD-07, ABT-12 | 2 | MEDIUM/LOW |
| P-12 | Material Anything 필수/선택 불일치 | AP-01, API-03 | 2 | MEDIUM/LOW |

### 독립 이슈 (패턴 미포함)

| 이슈 ID | 문서 | 우선순위 | 비고 |
|---------|------|---------|------|
| CC-01 | SRS | CRITICAL | accuracy_grade 수치 — SRS 단독 수정 |
| ERD-04 | ERD | CRITICAL | ORM 모델 ERD v3 괴리 — 백엔드 단독 |
| CC-04 | SRS | MEDIUM | superellipse → ellipse 표기 |
| SRS-06 | SRS | MEDIUM | 의류 두께 자동 보정 현실성 재평가 |
| FPD-08 | FPD | MEDIUM | 조명 매칭 우선순위 SRS 동기화 |
| FPD-09 | FPD | MEDIUM | PoseMapper lowerLeg 본 누락 |
| FPD-13 | FPD | LOW | FPD 엔티티 관계 ERD v3 불일치 |
| ABT-06 | ABT | LOW | 프리셋 선택 구현 파일 지정 |
| ABT-09 | ABT | MEDIUM | PoseRigResult Euler → Quaternion |
| ABT-11 | ABT | LOW | Ramanujan 수식 라벨 I→II |
| WA-04 | WA | MEDIUM | 기술 스택 버전 업데이트 |
| WA-05(IoU) | WA | LOW | 마이그레이션 IoU 미포팅 상태 |
| API-02 | API | MEDIUM | evaluate-fit 이중 계산 정책 |
| API-04 | API | LOW | body-presets arm_length 좌우 |
| API-07 | API | LOW | garment 응답 size 플래트닝 |
| FPD-12 | FPD | LOW | P1 MVP 필수 vs 폴백 허용 |
| FPD-14 | FPD | LOW | 촬영 가이드 ASSET_PIPELINE 동기화 |
| TSA-09 | TSA | LOW | Shadcn/ui 미설치 |
| TSA-10 | TSA | LOW | python-jose 문구 정리 |
| TSA-12 | TSA | LOW | 기술 위험 표 상태 업데이트 |
| TSA-13 | TSA | LOW | 브라우저 호환성 NormalMap 상태 |
| CS-03 | CS | LOW | VAT 해상도 제약 명시 |
| CS-04 | CS | LOW | glTF 커스텀 확장 파서 계획 |
| CS-09 | CS | LOW | bind() 코드 자체 경고 모순 |

---

### 실행 순서 (순차 진행)

#### Phase 1: CRITICAL 이슈 (즉시 수정)

**Batch 1-1: CC-01 — accuracy_grade 수치 수정** `[ ]`
- 수정 대상: `docs/planning/REQUIREMENTS_SPECIFICATION.md`
- 작업: FR-001-09의 ±2/±4/±6 → ±1/±2/±5 수정
- 검증: 다른 9개 문서 + contracts.py와 수치 일치 확인

**Batch 1-2: P-01 — 본 매핑 수/neck 불일치 (4문서 통합)** `[ ]`
- 수정 대상:
  - `docs/design/AR_BODY_TRACKING.md` — ABT-08: Section 3.2-3.3 테이블 13/18본 → 구현 13본 기준 정리, 계획 5본 구분 표시. Section 7.2 boneMap 동기화
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-06: UpperChest → Neck 수정
  - `docs/design/ASSET_PIPELINE.md` — AP-05: 본 매핑 테이블에 neck 행 추가
  - `docs/design/CLOTH_SIMULATION.md` — CS-06: 본 매핑 테이블에 neck 행 추가 (고정 핀 테이블과 정합)
- 통합 기준: PoseMapper.ts BONE_MAP 13본 = `hips, spine, chest, neck, head, upperArm×2, lowerArm×2, upperLeg×2, lowerLeg×2`
- 검증: 4문서 본 매핑 테이블 컬럼 동일성 확인

**Batch 1-3: P-02 — Premium grade + Depth 미통합 (6문서 통합)** `[ ]`
- 수정 대상:
  - `docs/planning/REQUIREMENTS_SPECIFICATION.md` — SRS-02: 6단계 중 미구현(2,4,6) "P2 로드맵" 명시, SRS-08: depth 비활성화 방향 유지, SRS-09: QualityGate standard 조건 depthAvailable → silhouetteAvailable 허용
  - `docs/design/AR_BODY_TRACKING.md` — ABT-01: Path1을 "P2 구현 예정" 표기, ABT-07: DepthScheduler "미구현, P2" 표기
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-03: Tier 0-1만 MVP 스코프 명시
  - `docs/design/API_SPECIFICATION.md` — API-01: silhouette_depth method "P2 이후 지원" 표기
  - `docs/design/WEBAR_ARCHITECTURE.md` — WA-06: DepthSensor.ts "(계획)" 표기
  - CC-02 공통 이슈: 각 문서의 premium 관련 서술에 "depth 통합 전까지 P2 예정" 일괄 추가
- 통합 기준: "premium grade는 Depth Anything V2 통합(P2) 후 활성화, MVP에서는 standard/estimate만 도달 가능"
- 검증: 6문서에서 premium 경로 서술이 일관적인지 확인

**Batch 1-4: ERD-04 — 백엔드 ORM 괴리 문서 반영** `[ ]`
- 수정 대상: `docs/design/ERD.md`
- 작업: ERD v3 문서에 "현재 ORM 구현 상태" 섹션 추가 — 구현 3개 테이블(v1 수준) vs 미구현 13개 명시
- 비고: 실제 ORM 코드 수정은 별도 태스크 (이슈 검토 범위 밖)

#### Phase 2: MEDIUM 패턴 통합 (정합성 수정)

**Batch 2-1: P-03 — PersonTracker 파이프라인 도식 통합 수정 (3문서)** `[ ]`
- 수정 대상:
  - `docs/planning/FINAL_PLANNING_DOCUMENT.md` — FPD-02: Section 8.1 파이프라인 병렬 경로로 재작성, FPD-05: Section 7.1 도식에 PersonTracker 추가
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-08: Section 3.1/3.2 도식 병렬 경로로 재작성
  - `docs/design/WEBAR_ARCHITECTURE.md` — WA-01: Section 2 도식에 PersonTracker 추가 (Section 3-3과 정합)
- 통합 기준 (도식 표준):
  ```
  MediaPipe Pose Landmarker
    ├──▶ [1-Euro Filter] → [PoseMapper] → [VRM 본 업데이트] → [렌더링]  (30-60Hz)
    └──▶ [PersonTracker] → [Body Measurer] → [Fit Evaluation] → [UI]    (1Hz)
  ```
- FPD-03 연동: 프레임 버짓 표기도 실시간/측정 경로 분리

**Batch 2-2: P-04 — Heavy→Lite 모델 표기 통합 수정 (4문서)** `[ ]`
- 수정 대상:
  - `docs/planning/REQUIREMENTS_SPECIFICATION.md` — SRS-04: "MVP: Lite 단일, P1: 2-tier 전환" 명시
  - `docs/planning/FINAL_PLANNING_DOCUMENT.md` — FPD-04: 모델 선택표에 Lite 행 추가, 현 구현 반영
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-02: 섹션 제목 "Heavy" → "Lite (MVP)" 수정, FPS 테이블 Lite 행 추가
  - `docs/design/AR_BODY_TRACKING.md` — ABT-13: 초기화 코드 예시에 "현재 MVP: Lite" 주석
- 통합 기준: "MVP = Lite, P1 = Heavy 전환 검토"

**Batch 2-3: P-05 — 성능 수치/프레임 버짓 통합 수정 (4문서)** `[ ]`
- 수정 대상:
  - `docs/planning/REQUIREMENTS_SPECIFICATION.md` — SRS-10: 이미 보수적이므로 기준 역할 (수정 최소)
  - `docs/planning/FINAL_PLANNING_DOCUMENT.md` — FPD-03: 프레임 버짓 경로 분리, FPD-06: Depth 수치 SRS 기준으로 수정
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-01: Depth 수치 SRS 기준으로 수정
  - `docs/design/AR_BODY_TRACKING.md` — ABT-04: "데스크톱 50-60fps / 모바일 25-35fps" 표기
  - `docs/planning/BUSINESS_PLANNING_DOCUMENT.md` — BPD-01: "20ms 이내" → "16~50ms (기기별)" 수정, BPD-03: 모바일 45fps → 30~40fps
- 통합 기준 (SRS 수치):
  | 항목 | 기준값 |
  |------|--------|
  | WebGPU desktop | < 40ms |
  | WebGL desktop | < 100ms |
  | WebGL mobile | < 200ms |
  | 데스크톱 FPS | 50-60fps |
  | 모바일 FPS | 25-35fps |

**Batch 2-4: P-06 — Person Continuity/IoU Lock 미구현 통합 수정 (3문서)** `[ ]`
- 수정 대상:
  - `docs/planning/REQUIREMENTS_SPECIFICATION.md` — SRS-03: 4-Tier 정의 유지, "현 구현: Tier 0 부분만" 명시. SRS-05: IoU Lock "미포팅" 상태 반영
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-05: Stage 1-2 "P0이나 미구현" 현실 반영
  - `docs/design/AR_BODY_TRACKING.md` — ABT-02: 3-Stage 정의와 SRS 4-Tier 용어 통일, ABT-10: PersonTracker 인터페이스를 현 구현(실루엣 추출) 기준으로 분리 (PersonTracker vs PersonLock)
- 통합 기준: PersonTracker = 실루엣 추출 전용(구현 완료), PersonLock = IoU+연속 추적(미구현, P1)

**Batch 2-5: P-07 — 측정 항목 좌우 분리/누락 통합 수정 (5문서)** `[ ]`
- 수정 대상:
  - CC-03 공통 이슈 정리 (기준 결정): 좌우 분리 반환 여부, neck_to_hip 구현 여부, leg_length 기획서 추가 여부
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-11: 11개 항목 vs 구현 정합
  - `docs/planning/FINAL_PLANNING_DOCUMENT.md` — FPD-10: VRM 프리셋 테이블에 torso_length, neck_to_hip 추가
  - `docs/design/API_SPECIFICATION.md` — API-05: 좌우 분리 필드 현 구현 상태 반영
  - `docs/design/ERD.md` — ERD-05: body_measurements에 leg_length 추가 검토
- 통합 기준: 기획서 11개 항목을 현재 구현과 매칭하여 "구현 완료/미완료" 상태 일괄 표기

**Batch 2-6: P-08 — LightEstimator 미구현 통합 수정 (3문서)** `[ ]`
- 수정 대상:
  - `docs/planning/REQUIREMENTS_SPECIFICATION.md` — SRS-07: 역광 감지 "MVP: 절대값, P1: ratio" 명시
  - `docs/planning/TECH_STACK_AND_ARCHITECTURE.md` — TSA-07: LightEstimator "미구현, P1" 현실 반영
  - `docs/design/AR_BODY_TRACKING.md` — ABT-03: Tier 0 "구현 완료" 표기 삭제, "미구현" 반영
  - `docs/design/WEBAR_ARCHITECTURE.md` — WA-05(Luma 부분): Luma/Blur 미포팅 상태 반영
- 통합 기준: "LightEstimator 전체 미구현(셸), Tier 0 고정 조명은 SRS FR-002-11 P0 → 우선 구현 대상"

**Batch 2-7: 독립 MEDIUM 이슈 순차 처리** `[ ]`
- CC-04 — SRS: superellipse → ellipse (Ramanujan II) 표기 수정
- SRS-06 — SRS: 의류 두께 자동 보정 "P2 연구 과제"로 조정
- FPD-08 — FPD: 조명 매칭 우선순위 P0=고정/P2=방향추정 명시
- FPD-09 — FPD: PoseMapper lowerLeg 본 매핑 추가 표기
- ABT-09 — ABT: PoseRigResult 인터페이스 Euler → Quaternion 수정
- WA-04 — WA: 기술 스택 버전 (Vite 5→6, Zustand 4→5) 동기화
- API-02 — API: evaluate-fit 이중 계산 정책 결정 방안 명시

#### Phase 3: LOW 이슈 (개선 권장)

**Batch 3-1: P-09 — Rapier.js MVP 불필요 통합 수정 (3문서)** `[ ]`
- TSA-04 — TSA: devDependencies 이동 또는 "P3 이후" 명시
- BPD-02 — BPD: "(P3 예정)" 표기 추가
- CS-07 — CS: P0 관통 해결책 "MVP 미해결" 명시
- CS-08 — CS: 메모리 테이블 Rapier.js "(P3 예정, MVP 미포함)" 표기

**Batch 3-2: P-10 — Normal Map 에셋 파이프라인 미연동 (3문서)** `[ ]`
- FPD-11 — FPD: 에셋 파이프라인 Step 2에 노멀맵 베이킹 단계 추가
- CS-02 — CS: ASSET_PIPELINE 연동 경로 명시
- AP-06 — AP: 디렉토리 구조에 wrinkle-maps 경로 추가

**Batch 3-3: P-11 + P-12 — 소규모 패턴 통합** `[ ]`
- FPD-07 + ABT-12 — focal length: getCapabilities() → "브라우저 미지원, 기본값 폴백" 수정
- AP-01 + API-03 — Material Anything: API 설명에 "[선택]" 통일

**Batch 3-4: 독립 LOW 이슈 순차 처리** `[ ]`
- FPD-12 — P1 MVP 필수 → "MVP 강력 권장, P0 단독 폴백 허용"
- FPD-13 — FPD 엔티티 관계 ERD v3 기준 업데이트
- FPD-14 — 촬영 가이드 ASSET_PIPELINE 동기화 (AP-02 OK이므로 역방향 확인만)
- ABT-06 — 프리셋 선택 구현 파일 `ar/PresetSelector.ts` 지정
- ABT-11 — Ramanujan 수식 I→II 라벨 수정 + 수식 교체
- TSA-09 — Shadcn/ui "(계획)" 표기
- TSA-10 — python-jose 문구 "PyJWT 채택 완료"로 업데이트
- TSA-12 — 기술 위험 표 상태 업데이트 (Risk #8 → 부분 완료)
- TSA-13 — 브라우저 호환성 NormalMap "현재: 미구현" 표기
- CS-03 — VAT "LOD0 기준 ~4096 버텍스" 명시
- CS-04 — glTF 커스텀 확장 "P1 진입 시 파서 구현" 계획
- CS-09 — bind() 코드 예시 용도별 분리
- API-04 — body-presets arm_length 단일 필드 통일
- API-07 — garment 응답 size 분리 검토 (기능적 문제 아님)
- WA-05(IoU) — 마이그레이션 포팅 상태 표시 추가

---

### 진행 현황 요약

| Phase | 배치 수 | 이슈 수 | 상태 |
|-------|--------|--------|------|
| Phase 1 (CRITICAL) | 4 | 16 | 미착수 |
| Phase 2 (MEDIUM 패턴) | 7 | 30 | 미착수 |
| Phase 3 (LOW) | 4 | 24 | 미착수 |
| **합계** | **15** | **55+중복참조** | **미착수** |
