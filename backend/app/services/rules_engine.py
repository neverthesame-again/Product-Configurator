"""Deterministic, config-driven underwriting rules.

Everything here is a pure function of its inputs plus the JSON config in ``app/data``.
No LLM is involved. Agents call these functions as their "tools", and the UI never
re-implements any of this logic.
"""
from __future__ import annotations

import hashlib
import json
import math
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

DECISION_LABELS = {
    "STP_ACCEPT": "STP Accept",
    "RATED": "Accepted - Rated",
    "MANUAL_REVIEW": "Manual Review",
    "COUNTER_OFFER": "Counter-Offer",
    "DECLINE": "Decline",
}

DISCLAIMER = "Illustrative quotation on mock data. Not an offer of insurance."


class RulesError(Exception):
    """A business-rule or validation failure that should be shown to the user (HTTP 422)."""

    def __init__(self, code: str, message: str, field: str | None = None, suggestion: str | None = None,
                 status: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.field = field
        self.suggestion = suggestion
        self.status = status

    def to_detail(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "field": self.field, "suggestion": self.suggestion}


# --------------------------------------------------------------------------- config

def _load(name: str) -> Any:
    with open(DATA_DIR / name, encoding="utf-8") as fh:
        return json.load(fh)


@lru_cache(maxsize=None)
def products() -> list[dict[str, Any]]:
    return _load("products.json")


@lru_cache(maxsize=None)
def disease_master() -> dict[str, Any]:
    return _load("diseases.json")


@lru_cache(maxsize=None)
def rules() -> dict[str, Any]:
    return _load("uw_rules.json")


@lru_cache(maxsize=None)
def rate_table() -> dict[str, Any]:
    return _load("rate_table.json")


@lru_cache(maxsize=None)
def aadhaar_profiles() -> list[dict[str, Any]]:
    return _load("aadhaar_mock.json")["profiles"]


def get_product(code: str) -> dict[str, Any]:
    for p in products():
        if p["code"] == code:
            return p
    raise RulesError("UNKNOWN_PRODUCT", f"Unknown product code '{code}'.", field="product_code", status=404)


# --------------------------------------------------------------------------- formatting helpers

def inr(amount: float | int | None) -> str:
    """Format an amount with Indian digit grouping, e.g. 1250000 -> '₹12,50,000'."""
    if amount is None:
        return "-"
    n = int(round(amount))
    sign = "-" if n < 0 else ""
    s = str(abs(n))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups + [tail])
    return f"{sign}₹{s}"


def r2(x: float) -> float:
    return round(x + 0.0, 2)


def floor_lakh(amount: float) -> int:
    """Round down to the nearest ₹1,00,000 (used for suggested sums assured)."""
    return int(math.floor(amount / 100000.0) * 100000)


# --------------------------------------------------------------------------- Aadhaar (demo only)

_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]


def verhoeff_valid(number: str) -> bool:
    """Verhoeff check-digit test used to reject mistyped Aadhaar numbers."""
    c = 0
    for i, ch in enumerate(reversed(number)):
        c = _D[c][_P[i % 8][int(ch)]]
    return c == 0


def validate_aadhaar(number: str) -> str | None:
    """Return an error message, or None when the number is well-formed."""
    cfg = rules()["aadhaar"]
    if not number.isdigit() or len(number) != cfg["length"]:
        return f"Aadhaar must be exactly {cfg['length']} digits."
    # Every other failure is reported the same way, without saying which check failed.
    if number[0] in cfg["first_digit_not_in"] or not verhoeff_valid(number):
        return "Invalid Aadhaar number."
    return None


def mock_ekyc_record(number: str) -> dict[str, Any]:
    """The mock eKYC record for a (valid) Aadhaar number, without the number itself.

    The six profiles in ``aadhaar_mock.json`` are fixed. Any other number gets a profile generated
    deterministically from the number, so the same number always yields the same person.
    """
    for p in aadhaar_profiles():
        if p["number"] == number:
            return {k: v for k, v in p.items() if k != "number"}

    pool = _load("aadhaar_mock.json")["generated_pool"]
    n = int.from_bytes(hashlib.sha256(number.encode()).digest()[:12], "big")

    def pick(options: list[Any]) -> Any:
        nonlocal n
        n, i = divmod(n, len(options))
        return options[i]

    age_lo, age_hi = pool["age_range"]["min"], pool["age_range"]["max"]
    gender = pick(["M", "F"])
    place = pick(pool["places"])
    first = pick(pool["first_names_m"] if gender == "M" else pool["first_names_f"])
    return {
        "name": f"{first} {pick(pool['last_names'])}",
        "gender": gender,
        "age": age_lo + pick(list(range(age_hi - age_lo + 1))),
        "days_past_birthday": pick(list(range(300))),
        "scenario": "Generated mock profile",
        "address": {
            "house": place["house"], "street": place["street"], "locality": place["locality"],
            "district": place["district"], "state": place["state"],
            "pin": f"{place['pin_prefix']}{pick(list(range(100))):02d}",
        },
    }


