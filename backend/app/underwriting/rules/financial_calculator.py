"""Deterministic financial calculations driven by configurable rules_config.json.

All numerical metrics (CAGR, HLV, HLV Utilisation, PIR, YoY fluctuation) are computed
in pure Python — never delegated to an LLM.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..schemas.contracts import DerivedMetricDetail

_RULES_PATH = Path(__file__).resolve().parent / "rules_config.json"


def load_rules_config() -> dict[str, Any]:
    return json.loads(_RULES_PATH.read_text(encoding="utf-8"))


def format_inr(amount: float) -> str:
    """Format INR with Indian numbering system (e.g., ₹18,00,000, ₹2,00,00,000)."""
    neg = amount < 0
    n = round(abs(amount))
    s = str(n)
    if len(s) <= 3:
        out = s
    else:
        last3 = s[-3:]
        rest = s[:-3]
        parts: list[str] = []
        while len(rest) > 2:
            parts.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.append(rest)
        out = ",".join(reversed(parts)) + "," + last3
    return f"-₹{out}" if neg else f"₹{out}"


def resolve_hlv_multiplier(age: int, override: float | None = None, config: dict[str, Any] | None = None) -> float:
    if override is not None and override > 0:
        return float(override)
    cfg = config or load_rules_config()
    for band in cfg["hlv_multipliers_by_age"]:
        if band["min_age"] <= age <= band["max_age"]:
            return float(band["multiplier"])
    return 10.0


def _ay_sort_key(assessment_year: str) -> int:
    """Extract starting year from strings like 'AY 2025–26' or 'AY 2025-26'."""
    digits = "".join(ch if ch.isdigit() else " " for ch in assessment_year).split()
    return int(digits[0]) if digits else 0


def compute_financial_indicators(
    *,
    yearly_records: list[dict[str, Any]],
    age: int,
    requested_sum_assured: float,
    annual_premium: float,
    hlv_multiplier_override: float | None = None,
    declared_annual_income: float | None = None,
) -> dict[str, Any]:
    """Compute all indicative underwriting financial metrics deterministically.

    yearly_records: list of dicts containing at least `assessment_year` and `gross_total_income`.
    CAGR uses elapsed annual intervals: len(sorted_years) - 1 (for 3 AYs: 2 intervals).
    """
    cfg = load_rules_config()
    rule_version = str(cfg["rule_version"])
    thresholds = cfg["thresholds"]
    calc_date = datetime.now(timezone.utc).date().isoformat()

    ordered = sorted(yearly_records, key=lambda r: _ay_sort_key(str(r["assessment_year"])))
    if not ordered:
        return {
            "rule_version": rule_version,
            "calculation_date": calc_date,
            "metrics": [],
            "flags": [{"code": "NO_ITR_DATA", "severity": "HIGH", "message": "No extracted ITR records available for financial analysis."}],
            "summary": {},
        }

    oldest = ordered[0]
    latest = ordered[-1]
    latest_income = float(latest["gross_total_income"])
    oldest_income = float(oldest["gross_total_income"])
    elapsed_years = max(len(ordered) - 1, 1)

    if len(ordered) >= 2 and oldest_income > 0 and latest_income > 0:
        cagr_decimal = ((latest_income / oldest_income) ** (1.0 / elapsed_years)) - 1.0
    else:
        cagr_decimal = 0.0
    cagr_pct = round(cagr_decimal * 100.0, 2)

    hlv_mult = resolve_hlv_multiplier(age, hlv_multiplier_override, cfg)
    hlv = round(latest_income * hlv_mult, 2)
    hlv_util_pct = round((requested_sum_assured / hlv) * 100.0, 2) if hlv > 0 else 999.0
    pir_pct = round((annual_premium / latest_income) * 100.0, 2) if latest_income > 0 else 999.0

    # Status classification against configurable rules
    hlv_status = (
        "OPTIMAL"
        if hlv_util_pct <= thresholds["hlv_utilisation_optimal_max_pct"]
        else "MODERATE"
        if hlv_util_pct <= thresholds["hlv_utilisation_elevated_max_pct"]
        else "ALERT"
    )
    pir_status = (
        "OPTIMAL"
        if pir_pct <= thresholds["pir_optimal_max_pct"]
        else "ELEVATED"
        if pir_pct <= thresholds["pir_refer_max_pct"]
        else "ALERT"
    )
    cagr_status = "OPTIMAL" if cagr_pct >= 3.0 else ("MODERATE" if cagr_pct >= 0.0 else "ALERT")

    metrics: list[DerivedMetricDetail] = [
        DerivedMetricDetail(
            key="verified_annual_income",
            label="Verified Annual Income",
            value=latest_income,
            formatted_value=format_inr(latest_income),
            unit="INR/year",
            formula="Latest Filed Assessment Year Gross Total Income",
            inputs={"assessment_year": latest["assessment_year"], "gross_total_income": latest_income},
            calculation_date=calc_date,
            rule_version=rule_version,
            status="OPTIMAL" if latest_income >= thresholds["min_eligible_annual_income_inr"] else "ALERT",
        ),
        DerivedMetricDetail(
            key="income_cagr",
            label=f"Income Trend ({len(ordered)}-Year CAGR)",
            value=cagr_pct,
            formatted_value=f"{cagr_pct:+.2f}%",
            unit="% p.a.",
            formula="((Latest Income / Oldest Income) ^ (1 / Elapsed Annual Intervals)) - 1",
            inputs={
                "latest_income": latest_income,
                "latest_ay": latest["assessment_year"],
                "oldest_income": oldest_income,
                "oldest_ay": oldest["assessment_year"],
                "elapsed_annual_intervals": elapsed_years,
                "observations_count": len(ordered),
            },
            calculation_date=calc_date,
            rule_version=rule_version,
            status=cagr_status,
        ),
        DerivedMetricDetail(
            key="indicative_hlv",
            label="Indicative Human Life Value (HLV)",
            value=hlv,
            formatted_value=format_inr(hlv),
            unit="INR",
            formula="Verified Annual Income × HLV Multiplier",
            inputs={"annual_income": latest_income, "hlv_multiplier": hlv_mult, "applicant_age": age},
            calculation_date=calc_date,
            rule_version=rule_version,
            status="OPTIMAL",
        ),
        DerivedMetricDetail(
            key="requested_sum_assured",
            label="Requested Sum Assured",
            value=requested_sum_assured,
            formatted_value=format_inr(requested_sum_assured),
            unit="INR",
            formula="Applicant Proposed Life Cover Amount",
            inputs={"requested_sum_assured": requested_sum_assured},
            calculation_date=calc_date,
            rule_version=rule_version,
            status="OPTIMAL",
        ),
        DerivedMetricDetail(
            key="hlv_utilisation",
            label="HLV Utilisation",
            value=hlv_util_pct,
            formatted_value=f"{hlv_util_pct:.2f}%",
            unit="%",
            formula="(Requested Sum Assured / Indicative HLV) × 100",
            inputs={"requested_sum_assured": requested_sum_assured, "indicative_hlv": hlv},
            calculation_date=calc_date,
            rule_version=rule_version,
            status=hlv_status,
        ),
        DerivedMetricDetail(
            key="pir",
            label="Premium-to-Income Ratio (PIR)",
            value=pir_pct,
            formatted_value=f"{pir_pct:.2f}%",
            unit="%",
            formula="(Annual Premium / Verified Annual Income) × 100",
            inputs={"annual_premium": annual_premium, "annual_income": latest_income},
            calculation_date=calc_date,
            rule_version=rule_version,
            status=pir_status,
        ),
    ]

    # Fluctuation & affordability flags
    flags: list[dict[str, Any]] = []
    for idx in range(1, len(ordered)):
        prev_inc = float(ordered[idx - 1]["gross_total_income"])
        curr_inc = float(ordered[idx]["gross_total_income"])
        if prev_inc > 0:
            yoy_pct = ((curr_inc - prev_inc) / prev_inc) * 100.0
            if abs(yoy_pct) > thresholds["max_yoy_fluctuation_pct"]:
                flags.append(
                    {
                        "code": "UNUSUAL_INCOME_FLUCTUATION",
                        "severity": "MEDIUM",
                        "message": f"YoY income shift of {yoy_pct:+.1f}% between {ordered[idx - 1]['assessment_year']} and {ordered[idx]['assessment_year']} exceeds {thresholds['max_yoy_fluctuation_pct']}% threshold.",
                    }
                )

    if cagr_pct < 0:
        flags.append(
            {
                "code": "NEGATIVE_INCOME_TREND",
                "severity": "MEDIUM",
                "message": f"Declining multi-year income trend detected (CAGR {cagr_pct:.2f}%).",
            }
        )

    if hlv_util_pct > thresholds["hlv_utilisation_elevated_max_pct"]:
        flags.append(
            {
                "code": "EXCEEDS_HLV_CAP",
                "severity": "HIGH",
                "message": f"Requested Sum Assured ({format_inr(requested_sum_assured)}) exceeds indicative HLV ({format_inr(hlv)}) at {hlv_util_pct:.2f}%.",
            }
        )

    if pir_pct > thresholds["pir_refer_max_pct"]:
        flags.append(
            {
                "code": "AFFORDABILITY_PIR_BREACH",
                "severity": "HIGH",
                "message": f"Premium-to-Income Ratio ({pir_pct:.2f}%) exceeds {thresholds['pir_refer_max_pct']}% affordability threshold.",
            }
        )
    elif pir_pct > thresholds["pir_optimal_max_pct"]:
        flags.append(
            {
                "code": "AFFORDABILITY_PIR_ELEVATED",
                "severity": "MEDIUM",
                "message": f"Premium-to-Income Ratio ({pir_pct:.2f}%) is elevated (> {thresholds['pir_optimal_max_pct']}%).",
            }
        )

    if latest_income < thresholds["min_eligible_annual_income_inr"]:
        flags.append(
            {
                "code": "INCOME_BELOW_MIN_THRESHOLD",
                "severity": "HIGH",
                "message": f"Verified annual income ({format_inr(latest_income)}) is below minimum threshold ({format_inr(thresholds['min_eligible_annual_income_inr'])}).",
            }
        )

    if declared_annual_income and declared_annual_income > 0:
        variance_pct = abs(latest_income - declared_annual_income) / declared_annual_income * 100.0
        if variance_pct > thresholds["income_declaration_variance_warn_pct"]:
            flags.append(
                {
                    "code": "DECLARED_VS_ITR_VARIANCE",
                    "severity": "MEDIUM",
                    "message": f"ITR verified income ({format_inr(latest_income)}) differs from declared income ({format_inr(declared_annual_income)}) by {variance_pct:.1f}%.",
                }
            )

    return {
        "rule_version": rule_version,
        "calculation_date": calc_date,
        "metrics": [m.model_dump() for m in metrics],
        "flags": flags,
        "summary": {
            "verified_annual_income": latest_income,
            "income_cagr_pct": cagr_pct,
            "elapsed_annual_intervals": elapsed_years,
            "hlv_multiplier": hlv_mult,
            "indicative_hlv": hlv,
            "requested_sum_assured": requested_sum_assured,
            "hlv_utilisation_pct": hlv_util_pct,
            "annual_premium": annual_premium,
            "pir_pct": pir_pct,
            "latest_assessment_year": latest["assessment_year"],
            "oldest_assessment_year": oldest["assessment_year"],
            "indicative_only": True,
        },
    }
