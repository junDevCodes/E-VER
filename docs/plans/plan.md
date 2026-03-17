# 임베디드 비전 작업 계획서

## 1. 문서 목적

- 본 문서는 `docs/FINAL_PLANNING_DOCUMENT.md`, `docs/REQUIREMENTS_SPECIFICATION.md`, `docs/TECH_STACK_AND_ARCHITECTURE.md`, `docs/AR_BODY_TRACKING.md`, `docs/WEBAR_ARCHITECTURE.md`, `docs/API_SPECIFICATION.md`, `docs/HW/OFFLINE_SENSOR_STATION_PLAN.md`, `docs/MVP_PLANNING_FINAL.md`를 기준으로 **임베디드 비전 담당 범위만** 정리한 계획서다.
- 본 계획은 프로젝트 전체 계획이 아니라, `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement 산출 -> webcam 실측 데이터 전송`까지의 작업만 다룬다.
- webcam 실측 데이터가 계약 형식으로 안정적으로 전송되면, 다음 단계는 `HW Track S` 작업으로 넘긴다.

## 2. 범위 재정의

### 포함 범위

- Camera API 기반 웹캠 입력
- MediaPipe Pose Lite 기반 랜드마크 추출
- 1-Euro Filter, 오클루전 처리, QualityGate
- PersonLock, 다중 인원 대응, 역광 판정
- **정면 측정**: 기존 11개 필드 (너비/길이/둘레) 안정화
- **측면 포즈 캡처**: 사용자 회전 → 측면 실루엣에서 몸통 깊이(chest/waist/hip depth) 직접 측정
- **정면+측면 결합**: Ramanujan II 타원 근사로 둘레 정확도 ±1~2cm 달성
- 추가 필드: `chest/waist/hip_depth_cm`, `chest/waist/hip_width_cm`, `shoulder_slope_deg` (총 18+α)
- `BodyShapeProfile` 계산 및 출력 계약 고정
- `POST /api/v1/body-measurements` 전송 payload 구성 및 송신
- 전송 성공/실패 검증, HW handoff용 로그/fixture 정리
- **Stretch**: 팔 블러링 PoC (긴팔→반팔 피부색 블렌딩)

### 제외 범위

- Three.js 시착 렌더링
- PresetSelector, BodyMorph, GarmentAdjustment
- FitEvaluator, 사이즈 추천, 서비스 UI 오버레이
- 단, 검증 라우트(`/fit-test`)에서 랜드마크 상태를 확인하기 위한 skeleton debug overlay(on/off)는 포함한다.
- 백엔드 ORM/DB/API 구현 자체
- 상품/에셋 파이프라인
- 오프라인 센서 스테이션 구현 자체

## 3. 종료 조건

- 브라우저 webcam 경로에서 정면+측면 기반 **18+α 필드**와 `accuracy_grade`, `confidence_score`를 안정적으로 산출한다.
- 둘레 측정(가슴/허리/힙)은 정면+측면 타원 결합으로 **±1~2cm** 정확도를 달성한다.
- 측면 캡처 실패 시 정면only BMI 추정으로 fallback 동작한다.
- `session_id`가 주어졌을 때 `POST /api/v1/body-measurements`로 계약 형식 payload 전송이 성공한다.
- HW 팀이 재사용할 수 있도록 측정 계약, 품질 기준, 예시 payload, 실패 조건, 기준 로그가 정리된다.

## 4. 책임 경계 해석

- 임베디드 비전 1차 책임 범위는 `카메라 입력 -> Pose/Person Lock/QualityGate -> BodyMeasurement 산출`이다.
- 사이즈 추천/핏 평가 로직은 프론트엔드 담당이며, 비전 범위에 포함되지 않는다.
- 저장 API는 백엔드 소유지만, **전송 payload 구성과 송신 호출 지점까지는 임베디드 비전 통합 범위**로 본다. 간단한 경우 직접 구현 가능.
- `fitting_sessions` 생성과 `session_id` 발급은 비전 구현 범위가 아니며, 테스트 시에는 백엔드/모의 환경에서 제공받는다.

## 5. 개발 원칙