def mask_aadhaar(number: str) -> str:
    return f"XXXX XXXX {number[-4:]}"


# --------------------------------------------------------------------------- income bands

def income_bands() -> list[dict[str, Any]]:
    return rules()["income_bands"]


def resolve_income(annual_income: int | None, band_code: str | None) -> tuple[int, dict[str, Any] | None]:
    """Annual salary arrives as a range (band). Underwriting assesses the band's lower bound.

    A plain numeric ``annual_income`` is still accepted for API clients and tests.
    """
    if band_code:
        band = next((b for b in income_bands() if b["code"] == band_code), None)
        if band is None:
            raise RulesError("UNKNOWN_INCOME_BAND", f"Unknown salary range '{band_code}'.", field="income_band")
        return int(band["assessed_income"]), band
    if annual_income:
        return int(annual_income), None
    raise RulesError("INCOME_REQUIRED", "Select the annual salary range.", field="income_band")


# --------------------------------------------------------------------------- age

def compute_age(dob: date, today: date | None = None) -> int:
    """Age last birthday."""
    today = today or date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def dob_for_age(age: int, days_past_birthday: int, today: date | None = None) -> date:
    """Build a DOB so that the person is exactly ``age`` today (mock data stays stable over time)."""
    today = today or date.today()
    base = today - timedelta(days=days_past_birthday)
    try:
        return base.replace(year=base.year - age)
    except ValueError:  # 29 Feb
        return base.replace(year=base.year - age, day=28)


# --------------------------------------------------------------------------- eligibility

def eligibility_check(product: dict[str, Any], age: int) -> dict[str, Any]:
    entry = product["entry_age"]
    if age < entry["min"] or age > entry["max"]:
        return {
            "eligible": False,
            "reason": f"Not eligible: entry age {entry['min']}–{entry['max']}",
            "term_range": None,
        }
    pt = product.get("policy_term") or {"min": 1, "max": 100}
    mat = product.get("maturity_age") or {"min": 0, "max": 200}
    lo = max(pt["min"], mat["min"] - age)
    hi = min(pt["max"], mat["max"] - age)
    if lo > hi:
        return {
            "eligible": False,
            "reason": f"Not eligible: no policy term fits maturity age {mat['min']}–{mat['max']}",
            "term_range": None,
        }
    return {"eligible": True, "reason": None, "term_range": {"min": lo, "max": hi}}


# --------------------------------------------------------------------------- HLV

def hlv_multiple(age: int) -> int:
    for band in rules()["hlv_multipliers"]:
        if band["min_age"] <= age <= band["max_age"]:
            return band["multiple"]
    return rules()["hlv_multipliers"][-1]["multiple"]


def hlv_calc(income: float, age: int) -> dict[str, Any]:
    mult = hlv_multiple(age)
    return {"annual_income": income, "multiplier": mult, "max_hlv": r2(income * mult)}


def suggested_sum_assured(product: dict[str, Any], max_hlv: float) -> int:
    """Agent-suggested sum assured: the HLV cap, bounded by the product's own SA limits."""
    sa = product["sum_assured"]
    cap = max_hlv if sa["max"] is None else min(max_hlv, sa["max"])
    return max(int(sa["min"]), floor_lakh(cap))


# --------------------------------------------------------------------------- medical

