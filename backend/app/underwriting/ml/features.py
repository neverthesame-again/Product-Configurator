"""Feature engineering and schema definitions for the Underwriting GBDT Classifier.

Aligned with:
- Financial Underwriting Metrics & Decision Thresholds (HLV age multiples, CIBIL, IIB multiplicity, income floor)
- Life Insurance Underwriting Questionnaire (UW-PROT-FORM-2024-V2.1)
- Underwriting_Training_10000.jsonl (10,000 labeled underwriting transactions)
"""
from __future__ import annotations

import re
from typing import Any, Literal

import numpy as np
from pydantic import BaseModel, Field

DECISION_CLASSES: tuple[str, ...] = ("STP_ACC", "AUTO_LOAD", "MAN_REF", "AUTO_DEC")

DECISION_LABELS: dict[str, str] = {
    "STP_ACC": "Straight-Through Standard Approval",
    "AUTO_LOAD": "Auto-Approved with Risk Loading",
    "MAN_REF": "Manual Underwriter Referral",
    "AUTO_DEC": "Auto-Decline (Outside Risk Appetite)",
}

DECISION_TO_AGENT_CATEGORY: dict[str, str] = {
    "STP_ACC": "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION",
    "AUTO_LOAD": "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION",
    "MAN_REF": "REFER_TO_HUMAN_UNDERWRITER",
    "AUTO_DEC": "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA",
}

OCCUPATION_CODE_MAP: dict[str, int] = {
    "OCC-101": 0,
    "OCC-102": 1,
    "OCC-103": 2,
    "OCC-201": 3,
    "OCC-202": 4,
    "OCC-301": 5,
    "OCC-302": 6,
    "OCC-401": 7,
    "OCC-402": 8,
}

TOBACCO_SEVERITY_MAP: dict[str, int] = {
    "NON_USER": 0,
    "CIGARETTE_LIGHT": 1,
    "CIGARETTE_MODERATE": 2,
    "CIGARETTE_HEAVY": 3,
}

FEATURE_NAMES: tuple[str, ...] = (
    # Applicant & Financial
    "age",
    "gender_male",
    "annual_income_inr",
    "pan_verified",
    "cibil_score",
    "cibil_below_550",
    "iib_undeclared_cover_inr",
    "has_iib_undeclared",
    "iib_multiplicity_ratio",
    # Proposal & HLV Actuarial Ratios
    "term_sum_assured_inr",
    "hlv_multiplier",
    "max_allowable_hlv_inr",
    "hlv_ratio",
    "total_cover_hlv_ratio",
    "sa_to_income_ratio",
    "riders_count",
    "has_rider_adb",
    "has_rider_ci",
    "has_rider_tpd",
    # Occupation
    "occupation_code_idx",
    "occupation_class",
    "is_hazardous",
    # Lifestyle
    "tobacco_severity",
    "alcohol_units_per_week",
    "illicit_substance_history",
    # Biometrics
    "height_cm",
    "weight_kg",
    "bmi",
    "bmi_underweight_flag",
    "bmi_obese_flag",
    # Clinical Biomarkers
    "systolic_bp",
    "diastolic_bp",
    "pulse_pressure",
    "mean_arterial_pressure",
    "hba1c_percentage",
    "total_cholesterol_mg_dl",
    "serum_creatinine_mg_dl",
    "known_critical_pathology",
    # Family History
    "early_death_first_degree",
)


class ApplicantProfile(BaseModel):
    age: int = Field(..., ge=18, le=85)
    gender: Literal["MALE", "FEMALE", "OTHER"] = "MALE"
    annual_income_inr: float = Field(..., ge=0)
    pan_status: Literal["VERIFIED", "UNVERIFIED"] = "VERIFIED"
    cibil_score: int = Field(750, ge=300, le=900)
    iib_undeclared_cover_inr: float = Field(0.0, ge=0)


class ProposalDetails(BaseModel):
    term_sum_assured_inr: float = Field(..., gt=0)
    riders_requested: list[str] = Field(default_factory=list)


class OccupationProfile(BaseModel):
    code: str = Field("OCC-101")
    occupation_class: int = Field(1, alias="class", ge=1, le=4)
    is_hazardous: bool = False

    model_config = {"populate_by_name": True}


class LifestyleProfile(BaseModel):
    tobacco_usage: Literal[
        "NON_USER",
        "CIGARETTE_LIGHT",
        "CIGARETTE_MODERATE",
        "CIGARETTE_HEAVY",
    ] = "NON_USER"
    alcohol_units_per_week: float = Field(0.0, ge=0)
    illicit_substance_history: bool = False