- **측정 정확도 최우선**: 이 작업의 1차 목표는 **신체 부위별 실제 cm 도출의 최대 정확도**다. 피팅 서비스에서 직접 사용되므로 오차를 최소화한다.
- **측면 포즈 도입**: 정면만으로는 몸통 깊이 측정이 불가능하므로, 카메라 1대 + 사용자 회전 방식으로 측면 포즈 캡처를 도입한다.
- **graceful fallback**: 측면 캡처 실패 시 정면only BMI 추정으로 동작. 자동 측정 실패 시 `user_input`(height_cm 필수)으로 최소 결과 제공.
- **debug overlay 절제**: MASK/WIDTH overlay는 `/vision-bootstrap` 검증용 dev 도구로만 유지하며, overlay off 상태에서는 관련 계산 비용도 제거한다.
- **camera raw non-upload**: 카메라 원본은 서버로 전송하지 않는다.
- **HW handoff 준비**: 이후 Track S가 같은 측정 계약을 재사용할 수 있어야 한다.

## 6. 문서 운영 규칙

- `plan.md`는 E 레벨 작업 전체 목록과 우선순위를 관리한다.
- `task.md`와 `checklist.md`는 **현재 착수하는 E 레벨 작업 1건만** 상세화한다.
- 현재 상세화 대상 작업은 `E3 웹캠 기반 신체 자동 측정 안정화 + 측면 포즈 도입`이다.
- 다음 E 작업으로 넘어가면 `task.md`와 `checklist.md`도 해당 작업 기준으로 갱신한다.

### 6-1. 실행/점검 협업 규칙 (실측 로그 루프)

- 에이전트는 점검 가이드를 항상 **동작 순서 기반(step-by-step)** 으로 제공한다.
- 사용자는 해당 순서대로 실측 후 이벤트 로그를 회신하고, 에이전트는 로그를 계약 필드 기준으로 판정한다.
- 이벤트 로그 최소 필드는 `event`, `ts`이며, 상태 전이 검증을 위해 `stateBefore`, `stateAfter`를 포함한다.
- E3~E6 점검 시 추가 필수 필드는 각 작업의 `task.md`/`checklist.md`에서 정의한다.
- "동작 순서 가이드 -> 실측 이벤트 로그 회신 -> 계약 필드 판정" 루프로 운영한다.

## 7. 기능 트랙

| 트랙 | 작업명 | 작업 설명 | 종료 조건 |
|------|------|----------|----------|
| ~~E0~~ | ~~비전 계약 및 종료 지점 확정~~ | ~~임베디드 비전 책임 범위, 측정 필드, payload 형식, HW handoff 기준을 문서로 잠그는 작업~~ | ✅ 완료 |
| ~~E1~~ | ~~웹캠 초기화 및 포즈 랜드마크 루프 안정화~~ | ~~Camera API 스트림, MediaPipe Pose Lite 추론 루프, skeleton overlay, 1-Euro Filter, FPS 계측~~ | ✅ 완료 |
| ~~E2~~ | ~~실패 프레임 차단과 품질 게이트 구축~~ | ~~오클루전, 역광, 프레이밍, 다중 인원, 해상도 품질 게이트 + accuracy_grade 상한~~ | ✅ 완료 |
| E3 | 웹캠 기반 신체 자동 측정 안정화 + 측면 포즈 도입 | 정면 기반 기존 11개 필드 안정화 + 측면 포즈 캡처로 몸통 깊이 직접 측정 + 정면+측면 타원 결합으로 둘레 정확도 ±1~2cm 달성. 총 18+α 필드 산출. TS 전면 전환 포함. Stretch: 팔 블러링 PoC. | 18+α 필드 안정 산출, 둘레 ±1~2cm, 측면 fallback 동작, API 전송 성공 |
| E4 | 기준 사용자 유지와 체형 프로파일 출력 정리 | PersonLock과 `BodyShapeProfile` 계산 결과를 후속 파트/HW가 재사용 가능한 계약으로 정리하는 작업 | 후속 파이프라인과 HW가 같은 출력 계약 사용 가능 |
| E5 | measurement payload 구성과 API 전송 검증 | `session_id`를 받아 `POST /api/v1/body-measurements` payload를 만들고 전송 성공까지 확인하는 작업. E3에서 간단 구현 시 E5는 통합 검증만 수행. | 실측 데이터 전송 성공 및 응답 검증 |
| E6 | GT 로그 정리와 HW handoff 패키지 준비 | 예시 payload, 실패 조건, 품질 기준, 로그를 정리해 HW Track S가 바로 이어받을 수 있게 만드는 작업 | HW 작업 시작에 필요한 입력 패키지 완성 |