def medical_assess(codes: list[str]) -> dict[str, Any]:
    master = {d["code"]: d for d in disease_master()["diseases"]}
    cfg = rules()["medical"]
    items = []
    for code in codes:
        d = master.get(code)
        if d is None:
            raise RulesError("UNKNOWN_DISEASE", f"Unknown condition code '{code}'.", field="diseases")
        items.append(d)

    emr = sum(d["emr_points"] for d in items)
    reasons: list[str] = []
    loading_pct = 0.0
    decision = "STP_ACCEPT"

    declines = [d for d in items if d["decision_hint"] == "DECLINE"]
    manuals = [d for d in items if d["decision_hint"] in ("MANUAL", "POSTPONE")]
    if declines:
        decision = "DECLINE"
        reasons.append("Decline condition(s): " + ", ".join(d["name"] for d in declines))
    elif manuals:
        decision = "MANUAL_REVIEW"
        for d in manuals:
            if d["decision_hint"] == "POSTPONE":
                reasons.append(f"{d['name']}: postpone {cfg['postpone_months']} months from the event, underwriter to confirm")
            else:
                reasons.append(f"{d['name']}: requires manual underwriting")
    elif emr <= cfg["standard_max_emr"]:
        decision = "STP_ACCEPT"
        reasons.append(
            f"Total EMR {emr} is within the standard limit (0–{cfg['standard_max_emr']})" if items
            else "No pre-existing conditions declared"
        )
    elif emr <= cfg["rated_max_emr"]:
        decision = "RATED"
        lo, hi = cfg["rated_loading_pct"]["min"], cfg["rated_loading_pct"]["max"]
        span = cfg["rated_max_emr"] - cfg["standard_max_emr"] - 1
        loading_pct = round(lo + (emr - (cfg["standard_max_emr"] + 1)) * (hi - lo) / span, 1)
        reasons.append(
            f"Total EMR {emr} is in the rated band ({cfg['standard_max_emr'] + 1}–{cfg['rated_max_emr']}): "
            f"{loading_pct}% extra premium loading"
        )
    elif emr <= cfg["manual_max_emr"]:
        decision = "MANUAL_REVIEW"
        reasons.append(f"Total EMR {emr} is in the manual-review band ({cfg['rated_max_emr'] + 1}–{cfg['manual_max_emr']})")
    else:
        decision = "DECLINE"
        reasons.append(f"Total EMR {emr} exceeds {cfg['manual_max_emr']}")

    return {
        "emr_total": emr,
        "items": [
            {"code": d["code"], "name": d["name"], "system": d["system"], "emr_points": d["emr_points"],
             "decision_hint": d["decision_hint"]}
            for d in items
        ],
        "decision": decision,
        "loading_pct": loading_pct,
        "reasons": reasons,
        "thresholds": cfg,
    }


# --------------------------------------------------------------------------- pricing

def age_band(age: int) -> str:
    for band in rate_table()["age_bands"]:
        lo, hi = (int(x) for x in band.split("-"))
        if lo <= age <= hi:
            return band
    raise RulesError("NO_RATE_BAND", f"No illustrative rate band for age {age}.", field="age")


def high_sa_rebate_pct(code: str, age: int, sa: float) -> float:
    cfg = rate_table().get("high_sa_rebate", {}).get(code)
    if not cfg:
        return 0.0
    group = next((g for g in cfg["age_groups"] if g["min_age"] <= age <= g["max_age"]), None)
    if group is None:
        return 0.0
    for idx, band in enumerate(cfg["sa_bands"]):
        if sa >= band["min"] and (band["max"] is None or sa < band["max"]):
            return float(group["pct"][idx])
    return 0.0


def ppt_years(ppt: str, term: int) -> int:
    if ppt == "SINGLE":
        return 1
    if ppt == "REGULAR":
        return term
    if ppt.startswith("LIMITED_"):
        return int(ppt.split("_", 1)[1])
    raise RulesError("BAD_PPT", f"Unknown premium payment term '{ppt}'.", field="ppt")


