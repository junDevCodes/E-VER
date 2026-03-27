"""핏 평가 서비스 유닛 테스트."""

from __future__ import annotations

from decimal import Decimal
from unittest.mock import MagicMock

import pytest

from app.services.fit_evaluation import (
    _classify_fit,
    _diff,
    _item_score,
    compute_fit_evaluation,
    pick_recommended_size,
)


def test_diff_both_present():
    assert _diff(Decimal("90.0"), Decimal("95.0")) == Decimal("5.0")


def test_diff_negative():
    assert _diff(Decimal("100.0"), Decimal("95.0")) == Decimal("-5.0")


def test_diff_none_body():
    assert _diff(None, Decimal("95.0")) is None


def test_diff_none_garment():
    assert _diff(Decimal("90.0"), None) is None


def test_item_score_in_tolerance():
    score = _item_score(Decimal("4.0"), (2.0, 8.0))
    assert score == 100.0


def test_item_score_tight():
    score = _item_score(Decimal("-2.0"), (0.0, 3.0))
    assert score == 80.0  # 2cm below lower bound, 10 per cm


def test_item_score_loose():
    score = _item_score(Decimal("12.0"), (2.0, 8.0))
    assert score == 60.0  # 4cm above upper bound


def test_item_score_none():
    assert _item_score(None, (0.0, 3.0)) == 50.0


def test_classify_fit_slim():
    assert _classify_fit(0.5) == "slim"


def test_classify_fit_regular():
    assert _classify_fit(3.0) == "regular"


def test_classify_fit_oversize():
    assert _classify_fit(8.0) == "oversize"


def test_compute_fit_evaluation():
    measurement = MagicMock()
    measurement.id = "m1"
    measurement.shoulder_width_cm = Decimal("42.0")
    measurement.chest_circumference_cm = Decimal("90.0")
    measurement.waist_circumference_cm = Decimal("80.0")
    measurement.hip_circumference_cm = Decimal("95.0")
    measurement.accuracy_grade = "estimate"

    garment_size = MagicMock()
    garment_size.id = "s1"
    garment_size.shoulder_width_cm = Decimal("44.0")
    garment_size.chest_cm = Decimal("96.0")
    garment_size.waist_cm = Decimal("88.0")
    garment_size.hip_cm = Decimal("100.0")

    result = compute_fit_evaluation(measurement, garment_size)
    assert result["measurement_id"] == "m1"
    assert result["garment_size_id"] == "s1"
    assert 0 <= result["suitability_pct"] <= 100
    assert result["fit_type"] in ("slim", "regular", "oversize")
    assert result["shoulder_diff_cm"] == Decimal("2.0")
    assert result["chest_diff_cm"] == Decimal("6.0")


def test_pick_recommended_size_by_analyze():
    ev1 = MagicMock()
    ev1.garment_size_id = "s1"
    ev1.suitability_pct = 70.0

    size_m = MagicMock()
    size_m.id = "s1"
    size_m.size = "M"

    size_l = MagicMock()
    size_l.id = "s2"
    size_l.size = "L"

    result = pick_recommended_size(
        [ev1], analyze_recommended="M", garment_sizes=[size_m, size_l],
    )
    assert result == "s1"


def test_pick_recommended_size_by_suitability():
    ev1 = MagicMock()
    ev1.garment_size_id = "s1"
    ev1.suitability_pct = 70.0

    ev2 = MagicMock()
    ev2.garment_size_id = "s2"
    ev2.suitability_pct = 95.0

    result = pick_recommended_size([ev1, ev2])
    assert result == "s2"