## 8. 핵심 계약

### BodyMeasurement (18+α)

#### 정면 기반 (기존 11개)

- `shoulder_width_cm` — 정면 실루엣
- `chest_circumference_cm` — 정면+측면 타원 (정면only: BMI 추정)
- `waist_circumference_cm` — 정면+측면 타원 (정면only: BMI 추정)
- `hip_circumference_cm` — 정면+측면 타원 (정면only: BMI 추정)
- `height_cm` — 사용자 입력 or 프레임 비율
- `arm_length_left_cm` — 키포인트 비율
- `arm_length_right_cm` — 키포인트 비율
- `inseam_left_cm` — 키포인트 비율
- `inseam_right_cm` — 키포인트 비율
- `torso_length_cm` — 키포인트 비율
- `neck_to_hip_cm` — 키포인트 비율

#### 측면/추가 필드 (신규 7개)

- `chest_depth_cm` — 측면 실루엣
- `waist_depth_cm` — 측면 실루엣
- `hip_depth_cm` — 측면 실루엣
- `shoulder_slope_deg` — 정면 키포인트 기울기
- `chest_width_cm` — 정면 실루엣 (둘레 산출 중간값)
- `waist_width_cm` — 정면 실루엣
- `hip_width_cm` — 정면 실루엣

#### 메타데이터

- `accuracy_grade`: `premium`(정면+측면) / `standard`(정면+BMI) / `estimate`(keypoint only)
- `confidence_score`: 프레임 안정성 기반 (0~0.99)
- `measurement_method`: `silhouette_bmi` / `silhouette_depth` / `keypoint` / `user_input`

### BodyShapeProfile

- `shoulder_slope: 'flat' | 'normal' | 'steep'`
- `torso_profile: 'shallow' | 'balanced' | 'deep'`
- `pelvis_profile: 'flat' | 'balanced' | 'prominent'`
- `posture_class: 'neutral' | 'rounded_shoulder' | 'sway_back'`

### Transmission Precondition

- `session_id`는 백엔드 또는 mock 환경에서 주어진다.
- 비전 쪽 책임은 `measurement_method`, 18개 측정치, `accuracy_grade`, `confidence_score`를 API 명세 형식으로 매핑해 전송하는 것까지다.
- `POST /api/v1/body-measurements` 실연동은 `인증된 세션 소유자` + `body_data_consent=true`가 선행 조건이다. 해당 조건이 충족되지 않으면 E5 통합 테스트는 mock 또는 동의된 세션으로만 진행한다.

### User Input Contract

- 자동 측정 불가 시 최소 입력:
  - 필수: `height_cm`
  - 선택: `weight_kg`
- `height_cm`만 있으면 BMI 기반 추정 둘레로 baseline result 생성 가능.

## 9. 주요 리스크와 대응

| 리스크 | 영향 | 대응 |
|------|------|------|
| 정면only 둘레 정확도 한계 | BMI 추정으로 ±3~5cm, 피팅 서비스 품질 저하 | 측면 포즈 캡처 도입으로 정면+측면 타원 결합, ±1~2cm 달성 |
| 측면 포즈 UX 마찰 | 사용자가 회전 거부/실패 시 측면 캡처 불가 | 정면only fallback 유지, 측면은 정확도 보강 옵션으로 안내 |
| 측면 판정 오탐 | 중간 각도를 측면으로 오인 시 depth 오류 | 3중 앙상블 (어깨 회전각 + visibility + nose-ear) 2/3 합의 |
| MASK/WIDTH 디버그 기능 확장 | 런타임 부하 증가, 복잡도 상승 | overlay를 dev 전용으로 격리하고 off 상태 계산 제거 |
| GT 없는 정확도 과대해석 | 등급 신뢰도 오해 | contract 등급과 실측 검증을 분리하고, GT 벤치마크 기반 상수 캘리브레이션 |
| 인증/동의 전제 누락 | E5 저장 검증 지연, 403 재작업 | `session_id` 외에 `auth + body_data_consent`를 전제 조건으로 명시 |

