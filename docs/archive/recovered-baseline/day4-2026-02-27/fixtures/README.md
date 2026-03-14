# Day4~5 fixture 인덱스

- `valid/capture_quality/`: Day2 Chrome/Edge 로그 8건 기반 정상 fixture
- `valid/fallback_decision/`: `FallbackDecisionV1` 정상 fixture
- `valid/preprocess_bundle/`: `PreprocessBundleV1` 정상 fixture
- `invalid/capture_quality/`: 필수 누락/타입/enum/버전/상호일관성 실패 fixture
- `invalid/fallback_decision/`: rule hit 조건 위반 fixture
- `invalid/preprocess_bundle/`: 파일 경로 계약 위반 fixture