def compute_premium(*, product: dict[str, Any], gender: str, age: int, smoker: bool, sum_assured: float,
                    mode: str, ppt: str, term: int, medical_loading_pct: float = 0.0,
                    enforce_min: bool = True) -> dict[str, Any]:
    """base -> high-SA rebate -> limited-pay factor -> medical loading -> modal loading -> GST."""
    rt = rate_table()
    band = age_band(age)
    smoke_key = "Y" if (smoker and product.get("smoker_rates")) else "N"
    try:
        rate = rt["rates"][product["code"]][gender][smoke_key][band]
    except KeyError:
        raise RulesError("NO_RATE", f"No illustrative rate for {product['code']} / {gender} / {band}.") from None

    base = rate * sum_assured / 1000.0
    rebate_pct = high_sa_rebate_pct(product["code"], age, sum_assured)
    rebate_amt = base * rebate_pct / 100.0
    after_rebate = base - rebate_amt

    factors = rt.get("ppt_factors", {})
    if ppt == "SINGLE":
        ppt_factor = float(rt.get("single_premium_term_factor", 0.78)) * term
    else:
        ppt_factor = float(factors.get(ppt, 1.0))
    ppt_adj = after_rebate * (ppt_factor - 1.0)
    adjusted = after_rebate + ppt_adj

    med_amt = adjusted * medical_loading_pct / 100.0
    net_annual = adjusted + med_amt  # annual (or single) premium before modal loading and GST

    gst_pct = float(rt["gst_pct"])
    is_single = ppt == "SINGLE"
    modes: dict[str, Any] = {}
    for m in (["YEARLY"] if is_single else product["premium_modes"]):
        ml = 0.0 if is_single else float(product.get("modal_loading", {}).get(m, 0.0))
        per_year = 2 if m == "HALF_YEARLY" else 1
        inst = net_annual * (1.0 + ml) / per_year
        gst = inst * gst_pct / 100.0
        modes[m] = {
            "modal_loading_pct": round(ml * 100, 2),
            "instalments_per_year": per_year,
            "instalment_pre_gst": r2(inst),
            "gst_amount": r2(gst),
            "total_instalment": r2(inst + gst),
            "annual_premium_with_gst": r2((inst + gst) * per_year),
        }

    sel_mode = "YEARLY" if is_single else mode
    if sel_mode not in modes:
        raise RulesError("BAD_MODE", f"Premium mode '{mode}' is not offered for this product.", field="mode")
    sel = modes[sel_mode]

    min_inst = product.get("min_instalment_premium")
    if enforce_min and min_inst and sel["instalment_pre_gst"] < min_inst:
        per_unit = sel["instalment_pre_gst"] / sum_assured if sum_assured else 0
        needed = math.ceil(min_inst / per_unit / 10000.0) * 10000 if per_unit else None
        tips = []
        if needed:
            tips.append(f"increase the sum assured to about {inr(needed)}")
        if sel_mode == "HALF_YEARLY" and modes.get("YEARLY", {}).get("instalment_pre_gst", 0) >= min_inst:
            tips.append("or switch to yearly mode")
        raise RulesError(
            "BELOW_MIN_PREMIUM",
            f"The {sel_mode.replace('_', ' ').lower()} instalment premium {inr(sel['instalment_pre_gst'])} is below the "
            f"product minimum of {inr(min_inst)}.",
            field="sum_assured",
            suggestion=("Try to " + " ".join(tips) + ".") if tips else None,
        )

    return {
        "rate_label": rt["_label"],
        "age_band": band,
        "rate_per_1000_sa": rate,
        "base_premium": r2(base),
        "rebate_pct": rebate_pct,
        "rebate_amount": r2(rebate_amt),
        "ppt_factor": round(ppt_factor, 4),
        "ppt_adjustment": r2(ppt_adj),
        "medical_loading_pct": medical_loading_pct,
        "medical_loading_amount": r2(med_amt),
        "net_annual_premium": r2(net_annual),
        "mode": sel_mode,
        "modal_loading_pct": sel["modal_loading_pct"],
        "modal_loading_amount": r2(net_annual * sel["modal_loading_pct"] / 100.0),
        "instalments_per_year": sel["instalments_per_year"],
        "instalment_pre_gst": sel["instalment_pre_gst"],
        "gst_pct": gst_pct,
        "gst_amount": sel["gst_amount"],
        "total_instalment": sel["total_instalment"],
        "annual_premium_with_gst": sel["annual_premium_with_gst"],
        "modes": modes,
        "single_premium": is_single,
    }


# --------------------------------------------------------------------------- financial underwriting

def _worst(*decisions: str) -> str:
    order = rules()["decision_severity"]
    return max(decisions, key=order.index)


def worst_decision(*decisions: str) -> str:
    return _worst(*decisions)


