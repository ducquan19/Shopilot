"""Model-based signals from the time-series analysis (`specs/domains.md` §9, ADR-0009).

Each detector reads a `signals.pipeline.Analysis` and returns drafts; `service.py` turns them into
recommendations. Numbers are query results or computed from them by the models; texts are
templates (no LLM).

- `revenue_forecast`: the shop's forecast for the next 7 / 28 days; interval half-width ≤ 35%.
- `demand_forecast`: a product's forecast ≥ 15% above / below its last 7 / 28 days, by a model
  that beats both baselines; half-width ≤ 35%.
- `demand_anomaly`: the last 7 days outside the conformal band of the forecast made before them,
  and ≥ 20% off.
- `trend_shift`: Mann–Kendall p < 0.05 on the last 12 weekly totals and Theil–Sen slope ≥ 2% of
  the mean week.
- `calendar_effect`: the 90% bootstrap interval of an event's lift excludes 0 and |lift| ≥ 5%.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Literal

import numpy as np

from shopilot.formatting import format_date, format_decimal, format_money
from shopilot.signals.backtest import Forecast
from shopilot.signals.calendar import EVENT_SHORT, upcoming
from shopilot.signals.eda import CalendarEffect
from shopilot.signals.models import MODEL_LABELS
from shopilot.signals.pipeline import TREND_WEEKS, Analysis, SeriesAnalysis

Area = Literal["product", "restock", "promotion", "channel", "customer"]
Confidence = Literal["low", "medium", "high"]

MAX_HALF_WIDTH = 0.35
DEMAND_CHANGE = 0.15
ANOMALY_MIN = 0.2
TREND_P = 0.05
TREND_STRONG_P = 0.01
TREND_SLOPE = 0.02
EFFECT_MIN = 0.05
EFFECT_STRONG_DAYS = 10
HIGH_WAPE = 0.15
MEDIUM_WAPE = 0.3
LOOKAHEAD_DAYS = 30
MODEL_COUNT = len(MODEL_LABELS)


@dataclass(frozen=True)
class Draft:
    signal: str
    key: str
    area: Area
    title: str
    finding: str
    evidence: list[dict[str, Any]]
    action: str
    confidence: Confidence
    impact: float | None = None
    assumptions: tuple[str, ...] = ()
    method: dict[str, str] | None = field(default=None)


# ── texts ───────────────────────────────────────────────────────────────


def _pct(value: float) -> str:
    return f"{format_decimal(100 * value)}%"


def _signed_pct(value: float) -> str:
    sign = "+" if value > 0 else ("−" if value < 0 else "")
    return f"{sign}{format_decimal(abs(100 * value))}%"


def rounded(value: float) -> float:
    """Forecasts are estimates: to 100.000đ from 10.000.000đ, else to 1.000đ."""
    step = 100_000 if abs(value) >= 10_000_000 else 1_000
    return float(round(value / step) * step)


def _money(value: float) -> str:
    return format_money(rounded(value))


def _evidence(label: str, value: float, fmt: str, question: str) -> dict[str, Any]:
    number: float | int = round(value) if fmt != "percent" else round(value, 1)
    return {"label": label, "value": number, "format": fmt, "question": question}


def _range(start: date, end: date) -> str:
    return f"từ {format_date(start)} đến {format_date(end)}"


def _cap(text: str) -> str:
    return text[:1].upper() + text[1:]


def _days_phrase(horizon: int) -> tuple[str, str]:
    """("28 ngày tới", "28 ngày gần nhất")."""
    return f"{horizon} ngày tới", f"{horizon} ngày gần nhất"


def _last_total(series: SeriesAnalysis, days: int) -> float:
    return float(series.values[-days:].sum())


def _subject(series: SeriesAnalysis) -> str:
    return "doanh thu cửa hàng" if series.kind == "total" else f"doanh thu {series.name}"


def _question(series: SeriesAnalysis, start: date, end: date) -> str:
    what = "Doanh thu" if series.kind == "total" else f"Doanh thu {series.name}"
    return f"{what} {_range(start, end)} là bao nhiêu?"


def _forecast_method(forecast: Forecast) -> dict[str, str]:
    """Plain words for shop owners; the technical scores go to `details`."""
    score, baseline = forecast.score, forecast.baseline
    rule = next(s for s in forecast.scores if s.code == "rule_average")
    tried = (
        f"Đã thử dự báo lại {forecast.folds} lần cho {forecast.horizon} ngày gần đây và so với "
        "thực tế"
    )
    if score.code == baseline.code:
        summary = (
            f"{tried}: trung bình lệch {_pct(score.wape)}. Dữ liệu chưa đủ đều để dự báo sát hơn "
            "cách đơn giản nhất."
        )
    elif score.wape < rule.wape:
        summary = (
            f"{tried}: trung bình lệch {_pct(score.wape)}, sát hơn cách lấy trung bình đơn giản "
            f"(lệch {_pct(rule.wape)})."
        )
    else:
        summary = f"{tried}: trung bình lệch {_pct(score.wape)}."
    details = (
        f"Mô hình: {MODEL_LABELS[forecast.model]}, chọn từ {MODEL_COUNT} mô hình bằng kiểm định "
        f"rolling-origin {forecast.folds} lần × {forecast.horizon} ngày. WAPE "
        f"{_pct(score.wape)} (trung bình 28 ngày: {_pct(rule.wape)}); MASE "
        f"{format_decimal(score.mase, 2)}. Khoảng dự báo 80% theo split-conformal."
    )
    return {"name": "Dự báo dựa trên lịch sử bán hàng", "summary": summary, "details": details}


def _forecast_confidence(forecast: Forecast) -> Confidence:
    score = forecast.score
    beats = score.mase < forecast.baseline.mase or score.code == forecast.baseline.code
    if score.wape <= HIGH_WAPE and beats:
        return "high"
    if score.wape <= MEDIUM_WAPE:
        return "medium"
    return "low"


# ── detectors ───────────────────────────────────────────────────────────


def revenue_forecast(analysis: Analysis, horizon: int) -> list[Draft]:
    total = analysis.total
    if total is None or horizon not in total.forecasts:
        return []
    forecast = total.forecasts[horizon]
    if forecast.half_width > MAX_HALF_WIDTH:
        return []
    ahead, recent = _days_phrase(horizon)
    end = total.last_day
    start = end - timedelta(days=horizon - 1)
    future_start, future_end = end + timedelta(days=1), end + timedelta(days=horizon)
    last = _last_total(total, horizon)
    change = forecast.total / last - 1 if last > 0 else 0.0
    question = _question(total, start, end)
    if change >= 0.05:
        trend_text = f"cao hơn {_pct(change)} so với {recent}"
        action = (
            f"Chuẩn bị hàng và nhân sự cho mức doanh thu khoảng {_money(forecast.total)} "
            f"trong {ahead}."
        )
    elif change <= -0.05:
        trend_text = f"thấp hơn {_pct(-change)} so với {recent}"
        action = (
            f"Giảm lượng nhập hàng dễ hỏng theo mức dự báo và cân nhắc khuyến mãi để kéo doanh "
            f"thu {ahead}."
        )
    else:
        trend_text = f"tương đương {recent}"
        action = f"Giữ kế hoạch nhập hàng và nhân sự như {recent}; nhu cầu dự báo ổn định."
    return [
        Draft(
            signal="revenue_forecast",
            key=f"total-{horizon}",
            area="restock",
            title=f"Dự báo doanh thu {ahead}: {_money(forecast.total)}",
            finding=(
                f"Doanh thu {_range(future_start, future_end)} dự báo khoảng "
                f"{_money(forecast.total)}, nhiều khả năng trong khoảng {_money(forecast.low)} – "
                f"{_money(forecast.high)}; {trend_text}."
            ),
            evidence=[
                _evidence(_cap(recent), last, "money", question),
                _evidence(f"Dự báo {ahead}", rounded(forecast.total), "money", question),
                _evidence("Độ lệch khi thử lại", 100 * forecast.score.wape, "percent", question),
            ],
            action=action,
            confidence=_forecast_confidence(forecast),
            assumptions=(
                "Không có thay đổi lớn về giá, kênh bán hay khuyến mãi so với dữ liệu đã có.",
                f"Khoảng dự báo dựa trên sai số của {forecast.folds} lần kiểm định gần nhất.",
            ),
            method=_forecast_method(forecast),
        )
    ]


def demand_forecast(analysis: Analysis, horizon: int) -> list[Draft]:
    drafts: list[Draft] = []
    ahead, recent = _days_phrase(horizon)
    for product in analysis.products:
        forecast = product.forecasts.get(horizon)
        if forecast is None or forecast.half_width > MAX_HALF_WIDTH:
            continue
        if forecast.score.mase >= forecast.baseline.mase:
            continue
        last = _last_total(product, horizon)
        if last <= 0:
            continue
        change = forecast.total / last - 1
        if abs(change) < DEMAND_CHANGE:
            continue
        end = product.last_day
        question = _question(product, end - timedelta(days=horizon - 1), end)
        rising = change > 0
        drafts.append(
            Draft(
                signal="demand_forecast",
                key=f"{product.name}-{'up' if rising else 'down'}",
                area="restock" if rising else "product",
                title=(
                    f"Chuẩn bị thêm {product.name} cho {ahead}"
                    if rising
                    else f"Giảm lượng chuẩn bị {product.name} cho {ahead}"
                ),
                finding=(
                    f"Dự báo {product.name} bán khoảng {_money(forecast.total)} trong {ahead} "
                    f"(nhiều khả năng {_money(forecast.low)} – {_money(forecast.high)}), "
                    f"{'cao' if rising else 'thấp'} hơn "
                    f"{_pct(abs(change))} so với {recent}."
                ),
                evidence=[
                    _evidence(_cap(recent), last, "money", question),
                    _evidence(f"Dự báo {ahead}", rounded(forecast.total), "money", question),
                    _evidence(
                        "Độ lệch khi thử lại", 100 * forecast.score.wape, "percent", question
                    ),
                ],
                action=(
                    f"Tăng lượng {product.name} chuẩn bị khoảng {_pct(change)} trong {ahead}."
                    if rising
                    else f"Giảm lượng {product.name} nhập hoặc pha chế sẵn khoảng "
                    f"{_pct(-change)} trong {ahead} để tránh tồn."
                ),
                confidence=_forecast_confidence(forecast),
                impact=rounded(forecast.total - last) if rising else None,
                assumptions=(
                    (f"Có đủ hàng để bán hết nhu cầu dự báo của {product.name}.",) if rising else ()
                ),
                method=_forecast_method(forecast),
            )
        )
    return drafts


def demand_anomaly(analysis: Analysis) -> list[Draft]:
    drafts: list[Draft] = []
    series = [s for s in (analysis.total, *analysis.products) if s is not None]
    for item in series:
        anomaly = item.anomaly
        week = item.forecasts.get(7)
        if anomaly is None or week is None or not anomaly.flagged:
            continue
        if abs(anomaly.deviation) < ANOMALY_MIN:
            continue
        end = item.last_day
        start = end - timedelta(days=6)
        question = _question(item, start, end)
        high = anomaly.deviation > 0
        label = "Cửa hàng" if item.kind == "total" else item.name
        drafts.append(
            Draft(
                signal="demand_anomaly",
                key=f"{item.name}-{'high' if high else 'low'}",
                area="restock" if high else "product",
                title=(
                    f"{label} bán cao bất thường 7 ngày qua"
                    if high
                    else f"{label} bán thấp bất thường 7 ngày qua"
                ),
                finding=(
                    f"{_cap(_subject(item))} {_range(start, end)} đạt "
                    f"{format_money(anomaly.actual)}, {'cao' if high else 'thấp'} hơn "
                    f"{_pct(abs(anomaly.deviation))} so với mức dự kiến "
                    f"{_money(anomaly.forecast)}; bình thường chỉ lệch tối đa khoảng "
                    f"{_pct(anomaly.half_width)}."
                ),
                evidence=[
                    _evidence("7 ngày gần nhất", anomaly.actual, "money", question),
                    _evidence("Mức dự kiến", rounded(anomaly.forecast), "money", question),
                    _evidence("Chênh lệch", 100 * anomaly.deviation, "percent", question),
                ],
                action=(
                    "Tìm nguyên nhân (khuyến mãi, kênh mới, khách sỉ…) và chuẩn bị thêm hàng nếu "
                    "nhu cầu còn tiếp diễn."
                    if high
                    else "Kiểm tra tồn kho, giá, chất lượng và đánh giá của khách để tìm nguyên "
                    "nhân sụt giảm."
                ),
                confidence="high" if abs(anomaly.deviation) >= 2 * anomaly.half_width else "medium",
                impact=None if high else rounded(anomaly.forecast - anomaly.actual),
                assumptions=(
                    ()
                    if high
                    else ("Tìm ra và khắc phục nguyên nhân thì doanh thu về lại mức dự báo.",)
                ),
                method={
                    "name": "So với mức bán dự kiến",
                    "summary": (
                        "Mức dự kiến chỉ tính từ dữ liệu trước 7 ngày này. Trong "
                        f"{len(week.fold_errors) - 1} tuần trước đó, doanh thu thực tế lệch dự "
                        f"kiến tối đa khoảng {_pct(anomaly.half_width)}; tuần này lệch "
                        f"{_pct(abs(anomaly.deviation))}."
                    ),
                    "details": (
                        f"Mô hình: {MODEL_LABELS[week.model]}. Dải bình thường "
                        f"±{_pct(anomaly.half_width)} theo split-conformal trên "
                        f"{len(week.fold_errors) - 1} lần kiểm định rolling-origin 7 ngày (không "
                        "dùng tuần đang xét)."
                    ),
                },
            )
        )
    return drafts


def trend_shift(analysis: Analysis, skip: set[str]) -> list[Draft]:
    """`skip`: products a rule signal already covers (product_rising / product_declining)."""
    drafts: list[Draft] = []
    series = [s for s in (analysis.total, *analysis.products) if s is not None]
    for item in series:
        if item.name in skip or len(item.weekly) < TREND_WEEKS:
            continue
        test = item.trend
        mean = float(item.weekly.mean())
        if mean <= 0 or test.p_value >= TREND_P:
            continue
        relative = test.slope / mean
        if abs(relative) < TREND_SLOPE:
            continue
        end = item.last_day
        start = end - timedelta(days=7 * TREND_WEEKS - 1)
        first = float(np.mean(item.weekly[:4]))
        last = float(np.mean(item.weekly[-4:]))
        rising = relative > 0
        label = "Doanh thu cửa hàng" if item.kind == "total" else item.name
        question = _question(item, start, end)
        drafts.append(
            Draft(
                signal="trend_shift",
                key=f"{item.name}-{'up' if rising else 'down'}",
                area="product",
                title=(
                    f"{label} tăng đều {TREND_WEEKS} tuần qua"
                    if rising
                    else f"{label} giảm đều {TREND_WEEKS} tuần qua"
                ),
                finding=(
                    f"Doanh thu theo tuần của {label if item.kind != 'total' else 'cửa hàng'} "
                    f"{_range(start, end)} có xu hướng {'tăng' if rising else 'giảm'} rõ rệt, "
                    f"trung bình {_signed_pct(relative)} mỗi tuần; trung bình 4 tuần gần nhất "
                    f"{format_money(last)}, 4 tuần đầu {format_money(first)}."
                ),
                evidence=[
                    _evidence("TB 4 tuần đầu", first, "money", question),
                    _evidence("TB 4 tuần gần nhất", last, "money", question),
                    _evidence("Thay đổi mỗi tuần", 100 * relative, "percent", question),
                ],
                action=_trend_action(item, rising),
                confidence="high" if test.p_value < TREND_STRONG_P else "medium",
                method={
                    "name": f"Xu hướng {TREND_WEEKS} tuần",
                    "summary": (
                        f"Đã kiểm tra doanh thu từng tuần trong {TREND_WEEKS} tuần: doanh thu "
                        f"{'tăng' if rising else 'giảm'} gần như liên tục, không phải do vài "
                        "tuần đột biến."
                    ),
                    "details": (
                        f"Kiểm định Mann–Kendall trên {TREND_WEEKS} tổng tuần: p = "
                        f"{format_decimal(test.p_value, 3)}, tau = {format_decimal(test.tau, 2)}; "
                        f"độ dốc Theil–Sen {_signed_pct(relative)} mỗi tuần."
                    ),
                },
            )
        )
    return drafts


def _trend_action(item: SeriesAnalysis, rising: bool) -> str:
    if item.kind == "total":
        return (
            "Tăng dần lượng nhập hàng và nhân sự theo đà tăng, giữ chất lượng phục vụ."
            if rising
            else "Rà soát giá, sản phẩm chủ lực và kênh bán; chạy khuyến mãi kéo khách quay lại."
        )
    return (
        f"Ưu tiên tồn kho và quảng bá {item.name}; cân nhắc bán kèm với sản phẩm bán chậm."
        if rising
        else f"Xem lại giá, trưng bày và chạy thử khuyến mãi cho {item.name}; nếu vẫn giảm, "
        "giảm lượng nhập."
    )


def _daily_level(analysis: Analysis) -> float:
    total = analysis.total
    return _last_total(total, 28) / 28 if total is not None else 0.0


def calendar_effect(analysis: Analysis, lookahead: int | None) -> list[Draft]:
    """With `lookahead`, only events that occur in the next `lookahead` days."""
    drafts: list[Draft] = []
    level = _daily_level(analysis)
    total = analysis.total
    if total is None:
        return []
    end = total.last_day
    question = f"Doanh thu theo ngày {_range(total.first_day, end)}?"
    for effect in analysis.effects:
        if not effect.significant or abs(effect.lift) < EFFECT_MIN:
            continue
        days = upcoming(effect.code, end, lookahead or 365)
        if lookahead is not None and not days:
            continue
        drafts.append(_effect_draft(effect, days, level, question, lookahead))
    return drafts


def _effect_draft(
    effect: CalendarEffect,
    days: list[date],
    level: float,
    question: str,
    lookahead: int | None,
) -> Draft:
    short = EVENT_SHORT[effect.code]
    positive = effect.lift > 0
    shown = ", ".join(f"{d.day}/{d.month}" for d in days[:6])
    when = f" ({shown}{'…' if len(days) > 6 else ''})" if days and lookahead else ""
    impact = effect.lift * level * len(days) if positive and days else None
    return Draft(
        signal="calendar_effect",
        key=effect.code,
        area="promotion",
        title=(
            f"Tận dụng {short}: doanh thu cao hơn {_pct(effect.lift)}"
            if positive
            else f"{_cap(short)}: doanh thu thấp hơn {_pct(-effect.lift)}"
        ),
        finding=(
            f"Trên {effect.days} ngày {short} trong dữ liệu, doanh thu trung bình "
            f"{'cao' if positive else 'thấp'} hơn {_pct(abs(effect.lift))} so với ngày thường "
            f"cùng thứ (nhiều khả năng từ {_signed_pct(effect.low)} đến "
            f"{_signed_pct(effect.high)})."
        ),
        evidence=[
            _evidence("Chênh lệch trung bình", 100 * effect.lift, "percent", question),
            _evidence("Ít nhất", 100 * effect.low, "percent", question),
            _evidence("Nhiều nhất", 100 * effect.high, "percent", question),
        ],
        action=(
            f"Lên chương trình khuyến mãi và chuẩn bị thêm hàng cho {short}{when}."
            if positive
            else f"Giảm lượng hàng dễ hỏng và xếp lại lịch nhân sự cho {short}{when}."
        ),
        confidence="high" if effect.days >= EFFECT_STRONG_DAYS else "medium",
        impact=impact,
        assumptions=(
            (
                f"Mức tăng của {short} lặp lại như trong dữ liệu; mức nền là doanh thu trung bình "
                "28 ngày gần nhất.",
            )
            if impact
            else ()
        ),
        method={
            "name": f"So sánh {short} với ngày thường",
            "summary": (
                f"So {effect.days} ngày {short} trong dữ liệu với ngày thường cùng thứ, gần cùng "
                "thời điểm. Kết quả vẫn giữ khi kiểm tra lại nhiều lần với các ngày khác nhau."
            ),
            "details": (
                "Mức nền = trung vị trượt 29 ngày + hệ số mùa vụ theo thứ (phân rã cộng tính). "
                "Khoảng tin cậy 90% bằng bootstrap phân vị (1.000 lần lấy mẫu lại): "
                f"{_signed_pct(effect.low)} đến {_signed_pct(effect.high)}."
            ),
        },
    )
