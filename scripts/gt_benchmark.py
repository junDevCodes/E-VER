#!/usr/bin/env python3
"""GT Benchmark: 줄자 실측(GT) vs 시스템 측정값 비교 분석 스크립트.

Usage:
    python scripts/gt_benchmark.py data.json
    python scripts/gt_benchmark.py data.json --output results.json

입력 JSON 형식:
{
  "subjects": [
    {
      "id": "subject_1",
      "gt": {
        "height_cm": [176.0, 176.0, 176.0],
        "shoulder_width_cm": [43.0, 43.5, 43.0],
        "waist_width_cm": [28.0, 28.5, 28.0],
        "torso_length_cm": [44.0, 44.0, 44.5],
        "inseam_length_cm": [80.0, 80.5, 80.0],
        "shoulder_circumference_cm": [110.0, 110.5, 110.0],
        "waist_circumference_cm": [82.0, 82.5, 82.0]
      },
      "system": {
        "height_cm": [176.0, 176.0, 176.0],
        "shoulder_width_cm": [42.3, 42.5, 42.1],
        "waist_width_cm": [22.5, 22.3, 22.7],
        "torso_length_cm": [59.0, 58.5, 59.2],
        "inseam_length_cm": [78.5, 79.0, 78.8]
      },
      "depth_circumference": {
        "shoulder_circumference_cm": [112.0, 111.5, 112.3],
        "waist_circumference_cm": [84.0, 83.5, 84.2]
      },
      "fixed_ratio_circumference": {
        "shoulder_circumference_cm": [115.0, 114.5, 115.2],
        "waist_circumference_cm": [87.0, 86.5, 87.3]
      }
    }
  ]
}
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path

MEASUREMENT_KEYS = [
    "height_cm",
    "shoulder_width_cm",
    "waist_width_cm",
    "torso_length_cm",
    "inseam_length_cm",
]

# Optional circumference keys (may not have tape GT for these)
CIRCUMFERENCE_KEYS = [
    "shoulder_circumference_cm",
    "waist_circumference_cm",
]

# Accuracy grade thresholds (plan.md §0-2.B)
PREMIUM_CORE_MAE_LIMIT = 1.0   # cm — 매장 센서(HC-SR04 + 웹캠)
PREMIUM_CIRC_MAE_LIMIT = 2.0   # cm
STANDARD_CORE_MAE_LIMIT = 2.0  # cm — 웹캠 + 키 입력
STANDARD_CIRC_MAE_LIMIT = 3.5  # cm
ESTIMATE_CORE_MAE_LIMIT = 5.0  # cm — 키 미입력 (참고용)
ESTIMATE_CIRC_MAE_LIMIT = 8.0  # cm

GRADE_THRESHOLDS = {
    "premium":  {"core": PREMIUM_CORE_MAE_LIMIT,  "circ": PREMIUM_CIRC_MAE_LIMIT},
    "standard": {"core": STANDARD_CORE_MAE_LIMIT, "circ": STANDARD_CIRC_MAE_LIMIT},
    "estimate": {"core": ESTIMATE_CORE_MAE_LIMIT, "circ": ESTIMATE_CIRC_MAE_LIMIT},
}


def median(values: list[float]) -> float:
    return statistics.median(values)


def compute_errors(gt_values: list[float], sys_values: list[float]) -> dict:
    """Compute error metrics between GT and system measurements."""
    gt_representative = median(gt_values)
    sys_representative = median(sys_values)

    error = sys_representative - gt_representative
    abs_error = abs(error)

    # Per-trial errors (all GT trials vs all system trials)
    trial_errors = []
    for sv in sys_values:
        trial_errors.append(sv - gt_representative)

    return {
        "gt_median": round(gt_representative, 2),
        "system_median": round(sys_representative, 2),
        "error": round(error, 2),
        "abs_error": round(abs_error, 2),
        "gt_spread": round(max(gt_values) - min(gt_values), 2),
        "system_spread": round(max(sys_values) - min(sys_values), 2),
        "trial_errors": [round(e, 2) for e in trial_errors],
    }


def _compare_depth_vs_ratio(subjects: list[dict]) -> dict | None:
    """Compare depth model circumference vs fixed-ratio circumference against GT."""
    has_data = False
    comparison = {}

    for key in CIRCUMFERENCE_KEYS:
        depth_errors: list[float] = []
        ratio_errors: list[float] = []

        for subj in subjects:
            gt = subj.get("gt", {})
            depth = subj.get("depth_circumference", {})
            ratio = subj.get("fixed_ratio_circumference", {})

            gt_vals = gt.get(key)
            depth_vals = depth.get(key)
            ratio_vals = ratio.get(key)

            if not gt_vals:
                continue

            gt_med = median(gt_vals)

            if depth_vals:
                depth_errors.append(abs(median(depth_vals) - gt_med))
                has_data = True
            if ratio_vals:
                ratio_errors.append(abs(median(ratio_vals) - gt_med))
                has_data = True

        if depth_errors or ratio_errors:
            depth_mae = round(sum(depth_errors) / len(depth_errors), 2) if depth_errors else None
            ratio_mae = round(sum(ratio_errors) / len(ratio_errors), 2) if ratio_errors else None

            winner = None
            if depth_mae is not None and ratio_mae is not None:
                winner = "depth" if depth_mae < ratio_mae else ("tie" if depth_mae == ratio_mae else "fixed_ratio")

            comparison[key] = {
                "depth_mae": depth_mae,
                "fixed_ratio_mae": ratio_mae,
                "winner": winner,
                "depth_n": len(depth_errors),
                "ratio_n": len(ratio_errors),
            }

    return comparison if has_data else None


def analyze_benchmark(data: dict, grade: str = "standard") -> dict:
    """Analyze full benchmark data and produce report.

    Args:
        data: Benchmark JSON data with subjects.
        grade: Accuracy grade to evaluate against ("premium", "standard", "estimate").
    """
    thresholds = GRADE_THRESHOLDS.get(grade, GRADE_THRESHOLDS["standard"])
    subjects = data.get("subjects", [])
    if not subjects:
        print("ERROR: No subjects found in input data.", file=sys.stderr)
        sys.exit(1)

    all_keys = MEASUREMENT_KEYS + CIRCUMFERENCE_KEYS
    per_metric: dict[str, list[float]] = {k: [] for k in all_keys}
    per_metric_errors: dict[str, list[dict]] = {k: [] for k in all_keys}
    subject_reports = []

    for subj in subjects:
        subj_id = subj.get("id", "unknown")
        gt = subj.get("gt", {})
        sys_data = subj.get("system", {})
        subj_report = {"id": subj_id, "metrics": {}}

        for key in all_keys:
            gt_vals = gt.get(key)
            sys_vals = sys_data.get(key)
            if not gt_vals or not sys_vals:
                continue

            errors = compute_errors(gt_vals, sys_vals)
            subj_report["metrics"][key] = errors
            per_metric[key].append(errors["abs_error"])
            per_metric_errors[key].append(errors)

        subject_reports.append(subj_report)

    # Aggregate metrics
    aggregate = {}
    for key in all_keys:
        abs_errors = per_metric[key]
        if not abs_errors:
            continue

        all_signed = []
        for err_data in per_metric_errors[key]:
            all_signed.append(err_data["error"])

        is_circumference = key in CIRCUMFERENCE_KEYS
        threshold = thresholds["circ"] if is_circumference else thresholds["core"]

        mae = sum(abs_errors) / len(abs_errors)
        aggregate[key] = {
            "mae": round(mae, 2),
            "max_error": round(max(abs_errors), 2),
            "bias": round(sum(all_signed) / len(all_signed), 2),
            "n_subjects": len(abs_errors),
            "threshold": threshold,
            "grade_met": mae <= threshold,
        }

    # Overall grade
    core_met = all(
        aggregate[k]["grade_met"]
        for k in MEASUREMENT_KEYS
        if k in aggregate
    )
    circ_met = all(
        aggregate[k]["grade_met"]
        for k in CIRCUMFERENCE_KEYS
        if k in aggregate
    )
    overall_grade = "PASS" if (core_met and (circ_met or not any(k in aggregate for k in CIRCUMFERENCE_KEYS))) else "FAIL"

    # Depth vs Fixed-ratio circumference comparison
    depth_vs_ratio = _compare_depth_vs_ratio(subjects)

    result = {
        "summary": {
            "total_subjects": len(subjects),
            "evaluated_grade": grade,
            "grade_result": overall_grade,
            "core_all_met": core_met,
            "circumference_all_met": circ_met,
        },
        "aggregate": aggregate,
        "subjects": subject_reports,
    }
    if depth_vs_ratio:
        result["depth_vs_fixed_ratio"] = depth_vs_ratio
    return result


def print_report(result: dict) -> None:
    """Print human-readable report to console."""
    summary = result["summary"]
    aggregate = result["aggregate"]

    print("\n" + "=" * 60)
    print("  GT BENCHMARK REPORT")
    print("=" * 60)
    print(f"  Subjects: {summary['total_subjects']}")
    print(f"  Grade Evaluated: {summary['evaluated_grade'].upper()}")
    print(f"  Grade Result: {summary['grade_result']}")
    print()

    print(f"  {'Metric':<30} {'MAE':>6} {'Max':>6} {'Bias':>6} {'Limit':>6} {'Result':>8}")
    print("  " + "-" * 68)

    for key, data in aggregate.items():
        status = "PASS" if data["grade_met"] else "FAIL"
        print(
            f"  {key:<30} {data['mae']:>6.2f} {data['max_error']:>6.2f} "
            f"{data['bias']:>+6.2f} {data['threshold']:>6.1f} {status:>8}"
        )

    print()
    grade = summary["evaluated_grade"]
    t = GRADE_THRESHOLDS.get(grade, GRADE_THRESHOLDS["standard"])
    print(f"  Core metrics (MAE ≤ {t['core']}cm):", "PASS" if summary["core_all_met"] else "FAIL")
    if any(k in aggregate for k in CIRCUMFERENCE_KEYS):
        print(f"  Circumference (MAE ≤ {t['circ']}cm):", "PASS" if summary["circumference_all_met"] else "FAIL")
    print("=" * 60)

    # Depth vs Fixed-ratio comparison
    dvr = result.get("depth_vs_fixed_ratio")
    if dvr:
        print("\n  --- Depth vs Fixed-ratio Circumference ---")
        print(f"  {'Metric':<30} {'Depth MAE':>10} {'Ratio MAE':>10} {'Winner':>10}")
        print("  " + "-" * 62)
        for key, data in dvr.items():
            d_str = f"{data['depth_mae']:.2f}" if data["depth_mae"] is not None else "N/A"
            r_str = f"{data['fixed_ratio_mae']:.2f}" if data["fixed_ratio_mae"] is not None else "N/A"
            w_str = data["winner"] or "N/A"
            print(f"  {key:<30} {d_str:>10} {r_str:>10} {w_str:>10}")

        # 1-step Go/No-Go recommendation
        all_depth_wins = all(
            d.get("winner") == "depth"
            for d in dvr.values()
            if d.get("winner") is not None
        )
        if all_depth_wins and dvr:
            print("\n  >> 1-step 전환 판정: GO (depth 둘레 MAE < 고정 ratio 둘레 MAE)")
        else:
            print("\n  >> 1-step 전환 판정: NO-GO (2-step 유지, depth는 보조 활용)")

    # Per-subject details
    for subj in result["subjects"]:
        print(f"\n  Subject: {subj['id']}")
        for key, metrics in subj["metrics"].items():
            short_key = key.replace("_cm", "")
            print(
                f"    {short_key:<28} GT={metrics['gt_median']:>6.1f}  "
                f"SYS={metrics['system_median']:>6.1f}  "
                f"Err={metrics['error']:>+5.1f}"
            )


def create_sample_data() -> dict:
    """Generate sample benchmark data for testing."""
    return {
        "subjects": [
            {
                "id": "sample_subject_1",
                "gt": {
                    "height_cm": [176.0, 176.0, 176.0],
                    "shoulder_width_cm": [43.0, 43.5, 43.0],
                    "waist_width_cm": [28.0, 28.5, 28.0],
                    "torso_length_cm": [44.0, 44.0, 44.5],
                    "inseam_length_cm": [80.0, 80.5, 80.0],
                    "shoulder_circumference_cm": [110.0, 110.5, 110.0],
                    "waist_circumference_cm": [82.0, 82.5, 82.0],
                },
                "system": {
                    "height_cm": [176.0, 176.0, 176.0],
                    "shoulder_width_cm": [42.3, 42.5, 42.8],
                    "waist_width_cm": [22.5, 22.3, 22.7],
                    "torso_length_cm": [59.0, 58.5, 59.2],
                    "inseam_length_cm": [78.5, 79.0, 78.8],
                },
                "depth_circumference": {
                    "shoulder_circumference_cm": [112.0, 111.5, 112.3],
                    "waist_circumference_cm": [84.0, 83.5, 84.2],
                },
                "fixed_ratio_circumference": {
                    "shoulder_circumference_cm": [115.0, 114.5, 115.2],
                    "waist_circumference_cm": [87.0, 86.5, 87.3],
                },
            }
        ]
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="GT Benchmark: 줄자 실측(GT) vs 시스템 측정값 비교 분석",
    )
    parser.add_argument(
        "input",
        nargs="?",
        help="입력 JSON 파일 경로. 생략 시 샘플 데이터로 실행",
    )
    parser.add_argument(
        "--output", "-o",
        help="결과 JSON 출력 경로",
    )
    parser.add_argument(
        "--sample",
        action="store_true",
        help="샘플 데이터 JSON을 stdout에 출력",
    )
    parser.add_argument(
        "--grade",
        choices=["premium", "standard", "estimate"],
        default="standard",
        help="평가 등급 (default: standard)",
    )
    args = parser.parse_args()

    if args.sample:
        print(json.dumps(create_sample_data(), indent=2, ensure_ascii=False))
        return

    if args.input:
        data = json.loads(Path(args.input).read_text(encoding="utf-8"))
    else:
        print("입력 파일 미지정 — 샘플 데이터로 실행합니다.\n")
        data = create_sample_data()

    result = analyze_benchmark(data, grade=args.grade)
    print_report(result)

    if args.output:
        Path(args.output).write_text(
            json.dumps(result, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        print(f"\n결과 저장: {args.output}")


if __name__ == "__main__":
    main()
