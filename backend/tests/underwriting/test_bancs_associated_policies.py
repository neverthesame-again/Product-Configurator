"""Unit & integration tests for TCS BaNCS associated policy retrieval and multiple-policy risk scoring."""
from __future__ import annotations

import os
import pytest

from app.services.bancs_service import (
    format_dob_for_bancs,
    normalize_bancs_policy,
    split_full_name,
    summarize_policy_multiplicity,
)
from app.underwriting.rules.risk_engine import evaluate_underwriting_risk


SAMPLE_BANCS_RAW_POLICY = {
    "policyBasicInfo": {
        "legacyPolicyNo": "F75299/47",
        "bancsPolicyNo": "S10/251749114",
        "policyId": 0,
        "product": {
            "module": None,
            "type": None,
            "code": "PU_IBMGPP2_EM",
            "value": "New Generation Group Personal Pension Plan",
        },
        "legalEntity": {
            "module": None,
            "type": "Legal Entity",
            "code": "SWL",
            "value": "TCS BaNCS Limited",
        },
        "commencementDt": {
            "day": 28,
            "month": 10,
            "year": 2017,
            "hour": 0,
            "minute": 0,
            "second": 0,
            "millisecond": 0,
            "timezone": "Asia/Kolkata",
        },
        "status": {"module": None, "type": "Policy Status", "code": "INF", "value": "Inforce"},
        "lineOfBusiness": {"module": None, "type": "MIGRATEDPOLICY", "code": "Pension", "value": "Pension"},
        "productType": {"module": None, "type": None, "code": "Group Personal Pension", "value": "Group Personal Pension"},
        "isActive": False,
    },
    "role": [
        {"roleId": 0, "tempCustNo": "T180706886", "custNo": "T180706886", "role": {"code": "LA", "value": "Life Assured"}},
        {"roleId": 0, "tempCustNo": "T180706886", "custNo": "T180706886", "role": {"code": "MBR", "value": "Member"}},
        {"roleId": 0, "tempCustNo": "T180706886", "custNo": "T180706886", "role": {"code": "OWR", "value": "Policy Owner"}},
    ],
    "estimatedDthBenefitPR": None,
    "sumOfPremiumPaid": None,
    "currency": None,
}


def test_name_and_dob_formatting_for_bancs() -> None:
    assert split_full_name("Manish Kumar") == ("Manish", "Kumar")
    assert split_full_name("Harbans Singh Gill") == ("Harbans", "Gill")
    assert format_dob_for_bancs("1990-10-10") == "10/10/1990"
    assert format_dob_for_bancs("10/10/1990") == "10/10/1990"


def test_normalize_bancs_policy_from_domain_services_payload() -> None:
    pol = normalize_bancs_policy(SAMPLE_BANCS_RAW_POLICY, source="BANCS_LIVE")
    assert pol["bancs_policy_no"] == "S10/251749114"
    assert pol["legacy_policy_no"] == "F75299/47"
    assert pol["product_code"] == "PU_IBMGPP2_EM"
    assert pol["product_name"] == "New Generation Group Personal Pension Plan"
    assert pol["legal_entity"] == "TCS BaNCS Limited"
    assert pol["commencement_date"] == "2017-10-28"
    assert pol["status_code"] == "INF"
    assert pol["status"] == "Inforce"
    assert pol["is_active"] is True
    assert pol["line_of_business"] == "Pension"
    assert pol["product_type"] == "Group Personal Pension"
    assert pol["roles"] == ["Life Assured", "Member", "Policy Owner"]
    assert pol["source"] == "BANCS_LIVE"


def test_multiple_policies_progressively_increase_underwriting_risk() -> None:
    base_fin = {
        "summary": {
            "verified_annual_income": 2_000_000.0,
            "hlv_utilisation_pct": 40.0,
            "pir_pct": 5.0,
            "income_cagr_pct": 8.0,
            "indicative_hlv": 50_000_000.0,
            "requested_sum_assured": 20_000_000.0,
        },
        "flags": [],
    }
    base_answers = {
        "tobacco_use": "No",
        "occupation_class": "Standard",
        "hazardous_avocations": "No",
        "hospitalization_past_5y": "No",
        "existing_life_cover_inr": 2_500_000,
    }
    consents = {"ITR_ACCESS": True, "ABHA_MEDICAL": True}

    one_policy = normalize_bancs_policy(SAMPLE_BANCS_RAW_POLICY)
    scores: list[float] = []
    statuses: list[str] = []
    for n in (0, 1, 2, 3, 4):
        policies = [dict(one_policy, bancs_policy_no=f"S10/25174911{i}") for i in range(n)]
        res = evaluate_underwriting_risk(
            financial_analysis=base_fin,
            medical_payload={"risk_flags": [], "missing_information": [], "conflicts": [], "hospitalizations": []},
            questionnaire_answers=base_answers,
            consents_valid=consents,
            documents_count=3,
            associated_policies=policies,
        )
        scores.append(res["risk_score"])
        pol_rule = next(r for r in res["rule_evaluations"] if r["rule_id"] == "POL-BANCS-01")
        statuses.append(pol_rule["status"])
        assert any(ind["dimension"] == "Existing BaNCS Policies" for ind in res["indicators"])

    # Risk score strictly increases with each additional active policy
    assert scores[0] < scores[1] < scores[2] < scores[3] < scores[4]
    assert statuses == ["PASS", "PASS", "WARN", "WARN", "FAIL"]


def test_undeclared_existing_cover_inconsistency_when_multiple_bancs_policies() -> None:
    base_fin = {
        "summary": {
            "verified_annual_income": 2_000_000.0,
            "hlv_utilisation_pct": 40.0,
            "pir_pct": 5.0,
            "income_cagr_pct": 8.0,
            "indicative_hlv": 50_000_000.0,
            "requested_sum_assured": 20_000_000.0,
        },
        "flags": [],
    }
    one_policy = normalize_bancs_policy(SAMPLE_BANCS_RAW_POLICY)
    res = evaluate_underwriting_risk(
        financial_analysis=base_fin,
        medical_payload={"risk_flags": [], "missing_information": [], "conflicts": [], "hospitalizations": []},
        questionnaire_answers={"tobacco_use": "No", "existing_life_cover_inr": 0},
        consents_valid={"ITR_ACCESS": True, "ABHA_MEDICAL": True},
        documents_count=3,
        associated_policies=[one_policy, dict(one_policy, bancs_policy_no="S10/251749999")],
    )
    assert any(inc["type"] == "BANCS_EXISTING_POLICY_UNDECLARED" for inc in res["inconsistencies"])


def test_summarize_policy_multiplicity() -> None:
    active_pol = normalize_bancs_policy(SAMPLE_BANCS_RAW_POLICY)
    summary = summarize_policy_multiplicity([active_pol, active_pol, active_pol])
    assert summary["total_policies"] == 3
    assert summary["active_policies"] == 3
    assert summary["risk_level"] == "ELEVATED"
    assert summary["risk_impact_points"] == 22
    assert summary["rule_status"] == "WARN"
