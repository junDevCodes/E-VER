# 다음 작업 계획서 (2026-03-05, 검증+리팩토링 스프린트)

## 0) 현재 상태 요약 (2026-03-05 최신)

- 완료(코드):
  - 정면/측면 2-step 캡처 + 하이브리드 가이드 + 트래킹 오버레이 전환
  - full33 랜드마크 점, 척추 가상점, 프리뷰 미러
  - P0/P1/P2 코드 리뷰 결함 10건 일괄 수정
  - `strict_1pct` → `accuracy_grade` 리팩토링 완료 (활성 참조 0건)
  - Depth Anything V2 ONNX 코드 통합 완료 (실제 추론 파이프라인)
  - 캡처 루프 안정성 개선 3건 (timestamp, stableFrames, foot 임계값)
  - 폐기 문서 아카이브 완료
- 완료(검증):
  - `python -m pytest contract_api/tests -q` → **50 passed**
  - `node --check webcam-baseline/app.js` → OK
  - 브라우저 실기: Front/Side 캡처 정상, 게이트 15/15 안정, timestamp 에러 해소
  - `FIRST_FRAME_RECEIVED` 정상 동작 확인
- 완료(3/5 오후):
  - E2E API 호출 검증 완료 (accuracy_grade: standard, 200 OK)
  - Depth Anything 브라우저 추론 실기 완료 (WASM 8.9초, WebGL int64 미지원 → 비동기 전환)
  - Depth 추출 보정 (11점 프로파일 + 기하 보정 계수 shoulder×3.0, waist×7.0)
  - 정책 회귀 5항목 통과
- **진행 중 (3/5 저녁 ~ 3/6)**:
  - GT 벤치마크 준비: MAE 산출 스크립트 + Depth 세션 프리로드 + AR 사전 조사
  - GT 벤치마크 실행 (3/6 예정): 줄자 실측 vs 시스템 측정
  - 1-step 전환 Go/No-Go 판정 (GT 결과 의존)

---

## 1) 이번 스프린트 작업명

`검증 + accuracy_grade 리팩토링 + Depth Anything 통합 스프린트`

## 2) 작업 목적

- 이전 스프린트에서 문서만 갱신되고 실행되지 않은 항목(P0 실기, GT, Depth PoC)을 검증한다.
- AR 전환에 따른 accuracy_grade 리팩토링을 실행하여 코드와 기획 문서를 동기화한다.
- Depth Anything Small ONNX를 실제 브라우저에 통합하여 시뮬레이션 코드를 교체한다.
- 리팩토링 완료 후 전체 회귀 테스트를 통과시킨다.

## 3) 범위 (In Scope)

### Step A. P0 실기 검증 (즉시, 블로커)

- `captureStep` 미선언 수정(P0-1)의 브라우저 실동작 확인
- front→side 전환 시 `quality-gate-pass` 발화 확인(P0-2)
- `FIRST_FRAME_RECEIVED` → `FIRST_FRAME_TIMEOUT` 자동 복구 시퀀스 확인
- end-to-end: front+side → API 호출 → 결과 표시 성공

### Step B. accuracy_grade 리팩토링 (핵심 코드 변경)

#### B-1. 계약 스키마 변경 (contracts.py)

- `WEBCAM_ACCURACY_MODE_STRICT_1PCT` → `WEBCAM_ACCURACY_GRADE_*` 상수 전환
  - `premium` / `standard` / `estimate` 3등급
- `WebcamBodyScalePolicyInputV1.accuracy_mode` 패턴 변경
  - `r"^(balanced|strict_1pct)$"` → `r"^(premium|standard|estimate)$"`
- `WebcamBodyScaleMetaV1` 필드 교체
  - `accuracy_mode` → `accuracy_grade`
  - `strict_1pct_gate_passed` → `accuracy_grade_met: bool`
  - `target_relative_error_pct` → 삭제 또는 deprecated
- `WebcamBodyScaleEstimateV1` 필드 교체
  - `per_sample_each_metric_pass` → `accuracy_grade_met: bool`
  - `target_relative_error_pct` → 삭제 또는 deprecated
- `WebcamBodyScaleMeasurementV1` validator 갱신
  - L793-795: `per_sample_each_metric_pass` 검증 → `accuracy_grade_met` 검증

#### B-2. 서비스 로직 변경 (service.py)