class BiometricsProfile(BaseModel):
    height_cm: float = Field(170.0, gt=50, le=250)
    weight_kg: float = Field(70.0, gt=20, le=250)
    bmi: float | None = Field(default=None, gt=10, le=70)


class ClinicalProfile(BaseModel):
    systolic_bp: float = Field(120.0, ge=60, le=260)
    diastolic_bp: float = Field(80.0, ge=40, le=160)
    hba1c_percentage: float = Field(5.4, ge=3.0, le=18.0)
    total_cholesterol_mg_dl: float = Field(185.0, ge=80, le=500)
    serum_creatinine_mg_dl: float = Field(0.9, ge=0.2, le=10.0)
    known_critical_pathology: bool = False


class FamilyHistoryProfile(BaseModel):
    early_death_first_degree: int = Field(0, ge=0, le=10)


class UnderwritingApplicantInput(BaseModel):
    """Canonical customer input payload for ML underwriting classification."""

    applicant: ApplicantProfile
    proposal: ProposalDetails
    occupation: OccupationProfile = Field(default_factory=OccupationProfile)
    lifestyle: LifestyleProfile = Field(default_factory=LifestyleProfile)
    biometrics: BiometricsProfile = Field(default_factory=BiometricsProfile)
    clinical: ClinicalProfile = Field(default_factory=ClinicalProfile)
    family_history: FamilyHistoryProfile = Field(default_factory=FamilyHistoryProfile)


def hlv_multiplier_for_age(age: int) -> float:
    """Capitalized Income Multiplier by age bracket (Financial Underwriting Guidelines §3.1)."""
    if age <= 35:
        return 25.0
    if age <= 45:
        return 20.0
    if age <= 50:
        return 15.0
    if age <= 55:
        return 10.0
    if age <= 65:
        return 7.0
    return 3.0


def compute_derived_metrics(record: UnderwritingApplicantInput | dict[str, Any]) -> dict[str, float]:
    """Compute actuarial & clinical derived metrics from raw customer input."""
    data = record.model_dump(by_alias=True) if isinstance(record, UnderwritingApplicantInput) else record
    app = data["applicant"]
    prop = data["proposal"]
    bio = data["biometrics"]
    clin = data["clinical"]

    age = int(app["age"])
    income = max(float(app["annual_income_inr"]), 1.0)
    sa = float(prop["term_sum_assured_inr"])
    iib = float(app.get("iib_undeclared_cover_inr", 0.0))

    mult = hlv_multiplier_for_age(age)
    max_hlv = income * mult
    hlv_ratio = sa / max(max_hlv, 1.0)
    total_cover_hlv_ratio = (sa + iib) / max(max_hlv, 1.0)
    sa_to_income_ratio = sa / income
    iib_multiplicity_ratio = iib / max(sa, 1.0)

    height_cm = float(bio.get("height_cm", 170.0))
    weight_kg = float(bio.get("weight_kg", 70.0))
    bmi = bio.get("bmi")
    if bmi is None:
        bmi = round(weight_kg / ((height_cm / 100.0) ** 2), 2)
    else:
        bmi = float(bmi)

    sbp = float(clin.get("systolic_bp", 120.0))
    dbp = float(clin.get("diastolic_bp", 80.0))
    pulse_pressure = sbp - dbp
    map_val = dbp + pulse_pressure / 3.0

    return {
        "hlv_multiplier": mult,
        "max_allowable_hlv_inr": round(max_hlv, 2),
        "hlv_ratio": round(hlv_ratio, 6),
        "hlv_ratio_pct": round(hlv_ratio * 100.0, 2),
        "total_cover_hlv_ratio": round(total_cover_hlv_ratio, 6),
        "sa_to_income_ratio": round(sa_to_income_ratio, 4),
        "iib_multiplicity_ratio": round(iib_multiplicity_ratio, 6),
        "iib_multiplicity_pct": round(iib_multiplicity_ratio * 100.0, 2),
        "bmi": round(bmi, 2),
        "pulse_pressure": round(pulse_pressure, 2),
        "mean_arterial_pressure": round(map_val, 2),
    }


