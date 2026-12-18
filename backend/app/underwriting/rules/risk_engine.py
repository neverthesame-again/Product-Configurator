"""Deterministic underwriting risk assessment and recommendation mapping engine.

Keeps business rules strictly separate from LLM narrative generation.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .financial_calculator import format_inr, load_rules_config

_QUESTIONNAIRE_PATH = Path(__file__).resolve().parent / "questionnaire_templates.json"


def load_questionnaire_template() -> dict[str, Any]:
    return json.loads(_QUESTIONNAIRE_PATH.read_text(encoding="utf-8"))


def evaluate_underwriting_risk(
    *,
    financial_analysis: dict[str, Any],
    medical_payload: dict[str, Any] | None,
    questionnaire_answers: dict[str, Any] | None,
    consents_valid: dict[str, bool],
    documents_count: int,
    associated_policies: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    cfg = load_rules_config()
    rule_version = str(cfg["rule_version"])
    scoring = cfg["risk_scoring"]

    rule_evaluations: list[dict[str, Any]] = []
    inconsistencies: list[dict[str, Any]] = []
    missing_evidence: list[str] = []
    risk_score = 12.0  # Baseline standard mortality score

    fin_summary = financial_analysis.get("summary") or {}
    fin_flags = financial_analysis.get("flags") or []

    # 1. Consent & Document completeness checks
    if not consents_valid.get("ITR_ACCESS"):
        missing_evidence.append("Active ITR_ACCESS consent is missing or revoked.")
        risk_score += 20
    if not consents_valid.get("ABHA_MEDICAL"):
        missing_evidence.append("Active ABHA_MEDICAL consent is missing or revoked.")
        risk_score += 15
    if documents_count < 3:
        missing_evidence.append(f"Only {documents_count} of 3 assessment-year ITR PDFs retrieved.")
        risk_score += 12

    # 2. Financial rule evaluations
    hlv_util = float(fin_summary.get("hlv_utilisation_pct", 0.0))
    pir_pct = float(fin_summary.get("pir_pct", 0.0))
    cagr_pct = float(fin_summary.get("income_cagr_pct", 0.0))
    verified_income = float(fin_summary.get("verified_annual_income", 0.0))

    if verified_income > 0:
        hlv_passed = hlv_util <= cfg["thresholds"]["hlv_utilisation_elevated_max_pct"]
        rule_evaluations.append(
            {
                "rule_id": "FIN-HLV-01",
                "dimension": "Financial",
                "name": "HLV Utilisation Cap",
                "status": "PASS" if hlv_passed else "FAIL",
                "observed": f"{hlv_util:.2f}%",
                "threshold": f"<= {cfg['thresholds']['hlv_utilisation_elevated_max_pct']:.0f}%",
                "impact_points": 0 if hlv_passed else 28,
            }
        )
        if not hlv_passed:
            risk_score += 28
        elif hlv_util > cfg["thresholds"]["hlv_utilisation_optimal_max_pct"]:
            risk_score += 8

        pir_passed = pir_pct <= cfg["thresholds"]["pir_refer_max_pct"]
        rule_evaluations.append(
            {
                "rule_id": "FIN-PIR-02",
                "dimension": "Financial",
                "name": "Premium-to-Income Ratio (Affordability)",
                "status": "PASS" if pir_passed else "FAIL",
                "observed": f"{pir_pct:.2f}%",
                "threshold": f"<= {cfg['thresholds']['pir_refer_max_pct']:.0f}%",
                "impact_points": 0 if pir_passed else 25,
            }
        )
        if not pir_passed:
            risk_score += 25

        cagr_passed = cagr_pct >= 0
        rule_evaluations.append(
            {
                "rule_id": "FIN-CAGR-03",
                "dimension": "Financial",
                "name": "3-Year Income Stability (CAGR)",
                "status": "PASS" if cagr_passed else "WARN",
                "observed": f"{cagr_pct:+.2f}%",
                "threshold": ">= 0.00%",
                "impact_points": 0 if cagr_passed else 10,
            }
        )
        if not cagr_passed:
            risk_score += 10
    else:
        missing_evidence.append("Verified ITR annual income unavailable.")
        risk_score += 25

    for fl in fin_flags:
        if fl["code"] == "DECLARED_VS_ITR_VARIANCE":
            inconsistencies.append(
                {
                    "type": "INCOME_MISMATCH",
                    "severity": "MEDIUM",
                    "description": fl["message"],
                    "sources": ["Application Declaration", "ITD Extracted ITR"],
                }
            )
            risk_score += 8

    # 3. Medical record evaluations
    med_flags = (medical_payload or {}).get("risk_flags") or []
    med_missing = (medical_payload or {}).get("missing_information") or []
    med_conflicts = (medical_payload or {}).get("conflicts") or []
    for item in med_missing:
        missing_evidence.append(f"Medical record gap: {item}")
    for conflict in med_conflicts:
        inconsistencies.append(
            {
                "type": "MEDICAL_CONFLICT",
                "severity": "MEDIUM",
                "description": conflict,
                "sources": ["ABHA/ABDM Clinical Records"],
            }
        )
        risk_score += 8

    severe_med = any(f.get("severity") == "HIGH" for f in med_flags)
    mod_med = any(f.get("severity") == "MEDIUM" for f in med_flags)
    med_points = 30 if severe_med else (10 if mod_med else 0)
    risk_score += med_points
    rule_evaluations.append(
        {
            "rule_id": "MED-ABHA-01",
            "dimension": "Medical",
            "name": "ABHA Clinical Risk Indicators",
            "status": "FAIL" if severe_med else ("WARN" if mod_med else "PASS"),
            "observed": f"{len(med_flags)} clinical indicator(s)",
            "threshold": "0 severe clinical flags",
            "impact_points": med_points,
        }
    )

    # 4. Questionnaire evaluations & cross-source consistency checks
    answers = questionnaire_answers or {}
    if not answers:
        missing_evidence.append("Applicant underwriting questionnaire not completed.")
        risk_score += 15
    else:
        tobacco = str(answers.get("tobacco_use", "No"))
        occ = str(answers.get("occupation_class", ""))
        hazard = str(answers.get("hazardous_avocations", "No"))
        hosp = str(answers.get("hospitalization_past_5y", "No"))
        existing_cover = float(answers.get("existing_life_cover_inr") or 0)

        lifestyle_pts = 0
        if "Regular" in tobacco:
            lifestyle_pts += 15
        elif "Occasional" in tobacco:
            lifestyle_pts += 8
        if "Hazardous" in occ:
            lifestyle_pts += 15
        if hazard == "Yes":
            lifestyle_pts += 12
        risk_score += lifestyle_pts
        rule_evaluations.append(
            {
                "rule_id": "QST-LIFE-01",
                "dimension": "Lifestyle & Occupation",
                "name": "Tobacco, Occupation & Avocation Screening",
                "status": "WARN" if lifestyle_pts > 0 else "PASS",
                "observed": f"Tobacco={tobacco}, Hazardous={hazard}",
                "threshold": "Standard class",
                "impact_points": lifestyle_pts,
            }
        )

        # Cross-check existing cover against HLV
        indicative_hlv = float(fin_summary.get("indicative_hlv", 0.0))
        req_sa = float(fin_summary.get("requested_sum_assured", 0.0))
        if indicative_hlv > 0 and (req_sa + existing_cover) > indicative_hlv:
            inconsistencies.append(
                {
                    "type": "COMBINED_HLV_EXCEEDED",
                    "severity": "HIGH",
                    "description": (
                        f"Combined life cover ({format_inr(req_sa + existing_cover)} including existing cover "
                        f"{format_inr(existing_cover)}) exceeds indicative HLV ({format_inr(indicative_hlv)})."
                    ),
                    "sources": ["Questionnaire (Existing Cover)", "Financial Analysis (HLV)"],
                }
            )
            risk_score += 18

        # Cross-check hospitalization answer vs ABHA records
        abha_hosps = (medical_payload or {}).get("hospitalizations") or []
        if hosp == "No" and len(abha_hosps) > 0:
            inconsistencies.append(
                {
                    "type": "DISCLOSURE_DISCREPANCY",
                    "severity": "HIGH",
                    "description": "Applicant declared no hospitalizations in 5 years, but ABHA records reference prior hospital admission.",
                    "sources": ["Questionnaire", "ABHA/ABDM Records"],
                }
            )
            risk_score += 20

    # 5. TCS BaNCS Existing Associated Policies (Policy Multiplicity / Over-Insurance Risk)
    pol_cfg = cfg.get("bancs_policy_multiplicity") or {
        "single_active_points": 4,
        "two_active_points": 12,
        "three_active_points": 22,
        "four_plus_active_points": 32,
        "warn_active_threshold": 2,
        "fail_active_threshold": 4,
    }
    bancs_policies = list(associated_policies or [])
    bancs_total = len(bancs_policies)
    bancs_active = sum(1 for p in bancs_policies if p.get("is_active"))
    bancs_lapsed_term = sum(
        1
        for p in bancs_policies
        if str(p.get("status_code") or "").upper() in {"RLSP", "LAP", "LAPSED", "TERM", "TERMINATED", "CAN"}
        or any(k in str(p.get("status") or "").lower() for k in ("lapse", "terminat"))
    )
    pol_points = 0
    pol_dim_score = 100
    pol_dim_status = "STRONG"
    if associated_policies is not None:
        if bancs_active >= int(pol_cfg.get("fail_active_threshold", 4)):
            pol_points = int(pol_cfg.get("four_plus_active_points", 32))
            pol_rule_status = "FAIL"
            pol_dim_score = 25
            pol_dim_status = "ALERT"
        elif bancs_active == 3:
            pol_points = int(pol_cfg.get("three_active_points", 22))
            pol_rule_status = "WARN"
            pol_dim_score = 50
            pol_dim_status = "REVIEW"
        elif bancs_active >= int(pol_cfg.get("warn_active_threshold", 2)):
            pol_points = int(pol_cfg.get("two_active_points", 12))
            pol_rule_status = "WARN"
            pol_dim_score = 70
            pol_dim_status = "REVIEW"
        elif bancs_active == 1:
            pol_points = int(pol_cfg.get("single_active_points", 4))
            pol_rule_status = "PASS"
            pol_dim_score = 90
            pol_dim_status = "STRONG"
        else:
            pol_points = 0
            pol_rule_status = "PASS"
            pol_dim_score = 100
            pol_dim_status = "STRONG"

        if bancs_lapsed_term >= 3:
            pol_points += 8
            pol_dim_score = max(15, pol_dim_score - 15)
            if pol_rule_status == "PASS":
                pol_rule_status = "WARN"
                pol_dim_status = "REVIEW"
        elif bancs_lapsed_term >= 1:
            pol_points += 4
            pol_dim_score = max(20, pol_dim_score - 8)

        risk_score += pol_points
        lapse_suffix = f", {bancs_lapsed_term} lapsed/terminated" if bancs_lapsed_term > 0 else ""
        rule_evaluations.append(
            {
                "rule_id": "POL-BANCS-01",
                "dimension": "Policy Multiplicity (BaNCS)",
                "name": "Existing BaNCS Associated Policies Check",
                "status": pol_rule_status,
                "observed": f"{bancs_active} active / {bancs_total} total BaNCS policy(ies){lapse_suffix}",
                "threshold": "<= 1 active standard · >= 2 increases risk",
                "impact_points": pol_points,
            }
        )

        # Cross-source check: multiple active BaNCS policies vs explicit zero declared existing cover
        if (
            answers
            and bancs_active >= 2
            and "existing_life_cover_inr" in answers
            and float(answers.get("existing_life_cover_inr") or 0) == 0
        ):
            inconsistencies.append(
                {
                    "type": "BANCS_EXISTING_POLICY_UNDECLARED",
                    "severity": "MEDIUM",
                    "description": (
                        f"TCS BaNCS records show {bancs_active} active associated policy(ies), "
                        "while the questionnaire declared ₹0 existing life cover."
                    ),
                    "sources": ["TCS BaNCS Policy Registry", "Questionnaire (Existing Cover)"],
                }
            )
            risk_score += 6

    risk_score = min(100.0, round(risk_score, 1))
    if risk_score <= scoring["low_max"]:
        tier = "LOW"
    elif risk_score <= scoring["moderate_max"]:
        tier = "MODERATE"
    elif risk_score <= scoring["high_max"]:
        tier = "HIGH"
    else:
        tier = "CRITICAL"

    # Dimension breakdown for dashboard visualization
    indicators = [
        {
            "dimension": "Financial Capacity",
            "score": max(0, min(100, 100 - (28 if hlv_util > 100 else 8 if hlv_util > 75 else 0) - (25 if pir_pct > 20 else 0))),
            "status": "STRONG" if hlv_util <= 75 and pir_pct <= 15 else "REVIEW",
            "detail": f"HLV Utilisation {hlv_util:.1f}%, PIR {pir_pct:.2f}%, CAGR {cagr_pct:+.2f}%",
        },
        {
            "dimension": "Medical Profile",
            "score": max(0, 100 - med_points * 2),
            "status": "STRONG" if med_points == 0 else ("REVIEW" if med_points <= 15 else "ALERT"),
            "detail": f"{len(med_flags)} clinical observation(s) from consent-verified ABHA summary",
        },
        {
            "dimension": "Lifestyle & Disclosures",
            "score": max(0, 100 - len(inconsistencies) * 20),
            "status": "STRONG" if not inconsistencies else "REVIEW",
            "detail": f"{len(inconsistencies)} cross-source discrepancy(ies) detected",
        },
        {
            "dimension": "Evidence Completeness",
            "score": max(0, 100 - len(missing_evidence) * 25),
            "status": "STRONG" if not missing_evidence else "INCOMPLETE",
            "detail": f"{len(missing_evidence)} missing evidence item(s)",
        },
    ]
    if associated_policies is not None:
        indicators.append(
            {
                "dimension": "Existing BaNCS Policies",
                "score": pol_dim_score,
                "status": pol_dim_status,
                "detail": (
                    f"{bancs_active} active / {bancs_total} total BaNCS policy(ies) "
                    f"(+{pol_points} multiplicity risk pts)"
                ),
            }
        )

    # Deterministic recommendation category mapping
    failed_hard_rules = [r for r in rule_evaluations if r["status"] == "FAIL"]
    if any(fl["code"] in {"INCOME_BELOW_MIN_THRESHOLD", "EXCEEDS_HLV_CAP", "AFFORDABILITY_PIR_BREACH"} for fl in fin_flags) and tier in {"HIGH", "CRITICAL"}:
        category = "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA"
    elif missing_evidence:
        category = "ADDITIONAL_INFORMATION_REQUIRED"
    elif failed_hard_rules or inconsistencies or tier in {"HIGH", "CRITICAL"}:
        category = "REFER_TO_HUMAN_UNDERWRITER"
    else:
        category = "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION"

    return {
        "rule_version": rule_version,
        "overall_risk_tier": tier,
        "risk_score": risk_score,
        "indicators": indicators,
        "rule_evaluations": rule_evaluations,
        "inconsistencies": inconsistencies,
        "missing_evidence": missing_evidence,
        "recommended_category": category,
    }
