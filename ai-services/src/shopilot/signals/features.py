"""Feature engineering for the direct multi-step regression model (ADR-0009).

For a forecast horizon H, every lag feature of day t ends at t − H or earlier, so the H days after a
forecast origin are predicted from data known at the origin (direct strategy, no recursion).
Targets and lag features use log1p to stabilise variance.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np
import numpy.typing as npt

from shopilot.signals.calendar import EVENTS, event_matrix

FloatArray = npt.NDArray[np.float64]

WEEKDAY_LABELS = ("Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật")
"""Weekday dummies relative to Monday (Thứ 2)."""


@dataclass(frozen=True)
class FeatureSpec:
    code: str
    label: str
    group: str


def feature_specs(horizon: int) -> list[FeatureSpec]:
    """Column order of `build_features`."""
    return [
        FeatureSpec("lag_h", f"Giá trị cách {horizon} ngày", "Trễ"),
        FeatureSpec("lag_h7", f"Giá trị cách {horizon + 7} ngày", "Trễ"),
        FeatureSpec("roll7", f"Trung bình 7 ngày, trễ {horizon} ngày", "Thống kê trượt"),
        FeatureSpec("roll28", f"Trung bình 28 ngày, trễ {horizon} ngày", "Thống kê trượt"),
        FeatureSpec("roll28_std", f"Độ lệch chuẩn 28 ngày, trễ {horizon} ngày", "Thống kê trượt"),
        FeatureSpec("roll_same_weekday", "Trung bình 4 ngày cùng thứ gần nhất", "Thống kê trượt"),
        *(FeatureSpec(f"weekday_{i + 1}", label, "Lịch") for i, label in enumerate(WEEKDAY_LABELS)),
        *(FeatureSpec(event.code, event.label, "Sự kiện Việt Nam") for event in EVENTS),
        FeatureSpec("time", "Chỉ số thời gian (năm)", "Xu hướng"),
    ]


def _rolling(cumulative: FloatArray, anchors: npt.NDArray[np.int64], size: int) -> FloatArray:
    """Mean of the `size` values ending at each anchor (clipped at the start), from a prefix-sum
    array `cumulative` with `cumulative[k] = sum(x[:k])`. Anchors below 0 give 0."""
    ends = np.maximum(anchors, -1) + 1
    starts = np.maximum(ends - size, 0)
    counts = np.maximum(ends - starts, 1)
    return np.where(anchors >= 0, (cumulative[ends] - cumulative[starts]) / counts, 0.0)


def build_features(values: FloatArray, first_day: date, horizon: int, targets: range) -> FloatArray:
    """Feature rows for day indices `targets` (which may run past the end of `values`).

    Day index i is `first_day + i`. Lags reach back only to index `i − horizon`, which must be
    within `values`.
    """
    log_values = np.log1p(np.maximum(values, 0.0))
    index = np.arange(targets.start, targets.stop, dtype=np.int64)
    anchors = index - horizon
    padded = np.concatenate([log_values, [0.0]])
    lag_h = np.where(anchors >= 0, padded[np.clip(anchors, 0, None)], 0.0)
    lag_h7 = np.where(anchors - 7 >= 0, padded[np.clip(anchors - 7, 0, None)], lag_h)
    cumulative = np.concatenate([[0.0], np.cumsum(log_values)])
    squares = np.concatenate([[0.0], np.cumsum(log_values * log_values)])
    roll7 = _rolling(cumulative, anchors, 7)
    roll28 = _rolling(cumulative, anchors, 28)
    std28 = np.sqrt(np.maximum(_rolling(squares, anchors, 28) - roll28 * roll28, 0.0))
    # The latest same weekday at or before the anchor, then the 3 before it.
    latest = index - 7 * -(-horizon // 7)
    same_sum = np.zeros(len(index))
    same_count = np.zeros(len(index))
    for back in range(4):
        position = latest - 7 * back
        valid = position >= 0
        same_sum += np.where(valid, padded[np.clip(position, 0, None)], 0.0)
        same_count += valid
    same_weekday = np.where(same_count > 0, same_sum / np.maximum(same_count, 1), roll28)
    days = [first_day + timedelta(days=int(i)) for i in index]
    weekday = np.array([d.weekday() for d in days], dtype=np.int64)
    dummies = (weekday[:, None] == np.arange(1, 7)[None, :]).astype(np.float64)
    columns = [lag_h, lag_h7, roll7, roll28, std28, same_weekday]
    return np.column_stack([*columns, dummies, event_matrix(days), index / 365.0]).astype(
        np.float64
    )