- 임포트 및 상수 교체 (L26-27)
- `_resolve_webcam_policy()` 등급 판정 로직 구현
  - premium: Track S(센서) + ref_height 입력 + 전체 게이트 통과
  - standard: Track W + ref_height 입력 + Depth 보조
  - estimate: ref_height 미입력 또는 Path B/C
- `strict_1pct_gate_passed` 계산 로직(L668-679) → `accuracy_grade_met` 판정 로직으로 교체
- confidence_threshold 분기(L721) → 등급별 임계값 매핑
  - premium: 0.90, standard: 0.70, estimate: 0.55
- 측정 상태 판정(L1009) → accuracy_grade 기반 reject/pass 로직
- 출력 구성(L1087) → 새 필드명 반영

#### B-3. 프론트엔드 변경 (app.js)

- `BODY_SCALE_BETA` 설정(L2675-2704) 교체
  - `ACCURACY_MODE: "strict_1pct"` → `ACCURACY_GRADE: "standard"` (기본값)
  - `TARGET_RELATIVE_ERROR_PCT` 제거
  - `STRICT_*` 임계값 → 등급별 임계값 테이블로 구조화
- 게이트 판정(L4321, 4369, 4394) → accuracy_grade 기반 분기
- API 페이로드(L4490-4513) `policy.accuracy_mode` → `policy.accuracy_grade`
- 이벤트 로깅(L4550-4587) → accuracy_grade 필드 반영

#### B-4. 테스트 갱신 (tests/)

- test_webcam_body_scale.py 픽스처 교체
  - `accuracy_mode="strict_1pct"` → `accuracy_grade="standard"`
  - `per_sample_each_metric_pass` → `accuracy_grade_met`
- 등급별 시나리오 테스트 추가
  - premium 등급 통과/실패 케이스
  - standard 등급 통과/실패 케이스
  - estimate 등급 (항상 통과, 정확도 낮음)
- 전체 회귀: `python -m pytest contract_api/tests -q` 통과 확인
- 구문 검증: `node --check webcam-baseline/app.js` 통과 확인

### Step C. Depth Anything 실제 통합

- Depth Anything V2 Metric Indoor Small ONNX 모델 파일 확보
- app.js `runDepthBenchmarkForCurrentFrame()`(L4281-4309) → 실제 ONNX Runtime Web 추론으로 교체
  - `ort.InferenceSession.create()` → depth map 텐서 출력
  - 어깨/허리 키포인트 좌표에서 차등 depth 추출
- service.py의 기존 `_estimate_ellipse_circumference_from_width_depth()` 호출 경로 연결
  - 프론트에서 `depth_meta.shoulder_depth_cm`, `depth_meta.waist_depth_cm` 전송
  - 서비스에서 depth_cm이 있으면 고정 ratio 대신 실측값 사용 (이미 분기 존재: L800-823)
- 추론 시간 측정: 목표 ≤ 500ms
- 고정 depth_ratio(0.65/0.75) vs depth 실측값 비교 로그 수집

### Step D. GT 벤치마크

- 줄자 측정 항목 확정: 키, 어깨 너비, 허리 너비, 상의 기장, 인심
- 5명 × 3회 = 15세트 줄자 실측 GT 수집
- 시스템 측정값(리팩토링 완료 후) 수집: 동일 5명 × 3회
- 부위별 MAE, 최대 오차, 편향(bias) 산출
- Standard 등급 달성 여부 판정: 핵심 치수 MAE ≤ 2.0cm, 둘레 MAE ≤ 3.5cm
- 미달 항목 보정 방향 정리

### Step E. 1-step 전환 판단 + 정책 회귀

- Depth 기반 둘레 MAE가 고정 ratio 대비 개선 확인 여부
- 개선 확인 시: 2-step → 1-step 전환 구현
  - `captureStep` "side" 상태 제거 (app.js L2771, 3340-3390, 4429-4451)
  - side 관련 UI/임계값 제거 (updateCaptureStepUI, isSideStep 분기)
  - API 페이로드 `alignment_side` 처리 (빈 객체 또는 optional)
- 정책 회귀 3항목: 원본 프레임 0건, TTL 24h, SCHEMA_MISMATCH fail-fast

### Step F. 폐기 문서 정리

- `SWIFTTRY_API_SPEC.md` → `docs/archive/deprecated-2026-03-05/`로 이동
- `planning.md`, `virtual-tryon-planning.md` → 동일 아카이브로 이동
- R1-R4 규칙 명칭 정리: contracts.py의 R1-R4는 캡처 품질 규칙(유지), 기획 문서의 R1-R4는 의류 세그멘테이션(폐기) — 혼동 방지 주석 추가