def documents_for(sa: float, flags: set[str] | None = None, has_conditions: bool = False) -> list[str]:
    cfg = rules()
    flags = flags or set()
    docs: list[str] = []
    for band in cfg["documents_by_sa"]:
        if band["max_sa"] is None or sa <= band["max_sa"]:
            docs += band["docs"]
            break
    if "HLV_MANUAL" in flags:
        docs += cfg["manual_review_docs"]
    if "PIR_ELEVATED" in flags:
        docs += cfg["elevated_pir_docs"]
    if has_conditions:
        docs.append("Medical reports for declared conditions")
    if "MEDICAL_MANUAL" in flags:
        docs.append("Medical examination report (MER)")
    seen: set[str] = set()
    return [d for d in docs if not (d in seen or seen.add(d))]


def financial_assess(*, age: int, income: float, sa: float, annual_premium: float, existing_premiums: float,
                     product: dict[str, Any]) -> dict[str, Any]:
    cfg = rules()
    hlv = hlv_calc(income, age)
    max_hlv = hlv["max_hlv"]
    checks: list[dict[str, Any]] = []
    candidates: list[int] = []
    flags: set[str] = set()
    sa_min = product["sum_assured"]["min"]

    # 1. Human life value
    ratio = round(sa / max_hlv, 4) if max_hlv > 0 else float("inf")
    hr = cfg["hlv_ratio"]
    if ratio <= hr["stp_max"]:
        hd, msg = "STP_ACCEPT", f"Requested SA is within the HLV cap ({inr(max_hlv)})"
    elif ratio <= hr["manual_max"]:
        hd, msg = "MANUAL_REVIEW", f"HLV ratio {ratio} is between {hr['stp_max']} and {hr['manual_max']}: income proof required"
        flags.add("HLV_MANUAL")
    elif ratio <= hr["counter_offer_max"]:
        hd, msg = "COUNTER_OFFER", f"HLV ratio {ratio} is between {hr['manual_max']} and {hr['counter_offer_max']}: reduce SA to the HLV cap"
        candidates.append(floor_lakh(max_hlv))
    else:
        hd, msg = "DECLINE", f"HLV ratio {ratio} exceeds {hr['counter_offer_max']}: moral hazard"
    checks.append({"check": "HLV ratio", "actual": ratio, "threshold": f"≤ {hr['stp_max']} STP · ≤ {hr['manual_max']} manual · ≤ {hr['counter_offer_max']} counter-offer",
                   "detail": f"{inr(sa)} ÷ {inr(max_hlv)} (income × {hlv['multiplier']} for age {age})", "decision": hd, "message": msg})

    # 2. Premium-to-income ratio
    pir_cfg = cfg["pir"]
    pir = round((existing_premiums + annual_premium) / income, 4)
    if pir <= pir_cfg["acceptable_max"]:
        pd_, pmsg = "STP_ACCEPT", f"PIR {pir * 100:.1f}% is " + ("optimal" if pir <= pir_cfg["optimal_max"] else "acceptable")
    elif pir <= pir_cfg["elevated_max"]:
        pd_, pmsg = "MANUAL_REVIEW", f"PIR {pir * 100:.1f}% is elevated: bank statements required"
        flags.add("PIR_ELEVATED")
    else:
        target = pir_cfg["counter_offer_target"] * income - existing_premiums
        sa_pir = floor_lakh(sa * target / annual_premium) if target > 0 and annual_premium > 0 else 0
        pd_ = "COUNTER_OFFER" if sa_pir >= sa_min else "DECLINE"
        pmsg = f"PIR {pir * 100:.1f}% exceeds {pir_cfg['elevated_max'] * 100:.0f}%"
        if pd_ == "COUNTER_OFFER":
            candidates.append(sa_pir)
            pmsg += f": reduce SA to keep PIR near {pir_cfg['counter_offer_target'] * 100:.0f}%"
        else:
            pmsg += " and no sum assured within the product minimum keeps premiums affordable"
    checks.append({"check": "Premium-to-income ratio (PIR)", "actual": f"{pir * 100:.1f}%",
                   "threshold": f"≤ {pir_cfg['optimal_max'] * 100:.0f}% optimal · ≤ {pir_cfg['acceptable_max'] * 100:.0f}% acceptable · ≤ {pir_cfg['elevated_max'] * 100:.0f}% elevated",
                   "detail": f"({inr(existing_premiums)} existing + {inr(annual_premium)} proposed) ÷ {inr(income)}",
                   "decision": pd_, "message": pmsg})

    # 3. Income floor
    tier = next(t for t in sorted(cfg["income_floor"], key=lambda t: -t["min_income"]) if income >= t["min_income"])
    if tier["sa_cap"] == 0:
        fd, fmsg = "DECLINE", f"Income {inr(income)} is below the income floor"
    elif tier["sa_cap"] is not None and sa > tier["sa_cap"]:
        fd, fmsg = "COUNTER_OFFER", f"Income tier caps the sum assured at {inr(tier['sa_cap'])}"
        candidates.append(int(tier["sa_cap"]))
    else:
        fd, fmsg = "STP_ACCEPT", f"Income tier: {tier['label']}"
    checks.append({"check": "Income floor", "actual": inr(income), "threshold": tier["label"],
                   "detail": "Tiers: ≥ ₹5L STP · ₹3L–4.9L restricted SA · ₹2L–2.9L strict caps · < ₹2L decline",
                   "decision": fd, "message": fmsg})

    decision = _worst(hd, pd_, fd)
    suggested = min(candidates) if candidates else None
    if decision == "COUNTER_OFFER" and (suggested is None or suggested < sa_min):
        decision = "DECLINE"
        checks.append({"check": "Counter-offer feasibility", "actual": inr(suggested) if suggested else "-",
                       "threshold": f"≥ product minimum {inr(sa_min)}", "detail": "",
                       "decision": "DECLINE", "message": "The counter-offer sum assured falls below the product minimum"})
        suggested = None

    return {
        "decision": decision,
        "hlv": hlv,
        "hlv_ratio": ratio,
        "pir": pir,
        "checks": checks,
        "suggested_sum_assured": suggested if decision == "COUNTER_OFFER" else None,
        "flags": sorted(flags),
        "reasons": [c["message"] for c in checks],
    }


