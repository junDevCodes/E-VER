# 브라우저 실측 런북 (실행자용)

## 0) 목적

- 이 문서는 실행자가 **30분 내에 재현 가능한 절차**로 실측 기능을 검증하기 위한 가이드다.
- 기준 범위:
  - 정면->측면 필수 2-step (Mode A 실시간)
  - 사진 정면+측면 2장 업로드 (Mode B)
  - full33 랜드마크 점, 척추 가상점, 프리뷰 미러, 포즈 복구, 백엔드 A/B 벤치, 의류 외곽 지표

---

## 1) 사전 준비 (3분)

1. API 서버 실행
   - `python -m uvicorn contract_api.main:app --reload`
   - `http://127.0.0.1:8000/healthz` -> `{"status":"ok"}`
2. 프론트 실행
   - `python -m http.server 5500`
   - `http://localhost:5500/webcam-baseline/`
3. 환경 고정
   - 브라우저: Chrome 또는 Edge Desktop
   - 해상도: 1280x720
   - 카메라 거리/각도: 테스트 중 변경 최소화

### 1.1 로그 오류 빠른 판독

- `GET /webcam-baseline/`, `GET /webcam-baseline/app.js`, `GET /webcam-baseline/styles.css`가 `200/304`면 앱 본체 로딩은 정상이다.
- 아래 404는 브라우저 자동 요청일 가능성이 높아 기능 장애로 바로 판단하지 않는다.
  - `GET /favicon.ico`
  - `GET /.well-known/appspecific/com.chrome.devtools.json`
- 반대로 실제 장애는 보통 아래 형태로 관찰된다.
  - `/api/v1/contracts/body-scale/webcam-measure` 응답 `422 Unprocessable Entity`
  - 프론트 콘솔의 API 응답 본문에 `code=SCHEMA_MISMATCH`

---

## 2) 30분 실행 시나리오

## A. 기본 측정 플로우 (10분)

1. Mode A(실시간)에서 키(필수)와 체중(선택) 입력
2. `STEP 1/2`에서 정면 정렬 후 캡처
3. `STEP 2/2`에서 측면 정렬 후 캡처+측정
4. 아래 항목 확인
   - 상태가 PASS
   - 어깨/허리 너비·둘레, 팔/다리/몸통/인심 길이 표시
   - `body_parts.shoulder.depth_cm`, `body_parts.waist.depth_cm` 존재
   - NaN/undefined/빈 값 없음

기대 결과:
- 정면은 대자형 템플릿, 측면은 프로필 템플릿으로 단계 전환이 정상 동작한다.

## B. 시각/트래킹 품질 점검 (7분)

1. 트래킹 시작 전: 템플릿 오버레이 노출 확인
2. 트래킹 안정 시: 템플릿 숨김 + 동적 오버레이(점/선) 노출 확인
3. 랜드마크 점 개수가 full33으로 증가되어 보이는지 확인
4. 척추 가상점(`neck/chest/spine/pelvis`)과 연결선 표시 확인
5. 프리뷰가 좌우 반전(거울 모드)인지 확인
6. 잠시 프레임 이탈 후 복귀해 자동 재감지 동작 확인

기대 결과:
- 짧은 miss(1~3프레임)에서 즉시 해제되지 않고, 복귀 시 측정 플로우 재진입이 가능하다.

## C. 민감도/회귀 점검 (8분)

1. 키만 변경(예: 170 -> 176)
   - 기대: 너비/둘레/길이가 단조 증가
2. 체중만 변경(예: 60 -> 80)
   - 기대: 둘레 중심으로 증가, 너비/길이는 큰 변화 없음
3. 프레이밍 실패 유도(머리 또는 발 이탈)
   - 기대: `BODY_OUT_OF_FRAME`
4. 계약 오류 payload 전송
   - 기대: HTTP 422 + `SCHEMA_MISMATCH`
   - 확인: 응답 본문의 `details[].field`, `details[].reason`으로 누락/타입 오류 필드를 즉시 특정
5. 극단 환경(저조도/강한 블러) 유도
   - 기대: 측정 결과 `NOT_MEASURABLE` 반환

## D. 로그/메타 점검 (5분)

1. 런타임 로그의 스키마 버전 확인
   - 기대: `capture-runtime-v5`
