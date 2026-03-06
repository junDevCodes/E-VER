# BodyScale Operational Validation Report

- generated_at_utc: `2026-03-04T15:02:05.224052+00:00`
- log_schema_target: `capture-runtime-v5`
- measure_event_schema_target: `v4`

## 1) Runtime Log Ingestion

- files_total: `1`
- files_loaded: `1`
- files_parse_failed: `0`
- files_without_logs: `0`
- schema_v5_files: `0`
- schema_other_files: `1`
- BODYSCALE_BETA_MEASURED events(raw): `5`
- BODYSCALE_BETA_MEASURED deduped_by_sample_id: `0`
- BODYSCALE_API_ERROR(SCHEMA_MISMATCH): `0`

## 2) Event Schema Integrity

| eventSchemaVersion | count |
|---|---:|
| `missing` | 5 |

## 3) Environment Sample Matrix

| environment | total | pass | reject | NOT_MEASURABLE | pass_ratio | min_required | sample_gate |
|---|---:|---:|---:|---:|---:|---:|---|
| `standard_indoor` | 0 | 0 | 0 | 0 | n/a | 20 | FAIL |
| `varied_indoor` | 0 | 0 | 0 | 0 | n/a | 20 | FAIL |
| `extreme` | 0 | 0 | 0 | 0 | n/a | 10 | FAIL |
| `unknown` | 5 | 5 | 0 | 0 | 100.0% | - | - |

## 4) Mode Distribution

| mode | total | pass | reject | pass_ratio |
|---|---:|---:|---:|---:|
| `live` | 4 | 4 | 0 | 100.0% |
| `unknown` | 1 | 1 | 0 | 100.0% |

## 5) Per-Sample ±1% Judgement

- No GT-filled measurement CSV provided. Per-sample ±1% judgement is not computed yet.
- Fill `measurement-samples-template.csv` -> `measurement-samples.csv`, then rerun this script with `--measurement-csv`.

## 6) MAE (Auxiliary)

| metric | mae_cm | target_cm | target_met |
|---|---:|---:|---|
| `n/a` | n/a | - | - |

## 7) SCHEMA_MISMATCH Top-N (field/reason)

| rank | field | reason | count |
|---:|---|---|---:|
| 1 | `n/a` | `n/a` | 0 |

## 8) strict_1pct Reject Reason Signals

| rank | reason | count |
|---:|---|---:|
| 1 | `n/a` | 0 |

## 9) Day9~12 Go Gate Snapshot

| gate | status | evidence |
|---|---|---|
| Sample matrix 20/20/10 | `FAIL` | standard=0, varied=0, extreme=0 |
| Per-sample ±1% report | `FAIL` | evaluated_samples=0 |
| Extreme -> NOT_MEASURABLE | `FAIL` | extreme_total=0, extreme_pass=0, extreme_not_measurable=0 |
| 422 field/reason Top-N | `FAIL` | unique_fields=0 |
| Policy regression (frame=0, TTL24h, fail-fast) | `PENDING_MANUAL` | manual verification required |