# --------------------------------------------------------------------------- recommendation

def score_products(age: int, gender: str, annual_income: float | None = None) -> dict[str, Any]:
    """Hard-filter on eligibility, then rank by fit. Returns per-rule contributions for 'Why this?'."""
    cfg = rules()["recommendation"]
    income_known = annual_income is not None and annual_income > 0
    hlv = hlv_calc(annual_income, age) if income_known else None
    rows: list[dict[str, Any]] = []

    for idx, p in enumerate(products()):
        el = eligibility_check(p, age)
        row: dict[str, Any] = {
            "code": p["code"], "eligible": el["eligible"], "ineligible_reason": el["reason"],
            "term_range": el["term_range"], "recommended": False, "score": None, "score_breakdown": [],
            "_idx": idx,
        }
        if el["eligible"]:
            bd: list[dict[str, Any]] = []
            # 1. Protection gap (term products)
            if p["category"] == "TERM":
                if income_known:
                    gap = hlv["max_hlv"]  # existing cover is not captured in this demo
                    ok = gap > 0 and annual_income >= cfg["min_income_for_term_bonus"]
                    bd.append({"rule": "Protection gap", "points": cfg["term_protection_bonus"] if ok else 0,
                               "max_points": cfg["term_protection_bonus"],
                               "detail": f"HLV cover need {inr(gap)} and income {inr(annual_income)}"
                                         + (" (≥ ₹5L)" if ok else " (below ₹5L)")})
                else:
                    pts = cfg["term_protection_bonus"] if cfg["assume_protection_need_when_income_unknown"] else 0
                    bd.append({"rule": "Protection gap", "points": pts, "max_points": cfg["term_protection_bonus"],
                               "detail": "Income not captured yet: assuming a protection need"})
            # 2. Age fit (centrality in the entry-age band)
            lo, hi = p["entry_age"]["min"], p["entry_age"]["max"]
            half = (hi - lo) / 2 or 1
            centrality = max(0.0, 1 - abs(age - (lo + hi) / 2) / half)
            bd.append({"rule": "Age fit", "points": round(centrality * cfg["age_fit_max"], 1), "max_points": cfg["age_fit_max"],
                       "detail": f"Age {age} within entry band {lo}–{hi}"})
            # 3. Affordability + 4. cover fit need income
            if income_known:
                pmin, pmax = p["sum_assured"]["min"], p["sum_assured"]["max"]
                est_sa = max(pmin, floor_lakh(hlv["max_hlv"] if pmax is None else min(hlv["max_hlv"], pmax)))
                try:
                    est = compute_premium(product=p, gender=gender, age=age, smoker=False, sum_assured=est_sa,
                                          mode="YEARLY", ppt="REGULAR", term=el["term_range"]["min"], enforce_min=False)
                    est_pir = est["annual_premium_with_gst"] / annual_income
                    ok = est_pir <= cfg["affordability_pir_max"]
                    bd.append({"rule": "Affordability", "points": cfg["affordability_bonus"] if ok else 0,
                               "max_points": cfg["affordability_bonus"],
                               "detail": f"Estimated PIR {est_pir * 100:.1f}% at SA {inr(est_sa)} (target ≤ {cfg['affordability_pir_max'] * 100:.0f}%)"})
                except RulesError:
                    bd.append({"rule": "Affordability", "points": 0, "max_points": cfg["affordability_bonus"],
                               "detail": "No illustrative rate available"})
                if p["category"] == "TERM":
                    frac = 1.0 if pmax is None else min(1.0, pmax / hlv["max_hlv"])
                    bd.append({"rule": "Cover fit", "points": round(frac * cfg["cover_fit_max"], 1), "max_points": cfg["cover_fit_max"],
                               "detail": "Product can cover the full HLV need" if frac >= 1 else f"Product covers {frac * 100:.0f}% of the HLV need"})
            # 5. Savings products for young / low-income applicants
            if p["category"] == "SAVINGS":
                young = age < cfg["savings_age_below"]
                low = income_known and annual_income < cfg["savings_income_below"]
                bd.append({"rule": "Savings preference", "points": cfg["savings_bonus"] if (young or low) else 0,
                           "max_points": cfg["savings_bonus"],
                           "detail": "Age under 30" if young else ("Income under ₹5L" if low else "Neither under 30 nor income under ₹5L")})
            row["score_breakdown"] = bd
            row["score"] = round(sum(b["points"] for b in bd), 1)
        rows.append(row)

    eligible = sorted((r for r in rows if r["eligible"]), key=lambda r: (-r["score"], r["_idx"]))
    recommended = None
    confidence = None
    reason = None
    if eligible:
        top = eligible[0]
        top["recommended"] = True
        recommended = top["code"]
        c = cfg["confidence"]
        if len(eligible) == 1:
            confidence = c["single_option"]
        else:
            confidence = int(min(c["max"], round(c["base"] + (top["score"] - eligible[1]["score"]) * c["per_point_margin"])))
        best = sorted(top["score_breakdown"], key=lambda b: -b["points"])[:2]
        reason = "Best fit score " + f"{top['score']}: " + "; ".join(b["detail"] for b in best if b["points"] > 0)
    for r in rows:
        r.pop("_idx", None)
    return {"products": rows, "recommended_code": recommended, "confidence": confidence, "reason": reason,
            "income_considered": bool(income_known)}


