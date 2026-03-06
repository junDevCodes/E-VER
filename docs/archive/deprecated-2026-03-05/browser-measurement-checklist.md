# 브라우저 실측 시나리오 및 체크리스트 (제출용)

## 1) 목적

- 사용자가 로컬에서 직접 실행해 측정 기능을 검증하고 증적을 남길 수 있도록 한다.
- 검증 범위:
  - Mode A(실시간 정면->측면 2-step), Mode B(사진 정면+측면 2장)
  - 너비/둘레/길이 산출
  - 트래킹 안정화(full33, 척추 가상점, 복구 로직)
  - A/B 백엔드 벤치 로그
  - 의류 외곽 보정 지표

---

## 2) 사전 준비

- 브라우저: Chrome Desktop, Edge Desktop
- 해상도: 1280x720
- API 서버:
  - `python -m uvicorn contract_api.main:app --reload`
  - `GET /healthz` -> `{"status":"ok"}`
- 프론트:
  - `python -m http.server 5500`
  - `http://localhost:5500/webcam-baseline/`
- 입력 정책:
  - 키(cm) 필수
  - 체중(kg) 선택
- 증적 저장 권장:
  - 스크린샷/로그: `docs/archive/day6-2026-03-02/logs/browser-validation/`
  - MAE 집계 CSV: `docs/archive/day6-2026-03-02/logs/browser-validation/measurement-samples.csv`

---

## 3) 실행 매트릭스

| ID | 목적 | 기대 결과 |
|---|---|---|
| A1 | Chrome Mode A 기본 PASS | front/side ready, PASS |
| A2 | Edge Mode A 기본 PASS | Chrome과 동일 |
| B1 | Chrome Mode B PASS | 사진 측정 PASS |
| B2 | Edge Mode B PASS | Chrome과 동일 |
| C1 | 키 민감도 | 키 증가 시 너비/둘레/길이 단조 증가 |
| C2 | 체중 민감도 | 둘레 중심 변화, 너비/길이 변화 작음 |
| D1 | 프레이밍 실패 | `BODY_OUT_OF_FRAME` |
| D2 | 계약 fail-fast | HTTP 422 + `SCHEMA_MISMATCH` |
| E1 | 정확도 산출 | per-sample-each-metric ±1% |
| F1 | depth 지연 게이트 | `depth_latency_ms` 확인 + fallback 반영 |
| G1 | 포즈 복구 | `POSE_RECOVERY_*` 이벤트 확인 |
| G2 | 가이드 전환 | front 대자/side 프로필 전환 |
| G3 | 템플릿-트래킹 전환 | 트래킹 시 템플릿 숨김, 상실 시 복귀 |
| G4 | 점 확장+미러 | full33 + 프리뷰 좌우 반전 |
| G5 | 척추+균형 추적 | spine 가상점/라인 + 단발 miss 완화 |
| H1 | 백엔드 A/B 벤치 | `poseBackend`, `poseBenchmark` 누적 |
| H2 | 의류 외곽 지표 | `clothing_*`, `outline_confidence` 출력 |

참고:
- `yolo_person_roi_pose`는 현재 **실험용 ROI 백엔드 경로**로 운용한다.

---

## 4) 필수 체크리스트 (출시 전)

