"""TCS BaNCS DomainServices 17.4 integration for customer party lookup & associated policies.

Two-step live BaNCS lookup flow:
  1. GET {BANCS_DOMAIN_SERVICES_URL}/party/search?firstName=<first>&lastName=<last>&dob=<DD/MM/YYYY>
     -> resolves `partyCustNo` (e.g. "T181247681" / "T180706886").
  2. GET {BANCS_DOMAIN_SERVICES_URL}/party/{partyCustNo}/associated-policy
     -> retrieves all associated policies held by the customer in TCS BaNCS.

If the live BaNCS instance returns no matching party (`PTY147`) or is unreachable in DEMO mode,
an optional BaNCS-schema-faithful demo fallback provides deterministic associated policies so
end-to-end demonstrations of policy cards and multi-policy risk escalation work seamlessly.
"""
from __future__ import annotations

import hashlib
import logging
from datetime import datetime
from typing import Any

import httpx

from ..config import (
    bancs_demo_fallback_enabled,
    bancs_domain_services_url,
    bancs_live_enabled,
    bancs_timeout_seconds,
    bancs_verify_ssl,
)

logger = logging.getLogger(__name__)

_ACTIVE_STATUS_CODES = {"INF", "ACTIVE", "ACT", "INFORCE"}
_ACTIVE_STATUS_LABELS = {"inforce", "in force", "active"}


def split_full_name(full_name: str) -> tuple[str, str]:
    """Split an Aadhaar full name into (firstName, lastName) for BaNCS party/search."""
    cleaned = " ".join((full_name or "").strip().split())
    if not cleaned:
        return "", ""
    parts = cleaned.split(" ")
    if len(parts) == 1:
        return parts[0], parts[0]
    return parts[0], parts[-1]


def format_dob_for_bancs(dob_iso: str | None) -> str:
    """Convert ISO YYYY-MM-DD (or DD/MM/YYYY) into BaNCS DD/MM/YYYY format."""
    if not dob_iso:
        return ""
    raw = dob_iso.strip()
    if "/" in raw and len(raw.split("/")) == 3:
        return raw
    try:
        dt = datetime.strptime(raw[:10], "%Y-%m-%d")
        return dt.strftime("%d/%m/%Y")
    except ValueError:
        return raw


def _format_bancs_date(dt_obj: dict[str, Any] | None) -> str | None:
    if not isinstance(dt_obj, dict):
        return None
    y, m, d = dt_obj.get("year"), dt_obj.get("month"), dt_obj.get("day")
    if not (y and m and d):
        return None
    try:
        return f"{int(y):04d}-{int(m):02d}-{int(d):02d}"
    except (TypeError, ValueError):
        return None


def _safe_float(val: Any) -> float | None:
    if val is None:
        return None
    if isinstance(val, dict):
        val = val.get("amount") or val.get("value")
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def normalize_bancs_policy(raw: dict[str, Any], *, source: str = "BANCS_LIVE") -> dict[str, Any]:
    """Normalize a single item from BaNCS `/party/{custNo}/associated-policy` `data[]`."""
    basic = raw.get("policyBasicInfo") or {}
    product = basic.get("product") or {}
    legal_entity = basic.get("legalEntity") or {}
    status_obj = basic.get("status") or {}
    lob_obj = basic.get("lineOfBusiness") or {}
    ptype_obj = basic.get("productType") or {}

    status_code = str(status_obj.get("code") or "").strip().upper()
    status_label = str(status_obj.get("value") or status_code or "Unknown").strip()
    is_active = (
        status_code in _ACTIVE_STATUS_CODES
        or status_label.lower() in _ACTIVE_STATUS_LABELS
        or bool(basic.get("isActive"))
    )

    roles: list[str] = []
    for role_entry in raw.get("role") or []:
        role_meta = (role_entry or {}).get("role") or {}
        role_val = str(role_meta.get("value") or role_meta.get("code") or "").strip()
        if role_val and role_val not in roles:
            roles.append(role_val)

    death_benefit = (
        _safe_float(raw.get("estimatedDthBenefitPR"))
        or _safe_float(raw.get("estimatedDthBenefitNPR"))
        or _safe_float(raw.get("deathValue"))
    )
    premium_paid = (
        _safe_float(raw.get("sumOfPremiumPaid"))
        or _safe_float(raw.get("premiumPaidToDate"))
    )

    return {
        "bancs_policy_no": str(basic.get("bancsPolicyNo") or "").strip() or "N/A",
        "legacy_policy_no": str(basic.get("legacyPolicyNo") or "").strip() or None,
        "policy_id": basic.get("policyId") or 0,
        "product_code": str(product.get("code") or "").strip() or "UNKNOWN",
        "product_name": str(product.get("value") or product.get("code") or "Insurance Policy").strip(),
        "legal_entity": str(legal_entity.get("value") or legal_entity.get("code") or "TCS BaNCS Limited").strip(),
        "commencement_date": _format_bancs_date(basic.get("commencementDt")),
        "status_code": status_code or "UNK",
        "status": status_label,
        "is_active": is_active,
        "line_of_business": str(lob_obj.get("value") or lob_obj.get("code") or "Life").strip(),
        "product_type": str(ptype_obj.get("value") or ptype_obj.get("code") or "Insurance Plan").strip(),
        "roles": roles or ["Life Assured"],
        "estimated_death_benefit": death_benefit,
        "sum_of_premium_paid": premium_paid,
        "currency": raw.get("currency"),
        "source": source,
    }


