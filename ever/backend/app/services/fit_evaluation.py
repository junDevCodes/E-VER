"""핏 평가 점수를 산출하는 서비스를 제공한다.

BodyMeasurement의 치수와 GarmentSize의 치수를 비교하여
suitability_pct, fit_type, 항목별 diff, evaluation_details를 생성한다.
"""

from __future__ import annotations

import logging
import uuid
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.body_measurement import BodyMeasurement
from app.models.fit_evaluation import FitEvaluation
from app.models.garment_size import GarmentSize

logger = logging.getLogger(__name__)

# 항목별 이상적 여유 범위 (cm). 범위 내면 100점, 범위 밖이면 감점.
_TOLERANCE = {
    "shoulder": (0.0, 3.0),
    "chest": (2.0, 8.0),
    "waist": (2.0, 10.0),
    "hip": (2.0, 8.0),
}

# 항목 가중치 (합 = 1.0)
_WEIGHTS = {
    "shoulder": 0.30,
    "chest": 0.30,
    "waist": 0.20,
    "hip": 0.20,
}


def _diff(body_val: Decimal | None, garment_val: Decimal | None) -> Decimal | None:
    """garment - body 차이를 계산한다. 양수=여유, 음수=타이트."""
    if body_val is None or garment_val is None:
        return None
    return garment_val - body_val


def _item_score(diff_cm: Decimal | None, tolerance: tuple[float, float]) -> float:
    """단일 항목의 적합도 점수(0~100)를 계산한다."""
    if diff_cm is None:
        return 50.0  # 데이터 없으면 중립
    d = float(diff_cm)
    lo, hi = tolerance
    if lo <= d <= hi:
        return 100.0
    # 범위 밖: 거리에 비례해 감점 (1cm당 10점)
    if d < lo:
        return max(0.0, 100.0 - abs(d - lo) * 10)
    return max(0.0, 100.0 - abs(d - hi) * 10)


def _classify_fit(avg_diff: float) -> str:
    """평균 여유량으로 핏 타입을 분류한다."""
    if avg_diff < 1.0:
        return "slim"
    if avg_diff > 6.0:
        return "oversize"
    return "regular"


def _accuracy_grade(measurement: BodyMeasurement) -> str:
    """측정 정확도 등급을 반환한다."""
    return measurement.accuracy_grade or "estimate"


def compute_fit_evaluation(
    measurement: BodyMeasurement,
    garment_size: GarmentSize,
) -> dict:
    """단일 (measurement, garment_size) 쌍의 핏 평가를 계산한다.

    Returns:
        FitEvaluation 생성에 필요한 dict.
    """
    shoulder_diff = _diff(measurement.shoulder_width_cm, garment_size.shoulder_width_cm)
    chest_diff = _diff(measurement.chest_circumference_cm, garment_size.chest_cm)
    waist_diff = _diff(measurement.waist_circumference_cm, garment_size.waist_cm)
    hip_diff = _diff(measurement.hip_circumference_cm, garment_size.hip_cm)

    scores = {
        "shoulder": _item_score(shoulder_diff, _TOLERANCE["shoulder"]),
        "chest": _item_score(chest_diff, _TOLERANCE["chest"]),
        "waist": _item_score(waist_diff, _TOLERANCE["waist"]),
        "hip": _item_score(hip_diff, _TOLERANCE["hip"]),
    }

    suitability_pct = sum(
        scores[k] * _WEIGHTS[k] for k in _WEIGHTS
    )

    diffs = [d for d in [shoulder_diff, chest_diff, waist_diff, hip_diff] if d is not None]
    avg_diff = float(sum(diffs)) / len(diffs) if diffs else 3.0
    fit_type = _classify_fit(avg_diff)

    return {
        "measurement_id": measurement.id,
        "garment_size_id": garment_size.id,
        "fit_type": fit_type,
        "suitability_pct": round(min(100.0, max(0.0, suitability_pct)), 1),
        "accuracy_grade": _accuracy_grade(measurement),
        "shoulder_diff_cm": shoulder_diff,
        "chest_diff_cm": chest_diff,
        "waist_diff_cm": waist_diff,
        "hip_diff_cm": hip_diff,
        "evaluation_details": {
            "scores": scores,
            "weights": _WEIGHTS,
            "tolerance": _TOLERANCE,
        },
    }


async def create_fit_evaluation(
    db: AsyncSession,
    measurement: BodyMeasurement,
    garment_size: GarmentSize,
) -> FitEvaluation:
    """핏 평가를 계산하고 DB에 저장한다."""
    data = compute_fit_evaluation(measurement, garment_size)
    evaluation = FitEvaluation(**data)
    db.add(evaluation)
    await db.flush()
    logger.info(
        "핏 평가 생성: measurement=%s, size=%s, suitability=%.1f%%",
        measurement.id, garment_size.id, data["suitability_pct"],
    )
    return evaluation


async def create_fit_evaluations_for_sizes(
    db: AsyncSession,
    measurement: BodyMeasurement,
    garment_sizes: list[GarmentSize],
) -> list[FitEvaluation]:
    """여러 사이즈에 대한 핏 평가를 일괄 생성한다."""
    evaluations = []
    for size in garment_sizes:
        ev = await create_fit_evaluation(db, measurement, size)
        evaluations.append(ev)
    return evaluations


def pick_recommended_size(
    evaluations: list[FitEvaluation],
    analyze_recommended: str | None = None,
    garment_sizes: list[GarmentSize] | None = None,
    primary_size_id: uuid.UUID | None = None,
) -> uuid.UUID | None:
    """추천 사이즈를 결정한다.

    우선순위:
      1. VTON analyze recommended_size (문자열 매칭)
      2. 최고 suitability_pct
      3. primary_garment_size_id (클라이언트 지정)
    """
    if not evaluations:
        return primary_size_id

    # 1순위: analyze 결과
    if analyze_recommended and garment_sizes:
        for gs in garment_sizes:
            if gs.size.lower() == analyze_recommended.lower():
                return gs.id

    # 2순위: 최고 suitability
    best = max(evaluations, key=lambda e: e.suitability_pct)
    return best.garment_size_id
