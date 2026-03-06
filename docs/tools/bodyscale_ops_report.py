#!/usr/bin/env python3
"""Generate BodyScale operational validation artifacts from runtime logs.

This tool helps the Day6~8 operational verification sprint by automating:
- sample matrix aggregation (standard/varied/extreme)
- per-sample ±1% pass table generation (when GT CSV is provided)
- extreme environment NOT_MEASURABLE integrity checks
- SCHEMA_MISMATCH details(field/reason) Top-N aggregation
- Day9~12 Go-gate snapshot report generation
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SUPPORTED_LOG_SCHEMA = "capture-runtime-v5"
SUPPORTED_MEASURE_EVENT_SCHEMA = "v4"
TARGET_ENVIRONMENTS = ("standard_indoor", "varied_indoor", "extreme")
ENV_SAMPLE_MINIMUMS = {
    "standard_indoor": 20,
    "varied_indoor": 20,
    "extreme": 10,
}

METRIC_KEYS = (
    "shoulder_width_cm",
    "waist_width_cm",
    "shoulder_circumference_cm",
    "waist_circumference_cm",
    "arm_left_length_cm",
    "arm_right_length_cm",
    "leg_left_length_cm",
    "leg_right_length_cm",
    "torso_length_cm",
    "inseam_length_cm",
)

EVENT_TO_METRIC_KEY = {
    "shoulderWidthCm": "shoulder_width_cm",
    "waistWidthCm": "waist_width_cm",
    "shoulderCircumferenceCm": "shoulder_circumference_cm",
    "waistCircumferenceCm": "waist_circumference_cm",
    "armLeftLengthCm": "arm_left_length_cm",
    "armRightLengthCm": "arm_right_length_cm",
    "legLeftLengthCm": "leg_left_length_cm",
    "legRightLengthCm": "leg_right_length_cm",
    "torsoLengthCm": "torso_length_cm",
    "inseamLengthCm": "inseam_length_cm",
}

MAE_THRESHOLDS_CM = {
    "shoulder_width_cm": 2.5,
    "waist_width_cm": 2.5,
    "shoulder_circumference_cm": 4.0,
    "waist_circumference_cm": 4.0,
}


@dataclass
class SampleRecord:
    sample_id: str
    ts: str
    source_file: str
    mode: str
    status: str
    reject_code: str
    environment_grade: str
    accuracy_mode: str
    event_schema_version: str
    quality_gate_reasons: list[str]
    metrics: dict[str, float | None]


@dataclass
class SchemaMismatchRecord:
    sample_id: str
    ts: str
    source_file: str
    http_status: int | None
    details: list[dict[str, str]]


def parse_float(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        value_f = float(value)
        return value_f if math.isfinite(value_f) else None
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            value_f = float(text)
        except ValueError:
            return None
        return value_f if math.isfinite(value_f) else None
    return None


def to_ratio_text(numerator: int, denominator: int) -> str:
    if denominator <= 0:
        return "n/a"
    return f"{(numerator / denominator) * 100:.1f}%"


def status_label(ok: bool) -> str:
    return "PASS" if ok else "FAIL"


def resolve_input_files(inputs: list[str]) -> list[Path]:
    files: dict[Path, None] = {}
    for raw in inputs:
        path = Path(raw)
        if not path.exists():
            raise FileNotFoundError(f"Input path does not exist: {path}")
        if path.is_file():
            if path.suffix.lower() == ".json":
                files[path.resolve()] = None
            continue
        for candidate in path.rglob("*.json"):
            files[candidate.resolve()] = None
    return sorted(files.keys())


def normalize_string(value: Any, default: str) -> str:
    if isinstance(value, str):
        trimmed = value.strip()
        if trimmed:
            return trimmed
    return default


def normalize_quality_gate(raw_quality_gate: Any) -> tuple[str, list[str]]:
    if not isinstance(raw_quality_gate, dict):
        return "unknown", []
    environment_grade = normalize_string(
        raw_quality_gate.get("environment_grade"), "unknown"
    )
    raw_reasons = raw_quality_gate.get("reasons")
    reasons: list[str] = []
    if isinstance(raw_reasons, list):
        for reason in raw_reasons:
            if isinstance(reason, str):
                trimmed = reason.strip()
                if trimmed:
                    reasons.append(trimmed)
    return environment_grade, reasons


def parse_sample_event(
    entry: dict[str, Any], source_file: Path, fallback_id: str
) -> SampleRecord:
    sample_id = normalize_string(
        entry.get("sampleId") or entry.get("sample_id"), fallback_id
    )
    environment_grade, reasons = normalize_quality_gate(entry.get("qualityGate"))
    event_schema_version = normalize_string(entry.get("eventSchemaVersion"), "missing")

    metrics: dict[str, float | None] = {metric_key: None for metric_key in METRIC_KEYS}
    for event_key, metric_key in EVENT_TO_METRIC_KEY.items():
        metrics[metric_key] = parse_float(entry.get(event_key))

    return SampleRecord(
        sample_id=sample_id,
        ts=normalize_string(entry.get("ts"), ""),
        source_file=str(source_file),
        mode=normalize_string(entry.get("mode"), "unknown"),
        status=normalize_string(entry.get("status"), "unknown").lower(),
        reject_code=normalize_string(
            entry.get("rejectCode") or entry.get("reject_code"), "UNKNOWN"
        ).upper(),
        environment_grade=environment_grade,
        accuracy_mode=normalize_string(entry.get("accuracyMode"), "unknown"),
        event_schema_version=event_schema_version,
        quality_gate_reasons=reasons,
        metrics=metrics,
    )


def parse_schema_mismatch_event(
    entry: dict[str, Any],
    source_file: Path,
    fallback_id: str,
) -> SchemaMismatchRecord:
    raw_details = entry.get("details")
    details: list[dict[str, str]] = []
    if isinstance(raw_details, list):
        for detail in raw_details:
            if not isinstance(detail, dict):
                continue
            field = normalize_string(detail.get("field"), "unknown")
            reason = normalize_string(detail.get("reason"), "unknown")
            details.append({"field": field, "reason": reason})

    return SchemaMismatchRecord(
        sample_id=normalize_string(
            entry.get("sampleId") or entry.get("sample_id"), fallback_id
        ),
        ts=normalize_string(entry.get("ts"), ""),
        source_file=str(source_file),
        http_status=int(entry["httpStatus"])
        if isinstance(entry.get("httpStatus"), int)
        else None,
        details=details,
    )


def load_runtime_events(
    json_files: list[Path],
) -> tuple[list[SampleRecord], list[SchemaMismatchRecord], dict[str, int]]:
    samples_by_id: dict[str, SampleRecord] = {}
    schema_mismatch_records: list[SchemaMismatchRecord] = []
    stats = {
        "files_total": len(json_files),
        "files_loaded": 0,
        "files_parse_failed": 0,
        "files_no_logs": 0,
        "files_schema_v5": 0,
        "files_schema_other": 0,
        "sample_events": 0,
        "sample_events_deduped": 0,
        "schema_mismatch_events": 0,
    }

    for file_path in json_files:
        try:
            payload = json.loads(file_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            stats["files_parse_failed"] += 1
            continue

        logs = payload.get("logs")
        if not isinstance(logs, list):
            stats["files_no_logs"] += 1
            continue

        stats["files_loaded"] += 1
        schema_version = normalize_string(payload.get("schemaVersion"), "unknown")
        if schema_version == SUPPORTED_LOG_SCHEMA:
            stats["files_schema_v5"] += 1
        else:
            stats["files_schema_other"] += 1

        for index, entry in enumerate(logs):
            if not isinstance(entry, dict):
                continue
            if normalize_string(entry.get("type"), "") != "event":
                continue

            event_name = normalize_string(entry.get("event"), "")
            fallback_id = f"{file_path.stem}#{index}"

            if event_name == "BODYSCALE_BETA_MEASURED":
                stats["sample_events"] += 1
                sample = parse_sample_event(entry, file_path, fallback_id)
                previous = samples_by_id.get(sample.sample_id)
                if previous is None:
                    samples_by_id[sample.sample_id] = sample
                else:
                    stats["sample_events_deduped"] += 1
                    if sample.ts >= previous.ts:
                        samples_by_id[sample.sample_id] = sample
                continue

            if event_name == "BODYSCALE_API_ERROR":
                error_code = normalize_string(entry.get("errorCode"), "")
                if error_code == "SCHEMA_MISMATCH":
                    stats["schema_mismatch_events"] += 1
                    schema_mismatch_records.append(
                        parse_schema_mismatch_event(entry, file_path, fallback_id)
                    )

    return list(samples_by_id.values()), schema_mismatch_records, stats


def aggregate_sample_matrix(
    samples: list[SampleRecord],
) -> tuple[
    dict[str, dict[str, int]], Counter[str], Counter[str], dict[str, dict[str, int]]
]:
    matrix: dict[str, dict[str, int]] = {
        env: {"total": 0, "pass": 0, "reject": 0, "not_measurable": 0}
        for env in (*TARGET_ENVIRONMENTS, "unknown")
    }
    event_schema_counter: Counter[str] = Counter()
    reason_counter: Counter[str] = Counter()
    mode_stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"total": 0, "pass": 0, "reject": 0}
    )

    for sample in samples:
        env = (
            sample.environment_grade
            if sample.environment_grade in matrix
            else "unknown"
        )
        matrix[env]["total"] += 1

        is_pass = sample.status == "pass"
        if is_pass:
            matrix[env]["pass"] += 1
        else:
            matrix[env]["reject"] += 1
        if sample.reject_code == "NOT_MEASURABLE":
            matrix[env]["not_measurable"] += 1

        mode_stats[sample.mode]["total"] += 1
        if is_pass:
            mode_stats[sample.mode]["pass"] += 1
        else:
            mode_stats[sample.mode]["reject"] += 1

        event_schema_counter[sample.event_schema_version] += 1
        reason_counter.update(sample.quality_gate_reasons)

    return matrix, event_schema_counter, reason_counter, dict(mode_stats)


def write_template_csv(path: Path, samples: list[SampleRecord]) -> None:
    fieldnames = [
        "sample_id",
        "ts",
        "source_file",
        "mode",
        "status",
        "reject_code",
        "environment_grade",
        "accuracy_mode",
        "event_schema_version",
        "quality_gate_reasons",
    ]
    for metric_key in METRIC_KEYS:
        fieldnames.append(f"pred_{metric_key}")
    for metric_key in METRIC_KEYS:
        fieldnames.append(f"gt_{metric_key}")

    sorted_samples = sorted(samples, key=lambda item: (item.ts, item.sample_id))

    with path.open("w", encoding="utf-8", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=fieldnames)
        writer.writeheader()
        for sample in sorted_samples:
            row: dict[str, Any] = {
                "sample_id": sample.sample_id,
                "ts": sample.ts,
                "source_file": sample.source_file,
                "mode": sample.mode,
                "status": sample.status,
                "reject_code": sample.reject_code,
                "environment_grade": sample.environment_grade,
                "accuracy_mode": sample.accuracy_mode,
                "event_schema_version": sample.event_schema_version,
                "quality_gate_reasons": "|".join(sample.quality_gate_reasons),
            }
            for metric_key in METRIC_KEYS:
                value = sample.metrics.get(metric_key)
                row[f"pred_{metric_key}"] = "" if value is None else f"{value:.4f}"
                row[f"gt_{metric_key}"] = ""
            writer.writerow(row)


def evaluate_measurement_csv(
    csv_path: Path,
) -> tuple[
    list[dict[str, Any]],
    dict[str, dict[str, int]],
    dict[str, float],
]:
    if not csv_path.exists():
        return [], {}, {}

    rows: list[dict[str, Any]] = []
    by_environment: dict[str, dict[str, int]] = defaultdict(
        lambda: {"evaluated": 0, "pass": 0}
    )
    mae_buckets: dict[str, list[float]] = defaultdict(list)

    with csv_path.open("r", encoding="utf-8", newline="") as fp:
        reader = csv.DictReader(fp)
        for line_no, raw_row in enumerate(reader, start=2):
            sample_id = normalize_string(raw_row.get("sample_id"), f"line-{line_no}")
            environment_grade = normalize_string(
                raw_row.get("environment_grade"),
                "unknown",
            )

            metric_errors: dict[str, float] = {}
            for metric_key in METRIC_KEYS:
                pred = parse_float(raw_row.get(f"pred_{metric_key}"))
                gt = parse_float(raw_row.get(f"gt_{metric_key}"))
                if pred is None or gt is None or gt == 0:
                    continue
                abs_error = abs(pred - gt)
                rel_error_pct = abs_error / abs(gt) * 100.0
                metric_errors[metric_key] = rel_error_pct
                mae_buckets[metric_key].append(abs_error)

            if not metric_errors:
                continue

            per_sample_pass = all(error <= 1.0 for error in metric_errors.values())
            by_environment[environment_grade]["evaluated"] += 1
            if per_sample_pass:
                by_environment[environment_grade]["pass"] += 1

            row = {
                "sample_id": sample_id,
                "environment_grade": environment_grade,
                "evaluated_metric_count": len(metric_errors),
                "per_sample_each_metric_pass": per_sample_pass,
            }
            for metric_key in METRIC_KEYS:
                row[f"error_pct_{metric_key}"] = (
                    f"{metric_errors[metric_key]:.4f}"
                    if metric_key in metric_errors
                    else ""
                )
            rows.append(row)

    mae_summary: dict[str, float] = {}
    for metric_key, values in mae_buckets.items():
        if values:
            mae_summary[metric_key] = sum(values) / len(values)

    return rows, dict(by_environment), mae_summary


def write_per_sample_judgement_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    fieldnames = [
        "sample_id",
        "environment_grade",
        "evaluated_metric_count",
        "per_sample_each_metric_pass",
    ]
    fieldnames.extend([f"error_pct_{metric_key}" for metric_key in METRIC_KEYS])

    with path.open("w", encoding="utf-8", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def aggregate_schema_mismatch_topn(
    schema_mismatch_records: list[SchemaMismatchRecord],
) -> tuple[list[tuple[str, str, int]], Counter[str]]:
    detail_counter: Counter[tuple[str, str]] = Counter()
    field_counter: Counter[str] = Counter()

    for record in schema_mismatch_records:
        for detail in record.details:
            field = normalize_string(detail.get("field"), "unknown")
            reason = normalize_string(detail.get("reason"), "unknown")
            detail_counter[(field, reason)] += 1
            field_counter[field] += 1

    ranked = [
        (field, reason, count)
        for (field, reason), count in detail_counter.most_common()
    ]
    return ranked, field_counter


def write_schema_topn_csv(
    path: Path, ranked: list[tuple[str, str, int]], top_n: int
) -> None:
    with path.open("w", encoding="utf-8", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=["rank", "field", "reason", "count"])
        writer.writeheader()
        for rank, (field, reason, count) in enumerate(ranked[:top_n], start=1):
            writer.writerow(
                {"rank": rank, "field": field, "reason": reason, "count": count}
            )


def build_go_gate_snapshot(
    matrix: dict[str, dict[str, int]],
    evaluated_rows: list[dict[str, Any]],
    schema_field_counter: Counter[str],
) -> list[tuple[str, str, str]]:
    all_env_sample_gate = all(
        matrix[env]["total"] >= minimum for env, minimum in ENV_SAMPLE_MINIMUMS.items()
    )
    extreme_total = matrix["extreme"]["total"]
    extreme_pass = matrix["extreme"]["pass"]
    extreme_not_measurable = matrix["extreme"]["not_measurable"]
    extreme_gate = (
        extreme_total > 0
        and extreme_pass == 0
        and extreme_not_measurable == extreme_total
    )
    report_gate = len(evaluated_rows) > 0
    schema_gate = len(schema_field_counter) >= 3

    gates = [
        (
            "Sample matrix 20/20/10",
            status_label(all_env_sample_gate),
            f"standard={matrix['standard_indoor']['total']}, varied={matrix['varied_indoor']['total']}, extreme={matrix['extreme']['total']}",
        ),
        (
            "Per-sample ±1% report",
            status_label(report_gate),
            f"evaluated_samples={len(evaluated_rows)}",
        ),
        (
            "Extreme -> NOT_MEASURABLE",
            status_label(extreme_gate),
            f"extreme_total={extreme_total}, extreme_pass={extreme_pass}, extreme_not_measurable={extreme_not_measurable}",
        ),
        (
            "422 field/reason Top-N",
            status_label(schema_gate),
            f"unique_fields={len(schema_field_counter)}",
        ),
        (
            "Policy regression (frame=0, TTL24h, fail-fast)",
            "PENDING_MANUAL",
            "manual verification required",
        ),
    ]
    return gates


def render_markdown_report(
    generated_at: str,
    runtime_stats: dict[str, int],
    matrix: dict[str, dict[str, int]],
    mode_stats: dict[str, dict[str, int]],
    event_schema_counter: Counter[str],
    reason_counter: Counter[str],
    evaluated_rows: list[dict[str, Any]],
    eval_env_stats: dict[str, dict[str, int]],
    mae_summary: dict[str, float],
    schema_topn: list[tuple[str, str, int]],
    go_gate_rows: list[tuple[str, str, str]],
) -> str:
    lines: list[str] = []
    lines.append("# BodyScale Operational Validation Report")
    lines.append("")
    lines.append(f"- generated_at_utc: `{generated_at}`")
    lines.append(f"- log_schema_target: `{SUPPORTED_LOG_SCHEMA}`")
    lines.append(f"- measure_event_schema_target: `{SUPPORTED_MEASURE_EVENT_SCHEMA}`")
    lines.append("")

    lines.append("## 1) Runtime Log Ingestion")
    lines.append("")
    lines.append(f"- files_total: `{runtime_stats['files_total']}`")
    lines.append(f"- files_loaded: `{runtime_stats['files_loaded']}`")
    lines.append(f"- files_parse_failed: `{runtime_stats['files_parse_failed']}`")
    lines.append(f"- files_without_logs: `{runtime_stats['files_no_logs']}`")
    lines.append(f"- schema_v5_files: `{runtime_stats['files_schema_v5']}`")
    lines.append(f"- schema_other_files: `{runtime_stats['files_schema_other']}`")
    lines.append(
        f"- BODYSCALE_BETA_MEASURED events(raw): `{runtime_stats['sample_events']}`"
    )
    lines.append(
        f"- BODYSCALE_BETA_MEASURED deduped_by_sample_id: `{runtime_stats['sample_events_deduped']}`"
    )
    lines.append(
        f"- BODYSCALE_API_ERROR(SCHEMA_MISMATCH): `{runtime_stats['schema_mismatch_events']}`"
    )
    lines.append("")

    lines.append("## 2) Event Schema Integrity")
    lines.append("")
    lines.append("| eventSchemaVersion | count |")
    lines.append("|---|---:|")
    if event_schema_counter:
        for schema_version, count in event_schema_counter.most_common():
            lines.append(f"| `{schema_version}` | {count} |")
    else:
        lines.append("| `n/a` | 0 |")
    lines.append("")

    lines.append("## 3) Environment Sample Matrix")
    lines.append("")
    lines.append(
        "| environment | total | pass | reject | NOT_MEASURABLE | pass_ratio | min_required | sample_gate |"
    )
    lines.append("|---|---:|---:|---:|---:|---:|---:|---|")
    for env in (*TARGET_ENVIRONMENTS, "unknown"):
        row = matrix[env]
        minimum = ENV_SAMPLE_MINIMUMS.get(env)
        minimum_text = str(minimum) if minimum is not None else "-"
        gate = "-"
        if minimum is not None:
            gate = status_label(row["total"] >= minimum)
        lines.append(
            "| {env} | {total} | {pass_count} | {reject} | {not_measurable} | {pass_ratio} | {minimum} | {gate} |".format(
                env=f"`{env}`",
                total=row["total"],
                pass_count=row["pass"],
                reject=row["reject"],
                not_measurable=row["not_measurable"],
                pass_ratio=to_ratio_text(row["pass"], row["total"]),
                minimum=minimum_text,
                gate=gate,
            )
        )
    lines.append("")

    lines.append("## 4) Mode Distribution")
    lines.append("")
    lines.append("| mode | total | pass | reject | pass_ratio |")
    lines.append("|---|---:|---:|---:|---:|")
    if mode_stats:
        for mode in sorted(mode_stats.keys()):
            row = mode_stats[mode]
            lines.append(
                f"| `{mode}` | {row['total']} | {row['pass']} | {row['reject']} | {to_ratio_text(row['pass'], row['total'])} |"
            )
    else:
        lines.append("| `n/a` | 0 | 0 | 0 | n/a |")
    lines.append("")

    lines.append("## 5) Per-Sample ±1% Judgement")
    lines.append("")
    if evaluated_rows:
        lines.append("| environment | evaluated | pass | pass_ratio |")
        lines.append("|---|---:|---:|---:|")
        total_evaluated = 0
        total_pass = 0
        for env in sorted(eval_env_stats.keys()):
            row = eval_env_stats[env]
            total_evaluated += row["evaluated"]
            total_pass += row["pass"]
            lines.append(
                f"| `{env}` | {row['evaluated']} | {row['pass']} | {to_ratio_text(row['pass'], row['evaluated'])} |"
            )
        lines.append(
            f"| `overall` | {total_evaluated} | {total_pass} | {to_ratio_text(total_pass, total_evaluated)} |"
        )
    else:
        lines.append(
            "- No GT-filled measurement CSV provided. Per-sample ±1% judgement is not computed yet."
        )
        lines.append(
            "- Fill `measurement-samples-template.csv` -> `measurement-samples.csv`, then rerun this script with `--measurement-csv`."
        )
    lines.append("")

    lines.append("## 6) MAE (Auxiliary)")
    lines.append("")
    lines.append("| metric | mae_cm | target_cm | target_met |")
    lines.append("|---|---:|---:|---|")
    if mae_summary:
        for metric_key in METRIC_KEYS:
            mae = mae_summary.get(metric_key)
            target = MAE_THRESHOLDS_CM.get(metric_key)
            target_text = f"{target:.1f}" if target is not None else "-"
            if mae is None:
                lines.append(f"| `{metric_key}` | n/a | {target_text} | - |")
                continue
            target_met = "-"
            if target is not None:
                target_met = status_label(mae <= target)
            lines.append(
                f"| `{metric_key}` | {mae:.3f} | {target_text} | {target_met} |"
            )
    else:
        lines.append("| `n/a` | n/a | - | - |")
    lines.append("")

    lines.append("## 7) SCHEMA_MISMATCH Top-N (field/reason)")
    lines.append("")
    lines.append("| rank | field | reason | count |")
    lines.append("|---:|---|---|---:|")
    if schema_topn:
        for rank, (field, reason, count) in enumerate(schema_topn[:10], start=1):
            lines.append(f"| {rank} | `{field}` | `{reason}` | {count} |")
    else:
        lines.append("| 1 | `n/a` | `n/a` | 0 |")
    lines.append("")

    lines.append("## 8) strict_1pct Reject Reason Signals")
    lines.append("")
    lines.append("| rank | reason | count |")
    lines.append("|---:|---|---:|")
    if reason_counter:
        for rank, (reason, count) in enumerate(reason_counter.most_common(10), start=1):
            lines.append(f"| {rank} | `{reason}` | {count} |")
    else:
        lines.append("| 1 | `n/a` | 0 |")
    lines.append("")

    lines.append("## 9) Day9~12 Go Gate Snapshot")
    lines.append("")
    lines.append("| gate | status | evidence |")
    lines.append("|---|---|---|")
    for gate_name, gate_status, evidence in go_gate_rows:
        lines.append(f"| {gate_name} | `{gate_status}` | {evidence} |")
    lines.append("")

    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Generate BodyScale operational validation report from runtime logs."
    )
    parser.add_argument(
        "--input",
        action="append",
        required=True,
        help="Input JSON file or directory. Repeat to pass multiple paths.",
    )
    parser.add_argument(
        "--out-dir",
        default="docs/archive/day6-2026-03-02/reports",
        help="Output directory for generated report/csv files.",
    )
    parser.add_argument(
        "--measurement-csv",
        default="",
        help=(
            "Optional GT-filled CSV path. "
            "If omitted, only runtime matrix/Top-N report is generated."
        ),
    )
    parser.add_argument(
        "--top-n",
        type=int,
        default=10,
        help="Number of SCHEMA_MISMATCH Top-N rows to export to CSV.",
    )
    args = parser.parse_args()

    try:
        json_files = resolve_input_files(args.input)
    except FileNotFoundError as error:
        print(f"[bodyscale-ops-report] {error}", file=sys.stderr)
        return 1

    if not json_files:
        print(
            "[bodyscale-ops-report] No JSON files found from --input", file=sys.stderr
        )
        return 1

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    samples, schema_mismatch_records, runtime_stats = load_runtime_events(json_files)
    matrix, event_schema_counter, reason_counter, mode_stats = aggregate_sample_matrix(
        samples
    )

    template_csv_path = out_dir / "measurement-samples-template.csv"
    write_template_csv(template_csv_path, samples)

    measurement_csv_path = Path(args.measurement_csv) if args.measurement_csv else None
    evaluated_rows: list[dict[str, Any]] = []
    eval_env_stats: dict[str, dict[str, int]] = {}
    mae_summary: dict[str, float] = {}
    judgement_csv_path = out_dir / "per-sample-judgement.csv"

    if measurement_csv_path is not None:
        evaluated_rows, eval_env_stats, mae_summary = evaluate_measurement_csv(
            measurement_csv_path
        )
        if evaluated_rows:
            write_per_sample_judgement_csv(judgement_csv_path, evaluated_rows)

    schema_topn, schema_field_counter = aggregate_schema_mismatch_topn(
        schema_mismatch_records
    )
    schema_topn_csv_path = out_dir / "schema-mismatch-topn.csv"
    write_schema_topn_csv(schema_topn_csv_path, schema_topn, max(1, args.top_n))

    go_gate_rows = build_go_gate_snapshot(matrix, evaluated_rows, schema_field_counter)
    report_markdown = render_markdown_report(
        generated_at=datetime.now(timezone.utc).isoformat(),
        runtime_stats=runtime_stats,
        matrix=matrix,
        mode_stats=mode_stats,
        event_schema_counter=event_schema_counter,
        reason_counter=reason_counter,
        evaluated_rows=evaluated_rows,
        eval_env_stats=eval_env_stats,
        mae_summary=mae_summary,
        schema_topn=schema_topn,
        go_gate_rows=go_gate_rows,
    )
    report_path = out_dir / "bodyscale-operational-validation-report.md"
    report_path.write_text(report_markdown, encoding="utf-8")

    print(f"[bodyscale-ops-report] log files scanned: {len(json_files)}")
    print(f"[bodyscale-ops-report] unique measurement samples: {len(samples)}")
    print(f"[bodyscale-ops-report] template CSV: {template_csv_path}")
    if measurement_csv_path is not None:
        print(f"[bodyscale-ops-report] GT csv input: {measurement_csv_path}")
        if evaluated_rows:
            print(
                f"[bodyscale-ops-report] per-sample judgement CSV: {judgement_csv_path}"
            )
        else:
            print(
                "[bodyscale-ops-report] GT csv provided but no evaluable rows were found "
                "(pred/gt pair missing or gt=0)."
            )
    print(f"[bodyscale-ops-report] schema Top-N CSV: {schema_topn_csv_path}")
    print(f"[bodyscale-ops-report] markdown report: {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