## 10. 완료 판정 기준

- 모바일 트래킹 경로에서 Lite 기준 `>= 30fps`, 데스크톱 트래킹 경로에서 Lite 기준 `>= 60fps`를 확인할 수 있다.
- `/vision-bootstrap`에서 skeleton overlay를 on/off 전환해도 추론 루프 상태(`running/paused/resumed/stopped`)가 깨지지 않는다.
- 정면 기반 11개 필드가 안정적으로 산출된다.
- 측면 포즈 캡처로 `chest/waist/hip_depth_cm`가 직접 측정된다.
- 정면+측면 타원 결합으로 둘레(가슴/허리/힙) 정확도가 **±1~2cm** 수준이다.
- 측면 캡처 실패/스킵 시 정면only BMI 추정으로 fallback 동작한다.
- `accuracy_grade` 분기: `premium`(정면+측면), `standard`(정면+BMI), `estimate`(keypoint only)
- 전 필드 completeness gate가 적용되어 부분 결과가 성공으로 저장되지 않는다.
- MASK/WIDTH overlay가 off일 때 관련 계산이 비활성화되어 측정 루프를 오염시키지 않는다.
- 해상도별 등급 상한이 적용된다.
  - `>= 1280x720`: `standard` 이상 가능
  - `640x480 ~ 1279x719`: `estimate` 상한
  - `< 640x480`: 측정 reject 후 `user_input` 유도
- 약한/강한 역광, 오클루전, 다중 인원 실패 조건이 명시적으로 차단됨
- `POST /api/v1/body-measurements` 2xx 전송 검증 완료
- 전송 payload가 API 문서와 필드명/타입/상한값까지 일치함
- HW handoff용 문서/로그/fixture 정리 완료
- 수동 실측 점검은 이벤트 로그 기반으로 재현 가능해야 하며, 각 시나리오의 상태 전이와 필수 payload 필드가 누락 없이 기록되어야 한다.

## 11. 현재 착수 대상

**Phase 0 — dev 병합 + ever/ 마이그레이션**

### 잔여 작업 순서

```text
Phase 0  dev 병합 + ever/ 마이그레이션 + /fit-test 전환 ← 현재
  → Phase 1  E3-03b (K-1 harness side pose 통합 + K-2/K-3/K-6)
  → Phase 2  E5 (payload 매퍼 + API 전송 + 단위 테스트)
  → Phase 3  브라우저 실측 A~E
  → E6  GT 로그 정리 + HW handoff
  → Stretch-A  팔 블러링 PoC
```

### Phase 0 상세

- `origin/dev`에서 `autofit/` → `ever/` 리네이밍 완료 상태.
- `ever/frontend/`: Next.js 16 + pnpm + standalone 모드.
- 비전 코드(`autofit/frontend/lib/vision/`, `autofit/frontend/app/vision-bootstrap/`)를 `ever/frontend/`로 마이그레이션.
- `/vision-bootstrap` → `/fit-test` 라우트 변경.
- FPS/디버그 수치를 오버레이 패널 UI로 전환.

### Phase 1 대상 미해결 이슈 (K-1~K-12)

- **K-1 (높음)**: harness에서 `sideMeasurementData` 미전달 — 브라우저에서 `silhouette_depth` 경로와 `premium` 등급 동작 불가.
- K-2~K-6 (중간): provenance 미사용, 타입 우회, 파라미터명 혼동, smoothing 확장필드 미포함, 이벤트 로그 확장필드 미기록.
- K-7~K-12 (낮음): 코드 정리 대상, 동작 무관.

### E5 핵심 제약

- API 명세에서 `silhouette_depth` method는 MVP에서 422 반환 → 전송 시 `silhouette_bmi`로 매핑.
- 확장 7필드(depth/width/slope)는 API 미정의 → 기존 11필드만 전송.
- `session_id`는 백엔드/mock에서 제공. `auth + body_data_consent` 전제 조건.
- 전송 payload는 smoothed result 기반.
