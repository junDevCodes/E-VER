# Day4~5 FastAPI 계약 검증 계층 구현 리포트 (2026-02-27)

## 1) 작업 범위

- 대상: Phase 2 Day4~5 (FastAPI 계약 검증 계층)
- 구현 위치: `contract_api/`
- fixture/매트릭스: `docs/archive/day4-2026-02-27/fixtures/`, `docs/archive/day4-2026-02-27/logs/contract-validation-matrix-2026-02-27.md`

## 2) 구현 결과 요약

- `CaptureQualityResultV1`, `FallbackDecisionV1`, `PreprocessBundleV1`를 Pydantic 모델로 고정했다.
- 모든 검증 실패를 `SCHEMA_MISMATCH` 단일 응답 코드로 통합했다.
- `contract_version="v1"` 고정 검증을 3개 스키마 전부에 적용했다.
- `capture-quality` 검증 성공 시 다음 단계 표준 객체(`fallback_decision`, `preprocess_bundle`)를 정규화해 반환하도록 연결했다.
- Day2 Chrome/Edge 로그 8건을 정상 fixture로 변환해 회귀 테스트에 연결했다.

## 3) 스키마 정의 (필수/옵션/파생)

### A. `CaptureQualityResultV1`

필수 필드:

- `contract_version` (`"v1"` 고정)
- `gate.status`, `gate.reject_code`, `gate.stable_pass_count`, `gate.threshold_n`
- `quality.kp_conf_mean`, `quality.motion_score`, `quality.luma_mean`, `quality.blur_score`
- `trigger.fired`, `trigger.trigger_type`, `trigger.fired_at`
- `metadata.source_log`, `metadata.exported_at`, `metadata.observed_at`, `metadata.browser_label`, `metadata.user_agent`, `metadata.resolution`, `metadata.runtime_schema_version`, `metadata.scenario`

상호 일관성 규칙:

- `gate.status="pass"` 이면 `trigger.fired=true`, `reject_code=NONE`, `stable_pass_count>=threshold_n`
- `gate.status="reject"` 이면 `trigger.fired=false`, `reject_code!=NONE`

### B. `FallbackDecisionV1`

필수 필드:

- `contract_version` (`"v1"` 고정)
- `fallback`
- `rule_hits` (`R1~R4` enum)
- `reason_codes`
- `confidence` (0.0~1.0)

상호 일관성 규칙:

- `fallback=true` 이면 `rule_hits` 최소 2개
- `fallback=false` 이면 `rule_hits` 2개 이상 불가
- `rule_hits` 중복 불가

### C. `PreprocessBundleV1`

필수 필드:

- `contract_version` (`"v1"` 고정)
- `trace_id`, `sample_id`
- `artifacts.video_path`, `artifacts.masked_video_path`, `artifacts.mask_video_path`, `artifacts.dwpose_video_path`, `artifacts.test_pairs_path`
- `pose_meta.fps`, `pose_meta.resolution`

옵션 필드:

- `pose_meta.frame_count`
- `human_parse_uri`, `cloth_mask_uri`

상호 일관성 규칙:

- `video*` 경로는 MP4 패턴(`videos*/*.mp4`)만 허용
- `test_pairs_path`는 `test_pairs.txt`만 허용
- 모든 MP4 파일명은 `sample_id`와 일치해야 함

## 4) FastAPI 엔드포인트

- `POST /api/v1/contracts/capture-quality/validate`
- `POST /api/v1/contracts/fallback-decision/validate`
- `POST /api/v1/contracts/preprocess-bundle/validate`

오류 응답 포맷(고정):

```json
{
  "code": "SCHEMA_MISMATCH",
  "message": "Contract schema mismatch",
  "details": [
    {
      "field": "quality.motion_score",
      "reason": "Input should be a valid number",
      "type": "float_type"
    }
  ]
}
```

## 5) 테스트 결과

실행:

```bash
python -m pytest contract_api/tests -q
```

결과:

- `7 passed in 0.41s`

상세 케이스는 `docs/archive/day4-2026-02-27/logs/contract-validation-matrix-2026-02-27.md`에 기록했다.

## 6) Day6~9 인계 포인트

- `fallback_decision.rule_hits`는 Day6~7 캐시/판정 연계 키로 그대로 사용 가능
- `preprocess_bundle.artifacts`는 Day10+ SwiftTry 경계(`videos*`, `test_pairs.txt`)와 직접 연결 가능
- `SCHEMA_MISMATCH` 단일 코드 체계를 유지하면 이후 단계에서 재시도 정책을 단순화할 수 있다