def _normalize_bancs_party(raw: dict[str, Any], *, source: str = "BANCS_LIVE") -> dict[str, Any]:
    inv_status = (raw.get("investorStatus") or {}).get("value") or "Active"
    vuln = (raw.get("vulnerabilityFlag") or {}).get("value") or "False"
    return {
        "party_id": raw.get("partyId"),
        "party_cust_no": str(raw.get("partyCustNo") or "").strip() or None,
        "party_bancs_cust_no": str(raw.get("partyBancsCustNo") or "").strip() or None,
        "party_name": str(raw.get("partyName") or "").strip() or None,
        "investor_status": str(inv_status),
        "sanctioned_entity": str(raw.get("sanctionedEntity") or "N"),
        "vulnerability_flag": str(vuln),
        "source": source,
    }


def _build_demo_policy(
    *,
    bancs_policy_no: str,
    legacy_policy_no: str,
    product_code: str,
    product_name: str,
    legal_entity: str,
    day: int,
    month: int,
    year: int,
    status_code: str,
    status_value: str,
    lob: str,
    product_type: str,
    cust_no: str,
    roles: list[tuple[str, str]],
    death_benefit: float | None = None,
    premium_paid: float | None = None,
    currency: str = "INR",
) -> dict[str, Any]:
    """Construct a BaNCS-schema-faithful associated policy payload for DEMO fallback."""
    raw = {
        "policyBasicInfo": {
            "legacyPolicyNo": legacy_policy_no,
            "bancsPolicyNo": bancs_policy_no,
            "policyId": 0,
            "product": {"module": None, "type": None, "code": product_code, "value": product_name},
            "legalEntity": {"module": None, "type": "Legal Entity", "code": "SWL", "value": legal_entity},
            "commencementDt": {
                "day": day, "month": month, "year": year,
                "hour": 0, "minute": 0, "second": 0, "millisecond": 0, "timezone": "Asia/Kolkata",
            },
            "status": {"module": None, "type": "Policy Status", "code": status_code, "value": status_value},
            "lineOfBusiness": {"module": None, "type": "MIGRATEDPOLICY", "code": lob, "value": lob},
            "productType": {"module": None, "type": None, "code": product_type, "value": product_type},
            "isActive": status_code == "INF",
        },
        "role": [
            {
                "roleId": 0,
                "tempCustNo": cust_no,
                "custNo": cust_no,
                "role": {"module": None, "type": "Party Role", "code": rc, "value": rv},
            }
            for rc, rv in roles
        ],
        "estimatedDthBenefitPR": death_benefit,
        "sumOfPremiumPaid": premium_paid,
        "currency": currency,
    }
    return normalize_bancs_policy(raw, source="BANCS_DEMO_FALLBACK")