# --------------------------------------------------------------------------- input validation for a quote

def validate_quote_inputs(*, product: dict[str, Any], age: int, sum_assured: int, term: int, ppt: str, mode: str) -> dict[str, Any]:
    el = eligibility_check(product, age)
    if not el["eligible"]:
        raise RulesError("NOT_ELIGIBLE", f"{product['name']}: {el['reason']}", field="product_code")
    sa = product["sum_assured"]
    if sum_assured < sa["min"]:
        raise RulesError("SA_TOO_LOW", f"Minimum sum assured for {product['name']} is {inr(sa['min'])}.", field="sum_assured",
                         suggestion=f"Use at least {inr(sa['min'])}.")
    if sa["max"] is not None and sum_assured > sa["max"]:
        raise RulesError("SA_TOO_HIGH", f"Maximum sum assured for {product['name']} is {inr(sa['max'])}.", field="sum_assured",
                         suggestion=f"Use at most {inr(sa['max'])}, or choose a product with a higher limit.")
    tr = el["term_range"]
    if term < tr["min"] or term > tr["max"]:
        raise RulesError("TERM_OUT_OF_RANGE", f"Policy term must be between {tr['min']} and {tr['max']} years for age {age}.",
                         field="policy_term")
    if ppt not in product["ppt_options"]:
        raise RulesError("BAD_PPT", f"Premium payment term '{ppt}' is not offered for this product.", field="ppt")
    years = ppt_years(ppt, term)
    if ppt.startswith("LIMITED_") and years >= term:
        raise RulesError("PPT_TOO_LONG", f"A {years}-year limited pay needs a policy term longer than {years} years.", field="ppt")
    if mode not in product["premium_modes"]:
        raise RulesError("BAD_MODE", f"Premium mode '{mode}' is not offered for this product.", field="mode")
    return el
