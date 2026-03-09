"""
hcsr04_benchmark.py — HC-SR04 거리 정확도 벤치마크
====================================================
고정 거리(예: 150cm)에서 sensor_server 로부터 N회 샘플을 수집하여
평균 오차, 표준편차, 최대 오차, accuracy_grade 합격 여부를 출력합니다.

사용 예:
    python3 scripts/hcsr04_benchmark.py \\
        --target-mm 1500 \\
        --samples 30 \\
        --sensor-url http://raspberrypi.local:8001

등급 임계값 (accuracy_grade):
    premium  : ±10mm
    standard : ±20mm
    estimate : ±50mm
"""

from __future__ import annotations

import argparse
import math
import statistics
import sys
import time
from typing import Optional

try:
    import requests
except ImportError:
    print("ERROR: 'requests' 패키지가 필요합니다. 설치: pip3 install requests")
    sys.exit(1)

# ---------------------------------------------------------------------------
# 등급 임계값 (절대 오차 기준)
# ---------------------------------------------------------------------------
GRADE_THRESHOLDS: dict[str, float] = {
    "premium":  10.0,   # ±10mm
    "standard": 20.0,   # ±20mm
    "estimate": 50.0,   # ±50mm
}


# ---------------------------------------------------------------------------
# 데이터 수집
# ---------------------------------------------------------------------------

def fetch_distance(sensor_url: str, timeout_s: float = 2.0) -> Optional[int]:
    """sensor_server /sensor/distance 에서 distance_mm 를 반환. 실패 시 None."""
    try:
        resp = requests.get(f"{sensor_url}/sensor/distance", timeout=timeout_s)
        resp.raise_for_status()
        data = resp.json()
        if data.get("status", "").upper() != "OK":
            return None
        return data.get("distance_mm")
    except Exception as exc:
        print(f"  [WARN] fetch 실패: {exc}")
        return None


def collect_samples(
    sensor_url: str,
    n: int,
    interval_s: float = 0.11,  # 10Hz 샘플링 기준 약간 여유
    timeout_s: float = 2.0,
) -> list[int]:
    samples: list[int] = []
    failures = 0
    print(f"샘플 수집 중 ({n}회, 간격={interval_s*1000:.0f}ms)…")
    for i in range(n):
        val = fetch_distance(sensor_url, timeout_s)
        if val is not None:
            samples.append(val)
            print(f"  [{i+1:>3}/{n}] {val}mm", end="\r")
        else:
            failures += 1
        time.sleep(interval_s)
    print()  # 줄 정리
    if failures:
        print(f"  실패: {failures}회 (None 제외)")
    return samples


# ---------------------------------------------------------------------------
# 통계 계산
# ---------------------------------------------------------------------------

def compute_stats(samples: list[int], target_mm: int) -> dict:
    errors = [s - target_mm for s in samples]
    abs_errors = [abs(e) for e in errors]

    mean_mm = statistics.mean(samples)
    bias_mm = mean_mm - target_mm
    stdev_mm = statistics.stdev(samples) if len(samples) >= 2 else 0.0
    max_abs_err = max(abs_errors)
    mean_abs_err = statistics.mean(abs_errors)
    p95_err = sorted(abs_errors)[int(len(abs_errors) * 0.95)] if abs_errors else 0.0

    return {
        "n": len(samples),
        "target_mm": target_mm,
        "mean_mm": mean_mm,
        "bias_mm": bias_mm,
        "stdev_mm": stdev_mm,
        "mean_abs_err": mean_abs_err,
        "max_abs_err": max_abs_err,
        "p95_err": p95_err,
    }


def evaluate_grades(stats: dict) -> list[tuple[str, float, bool]]:
    """각 등급별 (이름, 임계값, 합격 여부) 반환."""
    max_err = stats["max_abs_err"]
    results = []
    for grade, threshold in GRADE_THRESHOLDS.items():
        passed = max_err <= threshold
        results.append((grade, threshold, passed))
    return results


# ---------------------------------------------------------------------------
# 출력
# ---------------------------------------------------------------------------

def print_report(stats: dict, grade_results: list[tuple[str, float, bool]]) -> None:
    n = stats["n"]
    target = stats["target_mm"]
    mean = stats["mean_mm"]
    bias = stats["bias_mm"]
    stdev = stats["stdev_mm"]
    mae = stats["mean_abs_err"]
    max_err = stats["max_abs_err"]
    p95 = stats["p95_err"]

    bias_sign = "+" if bias >= 0 else ""
    print()
    print("=" * 45)
    print("  HC-SR04 Benchmark")
    print("=" * 45)
    print(f"  Target   : {target}mm")
    print(f"  Samples  : {n}")
    print(f"  Mean     : {mean:.1f}mm  (bias {bias_sign}{bias:.1f}mm)")
    print(f"  StdDev   : {stdev:.1f}mm")
    print(f"  MAE      : {mae:.1f}mm")
    print(f"  MaxError : {max_err:.1f}mm")
    print(f"  P95 Error: {p95:.1f}mm")
    print("-" * 45)
    print("  Grade evaluation (by MaxError):")
    for grade, threshold, passed in grade_results:
        mark = "✅ PASS" if passed else "❌ FAIL"
        print(f"    {grade:<10} (±{threshold:.0f}mm)  {mark}")
    print("=" * 45)
    print()


# ---------------------------------------------------------------------------
# 엔트리포인트
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description="HC-SR04 거리 정확도 벤치마크",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--target-mm", type=int, default=1500,
        help="기준 거리(mm). 예: 150cm → 1500",
    )
    parser.add_argument(
        "--samples", type=int, default=30,
        help="수집할 샘플 수",
    )
    parser.add_argument(
        "--sensor-url", default="http://raspberrypi.local:8001",
        help="sensor_server 주소",
    )
    parser.add_argument(
        "--interval-ms", type=float, default=110.0,
        help="샘플 간격(ms). 기본 110ms ≈ 9Hz",
    )
    parser.add_argument(
        "--timeout-s", type=float, default=2.0,
        help="각 fetch 타임아웃(초)",
    )
    args = parser.parse_args()

    print(f"Sensor URL : {args.sensor_url}")
    print(f"Target     : {args.target_mm}mm")

    # 연결 확인
    print("센서 서버 연결 확인 중…")
    first = fetch_distance(args.sensor_url, args.timeout_s)
    if first is None:
        print(f"ERROR: {args.sensor_url}/sensor/distance 응답 없음 또는 SENSOR_UNAVAILABLE")
        print("sensor_server.py 가 실행 중인지 확인하세요.")
        sys.exit(1)
    print(f"  연결 OK — 첫 측정값: {first}mm")

    samples = collect_samples(
        args.sensor_url,
        args.samples,
        interval_s=args.interval_ms / 1000.0,
        timeout_s=args.timeout_s,
    )

    if len(samples) < 5:
        print(f"ERROR: 유효 샘플 부족 ({len(samples)}/{args.samples})")
        sys.exit(1)

    stats = compute_stats(samples, args.target_mm)
    grade_results = evaluate_grades(stats)
    print_report(stats, grade_results)

    # 종료 코드: standard 이상 합격이면 0, 아니면 1
    standard_passed = any(g == "standard" and p for g, _, p in grade_results)
    sys.exit(0 if standard_passed else 1)


if __name__ == "__main__":
    main()
