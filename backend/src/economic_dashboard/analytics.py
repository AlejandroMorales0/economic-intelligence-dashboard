"""Calendar-aligned analytics using stored original-unit observations."""

import math
from datetime import date

from .fred import IngestionError, validate_range


def cpi_lookback_start(start: str) -> str:
    validate_range(start, None)
    period = date.fromisoformat(start)
    if period.year < 2:
        raise IngestionError("CPI ingestion needs a start year of at least 0002 for its 12-month lookback.")
    return date(period.year - 1, period.month, 1).isoformat()


def inflation_yoy(rows: list[dict], start: str, end: str | None = None) -> list[dict]:
    """Emit a monthly spine. Missing current/prior values produce null, never zero."""
    validate_range(start, end)
    if not rows:
        return []
    by_date = {row["date"]: row for row in rows}
    first = date.fromisoformat(start)
    period = date(first.year, first.month, 1)
    last = min(rows[-1]["date"], end) if end else rows[-1]["date"]
    result = []
    while period.isoformat() <= last:
        key = period.isoformat()
        if key >= start:
            current = by_date.get(key)
            prior = by_date.get(date(period.year - 1, period.month, 1).isoformat()) if period.year > 1 else None
            value = None
            if current and prior and current["value"] is not None and prior["value"] is not None:
                if current["value"] <= 0 or prior["value"] <= 0:
                    raise IngestionError("CPI values must be positive to calculate inflation.")
                value = (current["value"] / prior["value"] - 1) * 100
                if not math.isfinite(value) or value <= -100:
                    raise IngestionError("Calculated inflation exceeds numeric precision limits.")
            result.append({"date": key, "value": value,
                           "realtime_start": current["realtime_start"] if current else None,
                           "realtime_end": current["realtime_end"] if current else None})
        if period.year == 9999 and period.month == 12:
            break
        period = date(period.year + (period.month == 12), period.month % 12 + 1, 1)
    return result


def gdp_lookback_start(start: str) -> str:
    """Fetch four preceding quarters to support QoQ and YoY from the first view period."""
    validate_range(start, None)
    period = date.fromisoformat(start)
    if period.year < 2:
        raise IngestionError("GDP ingestion needs a start year of at least 0002 for its four-quarter lookback.")
    return date(period.year - 1, (period.month - 1) // 3 * 3 + 1, 1).isoformat()


def quarterly_levels(rows: list[dict], start: str, end: str | None = None) -> list[dict]:
    """Build quarter-start observations; absent quarters stay visible as nulls."""
    validate_range(start, end)
    if not rows:
        return []
    by_date = {row["date"]: row for row in rows}
    first = date.fromisoformat(max(start, rows[0]["date"]))
    period = date(first.year, (first.month - 1) // 3 * 3 + 1, 1)
    last = min(rows[-1]["date"], end) if end else rows[-1]["date"]
    result = []
    while period.isoformat() <= last:
        key = period.isoformat()
        if key >= start:
            result.append(by_date.get(key, {"date": key, "value": None,
                                           "realtime_start": None, "realtime_end": None}))
        if period.year == 9999 and period.month == 10:
            break
        period = date(period.year + (period.month == 10), (period.month + 2) % 12 + 1, 1)
    return result


def gdp_growth(rows: list[dict], start: str, end: str | None = None,
               mode: str = "qoq_annualized") -> list[dict]:
    """Match quarter dates, derive at full precision, and keep gaps in either input."""
    if mode not in {"qoq", "qoq_annualized", "yoy"}:
        raise IngestionError("Unsupported GDP growth calculation.")
    by_date = {row["date"]: row for row in rows}
    lag_months = 12 if mode == "yoy" else 3
    power = 4 if mode == "qoq_annualized" else 1
    result = []
    for row in quarterly_levels(rows, start, end):
        period = date.fromisoformat(row["date"])
        previous_month = (period.year - 1) * 12 + period.month - 1 - lag_months
        prior_date = date(previous_month // 12 + 1, previous_month % 12 + 1, 1).isoformat() if previous_month >= 0 else None
        prior = by_date.get(prior_date)
        value = None
        if row["value"] is not None and prior is not None and prior["value"] is not None:
            if row["value"] <= 0 or prior["value"] <= 0:
                raise IngestionError("GDP levels must be positive to calculate growth.")
            try:
                value = ((row["value"] / prior["value"]) ** power - 1) * 100
            except OverflowError:
                raise IngestionError("Calculated GDP growth exceeds numeric precision limits.") from None
            if not math.isfinite(value) or value <= -100:
                raise IngestionError("Calculated GDP growth exceeds numeric precision limits.")
        result.append({**row, "value": value})
    return result