def _demo_policies_for_customer(full_name: str, dob_iso: str | None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Deterministic BaNCS-schema demo policies when live BaNCS has no record for a mock Aadhaar profile."""
    key = " ".join((full_name or "").strip().lower().split())

    def _cust(cust_no: str, display: str) -> dict[str, Any]:
        return {
            "party_id": int(cust_no[1:]) if cust_no[1:].isdigit() else 180706886,
            "party_cust_no": cust_no,
            "party_bancs_cust_no": f"{cust_no[0]}/{cust_no[1:]}",
            "party_name": display,
            "investor_status": "Active",
            "sanctioned_entity": "N",
            "vulnerability_flag": "False",
            "source": "BANCS_DEMO_FALLBACK",
        }

    presets: dict[str, tuple[str, list[dict[str, Any]]]] = {
        "robin brown": (
            "T180706190",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251748550", legacy_policy_no="33878669",
                    product_code="LC_PER_AP", product_name="Personal Protection Account",
                    legal_entity="TCS BaNCS Limited", day=25, month=10, year=2017,
                    status_code="INF", status_value="Inforce", lob="Life", product_type="Term Assurance",
                    cust_no="T180706190", roles=[("LA", "Life Assured")], currency="GBP",
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251748579", legacy_policy_no="33878681",
                    product_code="LC_PER_AP", product_name="Personal Protection Account",
                    legal_entity="TCS BaNCS Limited", day=25, month=10, year=2017,
                    status_code="INF", status_value="Inforce", lob="Life", product_type="Term Assurance",
                    cust_no="T180706190", roles=[("LA", "Life Assured")], currency="GBP",
                ),
                _build_demo_policy(
                    bancs_policy_no="S03/OPS/233600996", legacy_policy_no="14332430",
                    product_code="PU_PRPM_GL", product_name="Premier Retirement Plan",
                    legal_entity="TCS BaNCS Limited", day=28, month=3, year=2006,
                    status_code="PUP", status_value="Paid up", lob="Pension",
                    product_type="Individual Occupational Pension Scheme",
                    cust_no="T180706190", roles=[("NOM", "Nominee")], currency="GBP",
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251748573", legacy_policy_no="33878675",
                    product_code="LC_PER_AP", product_name="Personal Protection Account",
                    legal_entity="TCS BaNCS Limited", day=25, month=10, year=2017,
                    status_code="RLSP", status_value="Revivable Lapse", lob="Life", product_type="Term Assurance",
                    cust_no="T180706190", roles=[("LA", "Life Assured")], currency="GBP",
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251748498", legacy_policy_no="33878664",
                    product_code="LC_PER_AP", product_name="Personal Protection Account",
                    legal_entity="TCS BaNCS Limited", day=25, month=10, year=2017,
                    status_code="RLSP", status_value="Revivable Lapse", lob="Life", product_type="Term Assurance",
                    cust_no="T180706190", roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")], currency="GBP",
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251748315", legacy_policy_no="F75555/1",
                    product_code="PU_WLUKGPP2_EM", product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited", day=25, month=10, year=2017,
                    status_code="DFT", status_value="Draft", lob="Pension", product_type="Group Personal Pension",
                    cust_no="T180706190", roles=[("MBR", "Member"), ("OWR", "Policy Owner")], currency="GBP",
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251748499", legacy_policy_no="33878665",
                    product_code="LC_PER_AP", product_name="Personal Protection Account",
                    legal_entity="TCS BaNCS Limited", day=25, month=10, year=2017,
                    status_code="TERM", status_value="Terminated", lob="Life", product_type="Term Assurance",
                    cust_no="T180706190", roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")], currency="GBP",
                ),
            ],
        ),
        "arjun mehta": (
            "T180706886",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251749114",
                    legacy_policy_no="F75299/47",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=28, month=10, year=2023,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T180706886",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=1_500_000.0, premium_paid=125_000.0,
                ),
            ],
        ),
        "ananya bose": (
            "T180912440",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251749208",
                    legacy_policy_no="F75310/12",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=14, month=6, year=2020,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T180912440",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=2_000_000.0, premium_paid=240_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251803419",
                    legacy_policy_no="L88412/09",
                    product_code="LIFE_TERM_SHIELD",
                    product_name="BaNCS Term Protection Shield",
                    legal_entity="TCS BaNCS Limited",
                    day=3, month=2, year=2022,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Individual Term Assurance",
                    cust_no="T180912440",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=5_000_000.0, premium_paid=78_000.0,
                ),
            ],
        ),
        "karthik subramanian": (
            "T181044312",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251749114",
                    legacy_policy_no="F75299/47",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=28, month=10, year=2017,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T181044312",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=3_500_000.0, premium_paid=480_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251901552",
                    legacy_policy_no="L91204/33",
                    product_code="LIFE_WHOLE_PRO",
                    product_name="BaNCS Whole Life Protection Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=19, month=4, year=2019,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Whole Life Assurance",
                    cust_no="T181044312",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=7_500_000.0, premium_paid=315_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/252118904",
                    legacy_policy_no="E44102/18",
                    product_code="SAV_ENDOW_PLUS",
                    product_name="BaNCS Guaranteed Endowment Plus",
                    legal_entity="TCS BaNCS Limited",
                    day=11, month=11, year=2021,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Endowment Assurance",
                    cust_no="T181044312",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=4_000_000.0, premium_paid=260_000.0,
                ),
            ],
        ),
        "sandeep verma": (
            "T181182009",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251749114",
                    legacy_policy_no="F75299/47",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=28, month=10, year=2017,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T181182009",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=2_500_000.0, premium_paid=410_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251844210",
                    legacy_policy_no="L60211/81",
                    product_code="LIFE_TERM_MAX",
                    product_name="BaNCS Executive Term Assurance",
                    legal_entity="TCS BaNCS Limited",
                    day=5, month=7, year=2018,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Individual Term Assurance",
                    cust_no="T181182009",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=6_000_000.0, premium_paid=295_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/252041190",
                    legacy_policy_no="E52090/14",
                    product_code="SAV_MONEY_BACK",
                    product_name="BaNCS Money Back Income Builder",
                    legal_entity="TCS BaNCS Limited",
                    day=22, month=1, year=2020,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Money Back Plan",
                    cust_no="T181182009",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=3_000_000.0, premium_paid=330_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/252301775",
                    legacy_policy_no="H19822/03",
                    product_code="HLTH_CRIT_SHIELD",
                    product_name="BaNCS Critical Illness Protection",
                    legal_entity="TCS BaNCS Limited",
                    day=9, month=9, year=2022,
                    status_code="INF", status_value="Inforce",
                    lob="Health", product_type="Critical Illness Rider Plan",
                    cust_no="T181182009",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=2_000_000.0, premium_paid=96_000.0,
                ),
            ],
        ),
        "meera nair": (
            "T181209551",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251602330",
                    legacy_policy_no="F61102/19",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=12, month=3, year=2015,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T181209551",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=3_000_000.0, premium_paid=520_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251889412",
                    legacy_policy_no="E30419/05",
                    product_code="SAV_ANNUITY_LIFE",
                    product_name="BaNCS Deferred Annuity Life Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=18, month=8, year=2019,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Deferred Annuity",
                    cust_no="T181209551",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=2_500_000.0, premium_paid=390_000.0,
                ),
            ],
        ),
        "harbans singh gill": (
            "T180551029",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251109844",
                    legacy_policy_no="F21044/08",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=15, month=5, year=2012,
                    status_code="PUP", status_value="Paid Up",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T180551029",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=1_800_000.0, premium_paid=610_000.0,
                ),
            ],
        ),
        "manish kumar": (
            "T181247681",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251749114",
                    legacy_policy_no="F75299/47",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=28, month=10, year=2017,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T181247681",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=2_500_000.0, premium_paid=320_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251990312",
                    legacy_policy_no="L82190/22",
                    product_code="LIFE_TERM_SHIELD",
                    product_name="BaNCS Term Protection Shield",
                    legal_entity="TCS BaNCS Limited",
                    day=10, month=10, year=2020,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Individual Term Assurance",
                    cust_no="T181247681",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=5_000_000.0, premium_paid=110_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/252214098",
                    legacy_policy_no="E64018/51",
                    product_code="SAV_ENDOW_PLUS",
                    product_name="BaNCS Guaranteed Endowment Plus",
                    legal_entity="TCS BaNCS Limited",
                    day=4, month=3, year=2023,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Endowment Assurance",
                    cust_no="T181247681",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=3_000_000.0, premium_paid=145_000.0,
                ),
            ],
        ),
        "aarav mehta": (
            "T180706886",
            [
                _build_demo_policy(
                    bancs_policy_no="S10/251749114",
                    legacy_policy_no="F75299/47",
                    product_code="PU_IBMGPP2_EM",
                    product_name="New Generation Group Personal Pension Plan",
                    legal_entity="TCS BaNCS Limited",
                    day=28, month=10, year=2017,
                    status_code="INF", status_value="Inforce",
                    lob="Pension", product_type="Group Personal Pension",
                    cust_no="T180706886",
                    roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")],
                    death_benefit=2_500_000.0, premium_paid=360_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/251932408",
                    legacy_policy_no="L78201/15",
                    product_code="LIFE_TERM_SHIELD",
                    product_name="BaNCS Term Protection Shield",
                    legal_entity="TCS BaNCS Limited",
                    day=16, month=6, year=2020,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Individual Term Assurance",
                    cust_no="T180706886",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=5_000_000.0, premium_paid=140_000.0,
                ),
                _build_demo_policy(
                    bancs_policy_no="S10/252198731",
                    legacy_policy_no="E50912/29",
                    product_code="SAV_ENDOW_PLUS",
                    product_name="BaNCS Guaranteed Endowment Plus",
                    legal_entity="TCS BaNCS Limited",
                    day=2, month=11, year=2022,
                    status_code="INF", status_value="Inforce",
                    lob="Life", product_type="Endowment Assurance",
                    cust_no="T180706886",
                    roles=[("LA", "Life Assured"), ("OWR", "Policy Owner")],
                    death_benefit=3_000_000.0, premium_paid=185_000.0,
                ),
            ],
        ),
    }

    if key in presets:
        cust_no, policies = presets[key]
        return _cust(cust_no, full_name), policies

    # Deterministic fallback for generated Aadhaar profiles (1 to 3 policies)
    digest = hashlib.sha256(f"{key}:{dob_iso or ''}".encode("utf-8")).digest()
    cust_num = 180000000 + (int.from_bytes(digest[:4], "big") % 999999)
    cust_no = f"T{cust_num}"
    count = (digest[4] % 3) + 1  # 1, 2, or 3 policies
    catalog = [
        ("PU_IBMGPP2_EM", "New Generation Group Personal Pension Plan", "Pension", "Group Personal Pension", 2_000_000.0, 210_000.0, 2019),
        ("LIFE_TERM_SHIELD", "BaNCS Term Protection Shield", "Life", "Individual Term Assurance", 5_000_000.0, 95_000.0, 2021),
        ("SAV_ENDOW_PLUS", "BaNCS Guaranteed Endowment Plus", "Life", "Endowment Assurance", 3_000_000.0, 165_000.0, 2023),
    ]
    policies = [
        _build_demo_policy(
            bancs_policy_no=f"S10/25{(cust_num + idx * 137) % 10000000:07d}",
            legacy_policy_no=f"F{70000 + ((cust_num + idx * 53) % 29999)}/{10 + idx * 11}",
            product_code=catalog[idx][0],
            product_name=catalog[idx][1],
            legal_entity="TCS BaNCS Limited",
            day=10 + idx * 6, month=3 + idx * 3, year=catalog[idx][6],
            status_code="INF", status_value="Inforce",
            lob=catalog[idx][2], product_type=catalog[idx][3],
            cust_no=cust_no,
            roles=[("LA", "Life Assured"), ("MBR", "Member"), ("OWR", "Policy Owner")] if idx == 0 else [("LA", "Life Assured"), ("OWR", "Policy Owner")],
            death_benefit=catalog[idx][4],
            premium_paid=catalog[idx][5],
        )
        for idx in range(count)
    ]
    return _cust(cust_no, full_name), policies


def summarize_policy_multiplicity(policies: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute policy multiplicity & persistency risk summary from normalized BaNCS associated policies."""
    total = len(policies)
    active = sum(1 for p in policies if p.get("is_active"))
    inactive = total - active
    lapsed_or_terminated = sum(
        1
        for p in policies
        if str(p.get("status_code") or "").upper() in {"RLSP", "LAP", "LAPSED", "TERM", "TERMINATED", "CAN"}
        or any(k in str(p.get("status") or "").lower() for k in ("lapse", "terminat"))
    )
    life_assured_active = sum(
        1
        for p in policies
        if p.get("is_active") and any("life assured" in str(r).lower() for r in (p.get("roles") or []))
    )

    if active >= 4:
        base_points, status = 32, "FAIL"
    elif active == 3:
        base_points, status = 22, "WARN"
    elif active == 2:
        base_points, status = 12, "WARN"
    elif active == 1:
        base_points, status = 4, "PASS"
    else:
        base_points, status = 0, "PASS"

    persistency_points = 8 if lapsed_or_terminated >= 3 else (4 if lapsed_or_terminated >= 1 else 0)
    impact_points = base_points + persistency_points
    if status == "PASS" and lapsed_or_terminated >= 2:
        status = "WARN"

    if impact_points >= 30:
        risk_level = "HIGH"
    elif impact_points >= 18:
        risk_level = "ELEVATED"
    elif impact_points >= 10:
        risk_level = "MODERATE"
    elif impact_points > 0:
        risk_level = "LOW"
    else:
        risk_level = "NONE"

    lapse_note = f", plus {lapsed_or_terminated} lapsed/terminated" if lapsed_or_terminated > 0 else ""
    if total == 0:
        summary = "No active existing policies found in TCS BaNCS (0 risk points)."
    elif active >= 2 or lapsed_or_terminated >= 2:
        summary = (
            f"{total} associated BaNCS policies ({active} Inforce{lapse_note}) — "
            f"multiple-policy & persistency exposure increases underwriting risk (+{impact_points} pts)."
        )
    else:
        summary = f"{active} active BaNCS policy ({total} total{lapse_note}) — within standard exposure (+{impact_points} pts)."

    return {
        "total_policies": total,
        "active_policies": active,
        "inactive_policies": inactive,
        "lapsed_or_terminated_policies": lapsed_or_terminated,
        "life_assured_active_count": life_assured_active,
        "risk_level": risk_level,
        "risk_impact_points": impact_points,
        "rule_status": status,
        "summary": summary,
    }


async def fetch_associated_policies_by_cust_no(party_cust_no: str) -> dict[str, Any]:
    """Direct BaNCS Step 2 call: GET /party/{partyCustNo}/associated-policy."""
    base_url = bancs_domain_services_url()
    url = f"{base_url}/party/{party_cust_no}/associated-policy"
    async with httpx.AsyncClient(verify=bancs_verify_ssl(), timeout=bancs_timeout_seconds()) as client:
        resp = await client.get(url, headers={"Accept": "application/json"})
        body = resp.json()
        if resp.status_code >= 400:
            errors = (body.get("errors") or {}).get("errorDetails") or []
            err_msg = errors[0].get("message") if errors else f"HTTP {resp.status_code}"
            raise RuntimeError(f"BaNCS associated-policy error ({resp.status_code}): {err_msg}")
        raw_policies = body.get("data") or []
        policies = [normalize_bancs_policy(item, source="BANCS_LIVE") for item in raw_policies if isinstance(item, dict)]
        return {
            "bancs_customer": {
                "party_cust_no": party_cust_no,
                "party_bancs_cust_no": f"{party_cust_no[0]}/{party_cust_no[1:]}" if len(party_cust_no) > 1 else party_cust_no,
                "source": "BANCS_LIVE",
            },
            "associated_policies": policies,
            "multiplicity": summarize_policy_multiplicity(policies),
            "source": "BANCS_LIVE",
            "lookup_status": "FOUND",
        }


async def fetch_customer_associated_policies(
    *,
    full_name: str,
    dob_iso: str | None = None,
    first_name: str | None = None,
    last_name: str | None = None,
    party_cust_no: str | None = None,
) -> dict[str, Any]:
    """Resolve a customer in TCS BaNCS (party/search -> associated-policy) with graceful DEMO fallback."""
    if party_cust_no and bancs_live_enabled():
        try:
            return await fetch_associated_policies_by_cust_no(party_cust_no.strip())
        except Exception as exc:
            logger.warning("Direct BaNCS associated-policy lookup failed for %s: %s", party_cust_no, exc)

    fn, ln = (first_name or "").strip(), (last_name or "").strip()
    if not fn or not ln:
        split_fn, split_ln = split_full_name(full_name)
        fn = fn or split_fn
        ln = ln or split_ln
    dob_bancs = format_dob_for_bancs(dob_iso)

    live_error: str | None = None
    if bancs_live_enabled() and fn and ln:
        base_url = bancs_domain_services_url()
        search_params: dict[str, str] = {"firstName": fn, "lastName": ln}
        if dob_bancs:
            search_params["dob"] = dob_bancs

        try:
            async with httpx.AsyncClient(verify=bancs_verify_ssl(), timeout=bancs_timeout_seconds()) as client:
                search_resp = await client.get(
                    f"{base_url}/party/search",
                    params=search_params,
                    headers={"Accept": "application/json"},
                )
                search_body = search_resp.json()
                parties = search_body.get("data") or []
                if search_resp.status_code == 200 and parties:
                    party_raw = parties[0]
                    bancs_customer = _normalize_bancs_party(party_raw, source="BANCS_LIVE")
                    cust_no = bancs_customer.get("party_cust_no")
                    policies: list[dict[str, Any]] = []
                    if cust_no:
                        pol_resp = await client.get(
                            f"{base_url}/party/{cust_no}/associated-policy",
                            headers={"Accept": "application/json"},
                        )
                        if pol_resp.status_code == 200:
                            pol_body = pol_resp.json()
                            raw_policies = pol_body.get("data") or []
                            policies = [
                                normalize_bancs_policy(item, source="BANCS_LIVE")
                                for item in raw_policies
                                if isinstance(item, dict)
                            ]
                        else:
                            logger.info("BaNCS associated-policy returned HTTP %s for %s", pol_resp.status_code, cust_no)
                    return {
                        "bancs_customer": bancs_customer,
                        "associated_policies": policies,
                        "multiplicity": summarize_policy_multiplicity(policies),
                        "source": "BANCS_LIVE",
                        "lookup_status": "FOUND",
                    }
                else:
                    errors = (search_body.get("errors") or {}).get("errorDetails") or []
                    err_code = errors[0].get("errorCode") if errors else f"HTTP_{search_resp.status_code}"
                    err_msg = errors[0].get("message") if errors else "No matching party found in TCS BaNCS"
                    live_error = f"{err_code}: {err_msg}"
                    logger.info("BaNCS party/search returned no record for %s %s (%s): %s", fn, ln, dob_bancs, live_error)
        except Exception as exc:
            live_error = f"{type(exc).__name__}: {exc}"
            logger.warning("BaNCS DomainServices live call failed (%s); checking demo fallback.", live_error)

    if bancs_demo_fallback_enabled():
        demo_customer, demo_policies = _demo_policies_for_customer(full_name or f"{fn} {ln}", dob_iso)
        return {
            "bancs_customer": demo_customer,
            "associated_policies": demo_policies,
            "multiplicity": summarize_policy_multiplicity(demo_policies),
            "source": "BANCS_DEMO_FALLBACK",
            "lookup_status": "DEMO_FALLBACK",
            "live_lookup_note": live_error or "BaNCS live lookup disabled; using DEMO fallback",
        }

    return {
        "bancs_customer": None,
        "associated_policies": [],
        "multiplicity": summarize_policy_multiplicity([]),
        "source": "BANCS_LIVE",
        "lookup_status": "NOT_FOUND",
        "live_lookup_note": live_error,
    }