## 4) 비범위 (Out of Scope)

- AR 2D 오버레이 렌더링 구현 (Phase 3)
- TRELLIS.2 3D 의류 생성 (Phase 3 후반)
- SMPL-X 바디 모델 통합 (Phase 4)
- 센서 하드웨어 통신 (Step A~E 완료 후 착수)
- contract_version v2 분리 (이번 스프린트는 v1 in-place 수정)

## 5) 작업 순서 및 의존관계

```
Step A: P0 실기 검증 ─────────────────────────────────┐
  (블로커: 기본 파이프라인 동작 확인)                      │
                                                        ▼
Step B: accuracy_grade 리팩토링 ──────────────────────┐
  B-1: contracts.py 스키마 변경                         │
  B-2: service.py 로직 변경                             │ 의존
  B-3: app.js 프론트엔드 변경                           │
  B-4: 테스트 갱신 + 전체 회귀 통과                     │
                                                        ▼
Step C: Depth Anything 실제 통합 ─────────────────────┐
  (B 완료 후: accuracy_grade가 depth 사용 여부에 영향)    │ 의존
                                                        ▼
Step D: GT 벤치마크 ──────────────────────────────────┐
  (C 완료 후: 리팩토링된 코드 + depth 통합 상태에서 측정)  │ 의존
                                                        ▼
Step E: 1-step 전환 판단 + 정책 회귀
  (D 완료 후: GT 결과 기반 판단)

Step F: 폐기 문서 정리 (병행 가능)
```

## 6) 완료 기준 (DoD)

- P0 수정이 브라우저에서 동작 확인되고, front/side 양 단계 측정이 end-to-end 성공한다.
- `strict_1pct` 참조가 코드베이스에서 0건이고, `accuracy_grade` 체계로 전면 전환된다.
- `python -m pytest contract_api/tests -q` 전체 통과 (리팩토링 후 새 테스트 포함).
- `node --check webcam-baseline/app.js` 통과.
- Depth Anything Small 추론이 브라우저에서 500ms 이내에 완료되고, 실제 depth_cm이 API에 전달된다.
- GT 벤치마크 15세트 기반 부위별 MAE 리포트가 생성되고 Standard 등급 판정이 가능하다.
- 1-step 전환 Go/No-Go 판정이 근거와 함께 문서화된다.
- SWIFTTRY_API_SPEC.md, planning.md, virtual-tryon-planning.md가 archive로 이동된다.

## 7) AR 2D 오버레이 MVP 착수 조건 (Go Gate)

- P0 실기 검증 완료
- accuracy_grade 리팩토링 완료 + 전체 회귀 통과
- Depth Anything 실제 통합 완료
- GT 벤치마크 15세트 이상 수집 및 MAE 리포트 생성
- Standard 등급(핵심 ±2cm) 달성 또는 보정 방향 확정
- 1-step 전환 Go/No-Go 판정 완료
- 정책 회귀 3항목 통과
- 폐기 문서 아카이브 완료

## 8) 기존 항목 상태 변경

### 폐기 (AR 전환으로 불필요)

- ~~Day 9~10: rembg 의류 캐시 선계산~~ → AR 의류 에셋으로 대체
- ~~Day 11~12: R1~R4 폴백 규칙 엔진~~ → AR에서 재정의
- ~~Day 13~14: SwiftTry 경계 아티팩트 E2E~~ → 폐기
- ~~Day 15~17: SwiftTry 연동 리허설~~ → 폐기
- ~~`strict_1pct` 정확도 모드~~ → `accuracy_grade` 등급으로 대체 **(이번 스프린트 실행)**
- ~~운영 검증 ±1% 판정표 수집(20/20/10)~~ → GT 벤치마크로 대체
- ~~Meshy AI 단독 3D 생성~~ → TRELLIS.2 기반 재설계

### 유지

- 캡처 루프 안정화 (P0 실기 검증)
- 품질 게이트 / 프레이밍 게이트
- 계약 검증 계층 (SCHEMA_MISMATCH)
- 개인정보/보안 정책
- R1-R4 캡처 품질 규칙 (contracts.py — 의류 세그멘테이션 R1-R4와는 별개)

## 9) 문서 동기화 대상

- `plan.md`: 이번 스프린트 완료 후 Phase 2B 상태 갱신
- `docs/checklist.md`: 리팩토링 항목 추가, 검증 항목 구체화
- `docs/history.md`: §32 코드 감사 + 리팩토링 계획 기록