def extract_feature_vector(record: UnderwritingApplicantInput | dict[str, Any]) -> np.ndarray:
    """Transform a raw customer underwriting record into a 1D float64 feature vector."""
    data = record.model_dump(by_alias=True) if isinstance(record, UnderwritingApplicantInput) else record
    app = data["applicant"]
    prop = data["proposal"]
    occ = data["occupation"]
    life = data["lifestyle"]
    bio = data["biometrics"]
    clin = data["clinical"]
    fam = data["family_history"]

    derived = compute_derived_metrics(data)

    riders = {str(r).upper() for r in (prop.get("riders_requested") or [])}
    occ_code = str(occ.get("code", "OCC-101")).upper()
    occ_class = int(occ.get("class", occ.get("occupation_class", 1)))
    tobacco_key = str(life.get("tobacco_usage", "NON_USER")).upper()
    cibil = int(app.get("cibil_score", 750))
    bmi = derived["bmi"]

    vec = np.array(
        [
            float(app["age"]),
            1.0 if str(app.get("gender", "MALE")).upper() in {"M", "MALE"} else 0.0,
            float(app["annual_income_inr"]),
            1.0 if str(app.get("pan_status", "VERIFIED")).upper() == "VERIFIED" else 0.0,
            float(cibil),
            1.0 if cibil < 550 else 0.0,
            float(app.get("iib_undeclared_cover_inr", 0.0)),
            1.0 if float(app.get("iib_undeclared_cover_inr", 0.0)) > 0 else 0.0,
            derived["iib_multiplicity_ratio"],
            float(prop["term_sum_assured_inr"]),
            derived["hlv_multiplier"],
            derived["max_allowable_hlv_inr"],
            derived["hlv_ratio"],
            derived["total_cover_hlv_ratio"],
            derived["sa_to_income_ratio"],
            float(len(riders)),
            1.0 if "ADB" in riders else 0.0,
            1.0 if "CI" in riders else 0.0,
            1.0 if "TPD" in riders else 0.0,
            float(OCCUPATION_CODE_MAP.get(occ_code, max(0, (occ_class - 1) * 2))),
            float(occ_class),
            1.0 if bool(occ.get("is_hazardous", False)) or occ_class >= 4 else 0.0,
            float(TOBACCO_SEVERITY_MAP.get(tobacco_key, 0)),
            float(life.get("alcohol_units_per_week", 0.0)),
            1.0 if bool(life.get("illicit_substance_history", False)) else 0.0,
            float(bio.get("height_cm", 170.0)),
            float(bio.get("weight_kg", 70.0)),
            bmi,
            1.0 if bmi < 16.0 else 0.0,
            1.0 if bmi >= 35.0 else 0.0,
            float(clin.get("systolic_bp", 120.0)),
            float(clin.get("diastolic_bp", 80.0)),
            derived["pulse_pressure"],
            derived["mean_arterial_pressure"],
            float(clin.get("hba1c_percentage", 5.4)),
            float(clin.get("total_cholesterol_mg_dl", 185.0)),
            float(clin.get("serum_creatinine_mg_dl", 0.9)),
            1.0 if bool(clin.get("known_critical_pathology", False)) else 0.0,
            float(fam.get("early_death_first_degree", 0)),
        ],
        dtype=np.float64,
    )
    return vec


def _parse_first_float(text: Any, default: float) -> float:
    if isinstance(text, (int, float)):
        return float(text)
    m = re.search(r"[-+]?\d+(?:\.\d+)?", str(text or ""))
    return float(m.group(0)) if m else default


def _parse_bp(bp_text: Any) -> tuple[float, float]:
    m = re.search(r"(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)", str(bp_text or ""))
    if m:
        return float(m.group(1)), float(m.group(2))
    return 120.0, 80.0


