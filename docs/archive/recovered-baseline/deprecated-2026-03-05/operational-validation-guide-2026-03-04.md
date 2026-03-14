# BodyScale 운영 검증 가이드 (2026-03-04)

## 0) 목적

- Day6~8 운영 검증 스프린트의 미완료 항목(판정표 자동화, 422 Top-N, Go 게이트 점검)을 반복 가능한 절차로 수행한다.
- 로그 입력을 `capture-runtime-v5` + `BODYSCALE_BETA_MEASURED(eventSchemaVersion=v4)`로 고정한다.
- 실행 결과를 Day9~12 착수 판단 근거로 바로 사용할 수 있게 표준 산출물을 생성한다.

---

## 1) 선행 조건

- 브라우저 측 코드 최신 반영
  - `webcam-baseline/app.js`
  - `BODYSCALE_API_ERROR` 이벤트가 로그에 기록되는 버전
- 로그 수집 경로 준비
  - 예시: `docs/archive/day6-2026-03-02/logs/browser-validation/`
- Python 실행 가능 환경

---

## 2) 1차 실행 (로그 기반 자동 리포트)

아래 명령으로 표본 수/환경 분포/422 Top-N 초안을 먼저 생성한다.

```bash
python docs/tools/bodyscale_ops_report.py \
  --input docs/archive/day6-2026-03-02/logs/browser-validation \
  --out-dir docs/archive/day6-2026-03-02/reports
```

생성 파일:

- `docs/archive/day6-2026-03-02/reports/bodyscale-operational-validation-report.md`
- `docs/archive/day6-2026-03-02/reports/measurement-samples-template.csv`
- `docs/archive/day6-2026-03-02/reports/schema-mismatch-topn.csv`

---

## 3) 2차 실행 (GT 포함 ±1%/MAE 계산)

1. `measurement-samples-template.csv`를 기반으로 GT 컬럼(`gt_*`)을 채운 `measurement-samples.csv`를 준비한다.
2. 아래 명령으로 ±1%/MAE를 포함한 최종 리포트를 생성한다.

```bash
python docs/tools/bodyscale_ops_report.py \
  --input docs/archive/day6-2026-03-02/logs/browser-validation \
  --out-dir docs/archive/day6-2026-03-02/reports \
  --measurement-csv docs/archive/day6-2026-03-02/reports/measurement-samples.csv
```

추가 생성 파일:

- `docs/archive/day6-2026-03-02/reports/per-sample-judgement.csv`

---

## 4) 검증/확인 가이드 (사용자 확인 필요 항목)

### A. 표본 수 충족 확인

- 리포트의 `Environment Sample Matrix`에서 아래 최소치 충족 여부 확인
  - `standard_indoor >= 20`
  - `varied_indoor >= 20`
  - `extreme >= 10`

### B. ±1% 판정표 확인

- `Per-Sample ±1% Judgement` 섹션에서 환경별 pass 비율 확인
- `per-sample-judgement.csv`에서 실패 샘플의 `error_pct_*` 열을 보고 원인 지표를 특정

### C. 극단 환경 안전 차단 확인

- `Environment Sample Matrix`에서 `extreme` 행 확인
  - `pass == 0`
  - `NOT_MEASURABLE == total`

### D. 422 원인 Top-N 확인

- `schema-mismatch-topn.csv` 상위 항목 확인
- 상위 원인 필드가 3개 이상인지 확인 후 백로그 등록

### E. 정책 회귀 수동 확인

아래 3개는 자동 계산으로 완전 검증되지 않으므로 수동 확인이 필요하다.

- 원본 프레임 영구 저장 0건
- 사용자 유래 산출물 TTL 24h 유지
- `SCHEMA_MISMATCH` fail-fast 유지

---

## 5) 검증/확인 체크리스트

- [ ] 로그 스키마가 `capture-runtime-v5`로 수집되었다.
- [ ] 측정 이벤트 스키마가 `eventSchemaVersion=v4`로 수집되었다.
- [ ] 422 발생 시 `BODYSCALE_API_ERROR` 이벤트에 `details[].field/reason`가 기록되었다.
- [ ] 환경 표본 수 `20/20/10`을 충족했다.
- [ ] `per-sample-judgement.csv`가 생성되었고 ±1% 통과/실패 근거를 설명할 수 있다.
- [ ] `extreme` 환경에서 측정 강행 없이 `NOT_MEASURABLE`로 차단됨을 확인했다.
- [ ] `schema-mismatch-topn.csv`에서 상위 원인 3개 이상을 식별하고 개선 백로그를 등록했다.
- [ ] MAE 보조 지표(어깨/허리 너비 <=2.5cm, 어깨/허리 둘레 <=4.0cm)를 확인했다.
- [ ] 정책 회귀 3항목(원본 저장 0건, TTL 24h, fail-fast)을 수동 점검했다.
- [ ] Go/No-Go 결론을 `docs/task.md`와 `plan.md`에 반영했다.
