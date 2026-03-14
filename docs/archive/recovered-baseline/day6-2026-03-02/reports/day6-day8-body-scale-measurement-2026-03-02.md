# Day6~8 BodyScale 측정 계층 1차 구현 리포트 (2026-03-02)

## 1) 작업 범위

- 대상: Phase 2 Day6~8 (BodyScale 측정 계층)
- 구현 위치: `contract_api/`
- fixture/매트릭스: `docs/archive/day6-2026-03-02/fixtures/`, `docs/archive/day6-2026-03-02/logs/body-scale-validation-matrix-2026-03-02.md`

## 2) 구현 결과 요약

- `BodyScaleInputV1`(입력)과 `BodyScaleMeasurementV1`(출력)을 Pydantic 모델로 고정했다.
- 정렬 게이트 정책(`상/하단 8%`, `N=15`)을 출력 계약에서 강제 검증하도록 고정했다.
- 센서 가용성 조건(`status=OK`, `age<=1000ms`, `distance/quality 존재`)을 단일 분기로 통합했다.
- 거리 범위(`1200~3000mm`) 이탈 시 `DISTANCE_OUT_OF_RANGE`를 즉시 반환하도록 고정했다.
- 신뢰도 산식과 임계값(`confidence>=0.70`)을 적용해 `BODY_SCALE_LOW_CONFIDENCE` 분기를 추가했다.
- `SCHEMA_MISMATCH` fail-fast 규약을 BodyScale 입력/출력 검증에도 동일하게 연결했다.

## 3) 계약 정의 (필수/옵션/파생)

### A. `BodyScaleInputV1`

필수 필드:

- `contract_version` (`"v1"` 고정)
- `sample_id`, `observed_at`, `frame_ts_ms`
- `alignment.head_y_ratio`, `alignment.foot_y_ratio`, `alignment.pixel_height_px`, `alignment.stable_pass_count`
- `sensor.ts_ms`, `sensor.distance_mm`, `sensor.quality`, `sensor.status`
- `calibration.focal_px`

상호 일관성 규칙:

- `alignment.foot_y_ratio > alignment.head_y_ratio`
- `sensor.status="OK"`면 `distance_mm`, `quality` 필수

### B. `BodyScaleMeasurementV1`

필수 필드:

- `contract_version` (`"v1"` 고정)
- `sample_id`, `observed_at`, `status`, `reject_code`
- `alignment.*` (밴드 비율, 연속 통과 수, in-band 판정, ready 상태)
- `sensor.*` (원본 ts/frame ts, age, timeout, 가용성, 거리/품질, 범위 판정)
- `estimate.*` (`focal_px`, `pixel_height_px`, `distance_mm`, `height_cm`, `confidence`, `confidence_threshold`)

정책 고정 규칙:

- `alignment.top_band_ratio=0.08`, `alignment.bottom_band_ratio=0.08`
- `alignment.threshold_n=15`
- `sensor.timeout_ms=1000`
- `estimate.confidence_threshold=0.70`

상태 일관성 규칙:

- `status=pass`면 `reject_code=NONE`, `alignment_ready=true`, `sensor_available=true`, `distance_in_range=true`, `height_cm 존재`, `confidence>=threshold`
- `status=reject`면 `reject_code!=NONE`
- reject code별 전제 조건:
  - `BODY_OUT_OF_FRAME` -> `alignment_ready=false`
  - `DISTANCE_SENSOR_UNAVAILABLE` -> `sensor_available=false`
  - `DISTANCE_OUT_OF_RANGE` -> `sensor_available=true` and `distance_in_range=false`
  - `BODY_SCALE_LOW_CONFIDENCE` -> 정렬/센서/거리 범위는 통과했지만 `confidence<threshold`

## 4) 추정 로직

높이 산식:

`height_cm = ((distance_mm * pixel_height_px) / focal_px) / 10`

신뢰도 산식:

- `alignment_factor = min(1.0, stable_pass_count / 15)`
- `distance_factor = clamp(1 - |distance_mm - 2100| / 900, 0, 1)`
- `confidence = clamp(0.50*sensor_quality + 0.30*alignment_factor + 0.20*distance_factor, 0, 0.99)`

분기 우선순위:

1. `BODY_OUT_OF_FRAME`
2. `DISTANCE_SENSOR_UNAVAILABLE`
3. `DISTANCE_OUT_OF_RANGE`
4. `BODY_SCALE_LOW_CONFIDENCE`
5. 통과 시 `status=pass`, `reject_code=NONE`

## 5) API 엔드포인트

- `POST /api/v1/contracts/body-scale/measure`
- `POST /api/v1/contracts/body-scale/validate`

## 6) 테스트/fixture 결과

실행:

```bash
python -m pytest contract_api/tests -q
```

결과:

- `10 passed in 0.44s`

세부 케이스는 `docs/archive/day6-2026-03-02/logs/body-scale-validation-matrix-2026-03-02.md`에 기록했다.

## 7) 반복 편차/기준 신장 오차(샘플)

- 동일 설정 샘플 거리 `1840/1850/1860mm` 기준 계산 신장: `167.82/168.74/169.65cm`
- 반복 편차(표준편차): `0.75cm`
- 기준 신장 `170.0cm` 가정 MAE: `1.26cm`

## 8) 잔여 작업

- 실제 `STM32L052K6T6` 시리얼 포트 연결/재연결 로직은 하드웨어 환경에서 별도 검증이 필요하다.
- Raspberry Pi 옵션 트랙은 동일 필드 계약 기준으로 브리지 어댑터만 추가하면 된다.