def build_input_from_underwriting_context(
    *,
    age: int,
    gender: str,
    requested_sum_assured: float,
    financial_analysis: dict[str, Any] | None,
    medical_payload: dict[str, Any] | None,
    questionnaire_answers: dict[str, Any] | None,
    pan_verified: bool = True,
    cibil_score: int = 750,
) -> UnderwritingApplicantInput:
    """Adapt LangGraph underwriting context (ITR, ABHA, Questionnaire) to ML input schema."""
    fin_summary = (financial_analysis or {}).get("summary") or {}
    answers = questionnaire_answers or {}
    med = medical_payload or {}

    annual_income = float(
        fin_summary.get("verified_annual_income")
        or answers.get("itr_verified_annual_income")
        or 1_200_000.0
    )

    # Map occupation from questionnaire
    occ_raw = str(answers.get("occupation_class") or answers.get("itr_income_source") or "Salaried").lower()
    if "hazard" in occ_raw or "mining" in occ_raw or "offshore" in occ_raw or "military" in occ_raw:
        occ_code, occ_class, is_haz = "OCC-401", 4, True
    elif "industrial" in occ_raw or "manual" in occ_raw:
        occ_code, occ_class, is_haz = "OCC-301", 3, False
    elif "business" in occ_raw or "trade" in occ_raw or "engineering" in occ_raw:
        occ_code, occ_class, is_haz = "OCC-201", 2, False
    else:
        occ_code, occ_class, is_haz = "OCC-101", 1, False

    if str(answers.get("hazardous_avocations", "No")).lower() == "yes":
        is_haz = True
        occ_class = max(occ_class, 3)

    # Map tobacco & alcohol from questionnaire
    tobacco_raw = str(answers.get("tobacco_use", "No")).lower()
    if "heavy" in tobacco_raw:
        tobacco = "CIGARETTE_HEAVY"
    elif "regular" in tobacco_raw or "moderate" in tobacco_raw:
        tobacco = "CIGARETTE_MODERATE"
    elif "occasional" in tobacco_raw or "light" in tobacco_raw or tobacco_raw == "yes":
        tobacco = "CIGARETTE_LIGHT"
    else:
        tobacco = "NON_USER"

    alcohol_raw = str(answers.get("alcohol_consumption", "None")).lower()
    if "heavy" in alcohol_raw:
        alcohol_units = 20.0
    elif "moderate" in alcohol_raw or "regular" in alcohol_raw:
        alcohol_units = 10.0
    elif "occasional" in alcohol_raw or "social" in alcohol_raw:
        alcohol_units = 3.0
    else:
        alcohol_units = _parse_first_float(alcohol_raw, 0.0) if any(ch.isdigit() for ch in alcohol_raw) else 0.0

    # Extract vitals & lab panels from ABHA medical payload
    vitals = med.get("vitals") or {}
    bmi = float(vitals.get("bmi", 24.5))
    sbp, dbp = _parse_bp(vitals.get("blood_pressure", "120/80"))

    hba1c = 5.4
    cholesterol = 185.0
    creatinine = 0.9
    for panel in med.get("lab_panels") or []:
        test_name = str(panel.get("test", "")).lower()
        val = panel.get("value", "")
        if "hba1c" in test_name:
            hba1c = _parse_first_float(val, hba1c)
        elif "cholesterol" in test_name or "lipid" in test_name:
            parsed = _parse_first_float(val, cholesterol)
            # LDL values (~118) map to total cholesterol (~185) unless total cholesterol is explicitly reported
            cholesterol = parsed if "total" in test_name or parsed >= 170 else min(300.0, parsed + 65.0)
        elif "creatinine" in test_name:
            creatinine = _parse_first_float(val, creatinine)

    # Check severe chronic / critical pathology from ABHA flags or questionnaire
    med_flags = med.get("risk_flags") or []
    chronic_ans = str(answers.get("abha_chronic_conditions", "None")).lower()
    known_critical = any(str(f.get("severity", "")).upper() == "HIGH" for f in med_flags) or (
        "severe" in chronic_ans or "uncontrolled" in chronic_ans
    )

    fam_raw = str(answers.get("family_history_cardiac_cancer", "No")).lower()
    early_deaths = 1 if fam_raw == "yes" else (int(_parse_first_float(fam_raw, 0)) if any(c.isdigit() for c in fam_raw) else 0)

    gender_norm = "MALE" if str(gender).upper() in {"M", "MALE"} else ("FEMALE" if str(gender).upper() in {"F", "FEMALE"} else "OTHER")
    iib_undeclared = float(answers.get("iib_undeclared_cover_inr") or 0.0)

    return UnderwritingApplicantInput(
        applicant=ApplicantProfile(
            age=max(18, min(85, int(age))),
            gender=gender_norm,
            annual_income_inr=annual_income,
            pan_status="VERIFIED" if pan_verified else "UNVERIFIED",
            cibil_score=int(answers.get("cibil_score") or cibil_score),
            iib_undeclared_cover_inr=iib_undeclared,
        ),
        proposal=ProposalDetails(
            term_sum_assured_inr=max(100_000.0, float(requested_sum_assured)),
            riders_requested=list(answers.get("riders_requested") or ["ADB", "CI"]),
        ),
        occupation=OccupationProfile(
            code=occ_code,
            occupation_class=occ_class,
            is_hazardous=is_haz,
        ),
        lifestyle=LifestyleProfile(
            tobacco_usage=tobacco,
            alcohol_units_per_week=alcohol_units,
            illicit_substance_history=str(answers.get("illicit_substance_history", "No")).lower() == "yes",
        ),
        biometrics=BiometricsProfile(
            height_cm=170.0,
            weight_kg=round(bmi * (1.70 ** 2), 1),
            bmi=bmi,
        ),
        clinical=ClinicalProfile(
            systolic_bp=sbp,
            diastolic_bp=dbp,
            hba1c_percentage=hba1c,
            total_cholesterol_mg_dl=cholesterol,
            serum_creatinine_mg_dl=creatinine,
            known_critical_pathology=known_critical,
        ),
        family_history=FamilyHistoryProfile(
            early_death_first_degree=early_deaths,
        ),
    )