2. 측정 이벤트 확인
   - `BODYSCALE_BETA_MEASURED` (eventSchemaVersion `v4`)에 측정값 포함
   - 캡처 시작 직후 이벤트 확인:
     - `CAPTURE_START_REQUESTED`
     - `CAPTURE_LOOP_STARTED`
     - `FIRST_FRAME_RECEIVED` (정상)
     - `FIRST_FRAME_TIMEOUT` (이상/복구)
3. 백엔드 벤치 필드 확인
   - `poseBackend`, `detectLatencyMs`, `poseBenchmark`
   - `yolo_person_roi_pose`는 실험용 ROI 백엔드 경로로 해석
4. depth 메타 확인
   - `webcam_meta.depth_latency_ms`
   - 필요 시 `webcam_meta.depth_model_variant`가 Base fallback 반영
5. 포즈 복구 이벤트 확인
   - `POSE_RECOVERY_STARTED`, `POSE_RECOVERY_SUCCESS` 또는 `POSE_RECOVERY_FAILED`

## D-1. `gate=waiting` 고착 트리아지 (신규, 2분)

1. `캡처 시작` 후 2초 내 `FIRST_FRAME_RECEIVED` 발생 여부 확인
   - 발생함: 루프 정상 진입, waiting은 안정화 구간 가능성 높음
   - 미발생 + `FIRST_FRAME_TIMEOUT`: 루프/프레임 수신 이슈
2. `FIRST_FRAME_TIMEOUT`의 `recoveryAction` 확인
   - `FALLBACK_TO_RAF`: `requestVideoFrameCallback` 무응답으로 자동 폴백
   - `STREAM_RETRY`: 폴백 이후에도 첫 프레임 미수신으로 스트림 재요청
3. 수동 복구 기준
   - `FIRST_FRAME_RECOVERY_FAILED` 또는 `CAPTURE_LOOP_STALLED`이면 `권한 재요청` 1회 수행
4. 판정 포인트
   - 첫 프레임이 살아나면 `luma/blur` 또는 `rejectCode`가 손가림/조도 변화에 따라 즉시 변해야 함

## E. 422(`SCHEMA_MISMATCH`) 원인 추적 절차 (실패 시 즉시 수행, 2분)

1. 브라우저 DevTools -> Network에서 `POST /api/v1/contracts/body-scale/webcam-measure` 선택
2. Response JSON의 `details[]`를 확인하고 아래 두 필드를 기록
   - `field`: 어떤 입력 필드가 문제인지
   - `reason`: 누락/형식/상호일관성 위반 원인
   - (자동 수집) 런타임 로그의 `BODYSCALE_API_ERROR` 이벤트에도 동일 `details[].field/reason`가 기록되는지 확인
3. 런타임 payload와 대조
   - strict 모드(`strict_1pct`)에서 누락이 잦은 필드:
     - `policy`, `quality_gate`
     - `alignment_front.temporal_window_size` (temporal fusion 사용 시 필수)
4. 재시도 기준
   - 필수 필드 보정 후 동일 조건으로 1회 재측정
   - 동일 field/reason 재발 시 버그로 분류해 이슈 등록

---

## 3) 빠른 합격 기준

- 기능 PASS 4건: Chrome/Edge x Mode A/Mode B
- reject/계약 회귀: `BODY_OUT_OF_FRAME`, `SCHEMA_MISMATCH`
- 품질 기능: full33, 척추 가상점, 미러 프리뷰, 포즈 복구
- 백엔드/메타: `poseBackend`, `poseBenchmark`, depth latency/fallback 확인
- 정확도 기준:
  - all_parts / per-sample-each-metric `±1%`
  - 극단 환경은 측정 대신 `NOT_MEASURABLE`
  - MAE(`너비<=2.5cm`, `둘레<=4.0cm`)는 보조 지표

---

## 4) 결과 기록 템플릿 (복붙용)

```md
### 브라우저 실측 실행 결과
- 날짜:
- 실행자:
- 브라우저/버전:
- 해상도:
- 모드: A / B

#### 기능 확인
- PASS/REJECT:
- 너비/둘레 표시:
- 길이(팔/다리/몸통/인심) 표시:
- full33 랜드마크:
- 척추 가상점/라인:
- 프리뷰 미러:

#### 민감도
- 키 변경 반영:
- 체중 변경 반영:

#### 회귀/로그
- BODY_OUT_OF_FRAME:
- SCHEMA_MISMATCH(422):
- log schema version(capture-runtime-v5):
- BODYSCALE event schema version(v4):
- poseBackend/poseBenchmark:
- depth latency/fallback:
- pose recovery events:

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