- [ ] Chrome Mode A PASS
- [ ] Edge Mode A PASS
- [ ] Chrome Mode B PASS
- [ ] Edge Mode B PASS
- [ ] 어깨/허리 너비·둘레 수치 표시
- [ ] 좌/우 팔·다리·몸통·인심 길이 표시
- [ ] `body_parts.shoulder.depth_cm`, `body_parts.waist.depth_cm` 표시
- [ ] 키 변경 시 값 단조 증가 확인
- [ ] 체중 변경 시 둘레 중심 변화 확인
- [ ] `BODY_OUT_OF_FRAME` reject 확인
- [ ] `SCHEMA_MISMATCH` 422 확인
- [ ] 포즈 분실 후 재감지/복구(`POSE_RECOVERY_*`) 확인
- [ ] 대자형(front)/프로필(side) 템플릿 전환 확인
- [ ] 트래킹 시작 시 템플릿 숨김 + 점/선 오버레이 표시 확인
- [ ] 트래킹 상실 시 템플릿 복귀 확인
- [ ] full33 랜드마크 점 표시 확인
- [ ] 척추 가상 점/라인(`neck/chest/spine/pelvis`) 표시 확인
- [ ] 프리뷰 거울 모드(좌우 반전) 확인
- [ ] 런타임 로그 스키마 `capture-runtime-v5` 확인
- [ ] 캡처 시작 직후 `CAPTURE_START_REQUESTED` -> `CAPTURE_LOOP_STARTED` 순서 확인
- [ ] 2초 내 `FIRST_FRAME_RECEIVED` 기록 확인(미기록 시 `FIRST_FRAME_TIMEOUT` 자동 복구 동작 확인)
- [ ] 측정 이벤트 `BODYSCALE_BETA_MEASURED`의 `eventSchemaVersion=v4` 확인
- [ ] `poseBackend`, `detectLatencyMs`, `poseBenchmark` 로그 확인
- [ ] depth latency/fallback 메타 확인
- [ ] 의류 외곽 보정 필드(`clothing_shoulder_width_cm`, `clothing_inseam_length_cm`, `outline_confidence`) 확인
- [ ] `strict_1pct` 정책 모드에서 `policy/quality_gate/temporal_*` payload 반영 확인
- [ ] 극단 환경 시 `NOT_MEASURABLE` 코드/메시지 명시 반환 확인
- [ ] 서버 로그에서 `/webcam-baseline/*` 요청이 200/304인지 확인(앱 본체 로딩 정상 판정 기준)
- [ ] `GET /favicon.ico`, `GET /.well-known/appspecific/com.chrome.devtools.json` 404는 자동 요청 노이즈로 분리 기록
- [ ] `422 SCHEMA_MISMATCH` 발생 시 `details[].field/reason`으로 원인 필드까지 기록
- [ ] `BODYSCALE_API_ERROR` 이벤트에 `httpStatus/errorCode/details[].field/reason` 자동 기록 확인
- [ ] 웹캠 손가림/노출 변화 시 `luma/blur` 또는 `rejectCode`가 즉시 변화하는지 확인(루프 생존 판정)

---

## 5) 선택 체크리스트 (심화)

- [ ] 다중 대상 배경 통과 시 A/B 단절(`lostFrames`) 비교
- [ ] A/B 평균 재획득(`avgReacquireMs`) 비교
- [ ] side 단계에서 척추축 경고 문구/리젝트 빈도 기록
- [ ] 10초 구간 단발 miss(1~3프레임)에서 오버레이 급해제 여부 기록
- [ ] 정책 점검: 원본 프레임 영구 저장 0건 확인
- [ ] 정책 점검: 사용자 유래 중간 산출물 TTL 24h 정책 확인

---

## 6) 정확도 검증 절차 (±1% 기준)

데이터 수집:
- 최소 30샷 권장(또는 10명 이상)
- 각 샷에 GT/Pred/환경등급/메타 기록
  - GT: all_parts(너비/길이/둘레)
  - Pred: UI 측정값
  - 환경: `standard_indoor | varied_indoor | extreme`
  - 메타: 브라우저, 모드, 키/체중, 거리/조명

샘플별 계산:
- `relative_error_pct = |Pred - GT| / GT * 100`
- 각 샘플, 각 지표가 `relative_error_pct <= 1.0` 인지 판정

최종 목표:
- 표준 실내: 측정 성공 + 전 지표 `±1%`
- 다양한 실내: 측정 성공 + 전 지표 `±1%`
- 극단 환경: 측정 중단 + `NOT_MEASURABLE` 명시 반환

보조 지표(추세 모니터링):
- 너비 MAE `<= 2.5cm`
- 둘레 MAE `<= 4.0cm`

---

## 7) 기록 템플릿 (복붙용)

```md
### 브라우저 실측 결과
- 날짜:
- 실행자:
- 브라우저/버전:
- 해상도:
- 모드: A / B
- 샘플 수:

#### 필수 기능
- PASS/REJECT:
- 어깨/허리 너비·둘레:
- 팔/다리/몸통/인심 길이:
- shoulder/waist depth:
- full33 점:
- spine 가상점/라인:
- 미러 프리뷰:

#### 민감도/회귀
- 키 변경 반응:
- 체중 변경 반응:
- BODY_OUT_OF_FRAME:
- SCHEMA_MISMATCH(422):

#### 로그/메타
- logSchemaVersion(capture-runtime-v5):
- BODYSCALE_BETA_MEASURED eventSchemaVersion(v4):
- poseBackend/detectLatencyMs/poseBenchmark:
- depth latency/fallback:
- pose recovery events:
- clothing outline fields:

#### 정확도
- per-sample-each-metric ±1% pass ratio:
- standard_indoor pass/fail:
- varied_indoor pass/fail:
- extreme -> NOT_MEASURABLE:
- Shoulder Width MAE(보조):
- Waist Width MAE(보조):
- Shoulder Circumference MAE(보조):
- Waist Circumference MAE(보조):
```
