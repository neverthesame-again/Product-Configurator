"""Runtime inference service for the Gradient-Boosted Underwriting Classifier."""
from __future__ import annotations

from functools import lru_cache
import os
from pathlib import Path
from typing import Any

os.environ.setdefault("SKLEARN_OMP_WAIT_POLICY", "passive")

import joblib
import numpy as np
from pydantic import BaseModel

from .features import (
    DECISION_CLASSES,
    DECISION_LABELS,
    DECISION_TO_AGENT_CATEGORY,
    UnderwritingApplicantInput,
    compute_derived_metrics,
    extract_feature_vector,
)

DEFAULT_MODEL_PATH = Path(__file__).resolve().parent / "artifacts" / "underwriting_gbdt_model.joblib"


class MLDecisionResult(BaseModel):
    decision: str
    decision_label: str
    recommended_category: str
    confidence: float
    class_probabilities: dict[str, float]
    predicted_extra_mortality_pct: int
    predicted_flat_extra_per_mille: float
    derived_metrics: dict[str, float]
    risk_drivers: list[dict[str, Any]]
    rationale: str
    model_version: str
    model_type: str


def _extract_risk_drivers(
    inp: UnderwritingApplicantInput,
    derived: dict[str, float],
) -> list[dict[str, Any]]:
    """Produce transparent, actuarial risk drivers aligned with Financial & Medical guidelines."""
    drivers: list[dict[str, Any]] = []
    app = inp.applicant
    occ = inp.occupation
    life = inp.lifestyle
    clin = inp.clinical
    fam = inp.family_history

    if app.pan_status != "VERIFIED":
        drivers.append({
            "factor": "PAN Verification",
            "severity": "CRITICAL",
            "observed": app.pan_status,
            "detail": "Invalid or unverified PAN card triggers mandatory KYC decline.",
        })
    if app.cibil_score < 550:
        drivers.append({
            "factor": "CIBIL Credit Score",
            "severity": "CRITICAL",
            "observed": str(app.cibil_score),
            "detail": f"Adverse CIBIL score ({app.cibil_score} < 550 hard decline threshold).",
        })
    elif app.cibil_score < 650:
        drivers.append({
            "factor": "CIBIL Credit Score",
            "severity": "MEDIUM",
            "observed": str(app.cibil_score),
            "detail": f"Sub-prime CIBIL score ({app.cibil_score}); requires delinquency clearance.",
        })

    if app.iib_undeclared_cover_inr > 0:
        drivers.append({
            "factor": "IIB Undeclared Cover",
            "severity": "CRITICAL",
            "observed": f"INR {app.iib_undeclared_cover_inr:,.0f}",
            "detail": f"Non-disclosure of active industry cover ({derived['iib_multiplicity_pct']:.1f}% of proposed SA).",
        })

    hlv_ratio = derived["hlv_ratio"]
    if hlv_ratio > 1.25:
        drivers.append({
            "factor": "Human Life Value (HLV) Ratio",
            "severity": "CRITICAL",
            "observed": f"{derived['hlv_ratio_pct']:.1f}%",
            "detail": (
                f"Requested SA exceeds 125% of allowable HLV "
                f"(INR {inp.proposal.term_sum_assured_inr:,.0f} vs cap INR {derived['max_allowable_hlv_inr']:,.0f})."
            ),
        })
    elif hlv_ratio > 1.00:
        drivers.append({
            "factor": "Human Life Value (HLV) Ratio",
            "severity": "HIGH",
            "observed": f"{derived['hlv_ratio_pct']:.1f}%",
            "detail": "Requested SA exceeds standard 100% HLV cap; audited financial proof required.",
        })

    if occ.is_hazardous or occ.occupation_class >= 4:
        drivers.append({
            "factor": "Hazardous Occupation",
            "severity": "CRITICAL",
            "observed": f"{occ.code} (Class {occ.occupation_class})",
            "detail": f"Prohibited Class {occ.occupation_class} hazardous occupation ({occ.code}).",
        })
    elif occ.occupation_class == 3:
        drivers.append({
            "factor": "Occupational Class",
            "severity": "MEDIUM",
            "observed": f"{occ.code} (Class 3)",
            "detail": "Industrial/manual occupational exposure; flat extra per mille applies.",
        })

    if clin.known_critical_pathology:
        drivers.append({
            "factor": "Critical Pathology",
            "severity": "CRITICAL",
            "observed": "Present",
            "detail": "Known history of critical cardiovascular, oncological, or renal pathology.",
        })

    if life.illicit_substance_history:
        drivers.append({
            "factor": "Illicit Substance History",
            "severity": "CRITICAL",
            "observed": "Yes",
            "detail": "Disclosed history of controlled/illicit substance use.",
        })

    if life.tobacco_usage == "CIGARETTE_HEAVY":
        drivers.append({
            "factor": "Heavy Tobacco Use",
            "severity": "HIGH",
            "observed": life.tobacco_usage,
            "detail": "Heavy smoking (>20 sticks/day) requires cotinine screening and spirometry referral.",
        })
    elif life.tobacco_usage in {"CIGARETTE_LIGHT", "CIGARETTE_MODERATE"}:
        drivers.append({
            "factor": "Tobacco Use",
            "severity": "MEDIUM",
            "observed": life.tobacco_usage,
            "detail": "Active smoker rating applies extra mortality loading.",
        })

    if life.alcohol_units_per_week >= 21:
        drivers.append({
            "factor": "Alcohol Intake",
            "severity": "HIGH",
            "observed": f"{life.alcohol_units_per_week:.0f} units/week",
            "detail": "Elevated weekly alcohol consumption requires liver function (LFT/GGT) evaluation.",
        })

    bmi = derived["bmi"]
    if bmi < 16.0:
        drivers.append({
            "factor": "BMI (Underweight)",
            "severity": "CRITICAL",
            "observed": f"{bmi:.2f}",
            "detail": f"Severe malnutrition / underweight (BMI {bmi:.2f} < 16.0).",
        })
    elif bmi >= 35.0:
        drivers.append({
            "factor": "BMI (Severe Obesity)",
            "severity": "HIGH",
            "observed": f"{bmi:.2f}",
            "detail": f"High BMI ({bmi:.2f} >= 35.0) requires mandatory TMT and lipid profile referral.",
        })
    elif bmi >= 30.0:
        drivers.append({
            "factor": "BMI (Obesity Class I)",
            "severity": "MEDIUM",
            "observed": f"{bmi:.2f}",
            "detail": f"Elevated BMI ({bmi:.2f}) contributes extra mortality debit.",
        })

    if clin.systolic_bp >= 160 or clin.diastolic_bp >= 100:
        drivers.append({
            "factor": "Blood Pressure",
            "severity": "HIGH",
            "observed": f"{clin.systolic_bp:.0f}/{clin.diastolic_bp:.0f} mmHg",
            "detail": "Stage 2 hypertension outside auto-acceptance boundaries.",
        })
    elif clin.systolic_bp >= 140 or clin.diastolic_bp >= 90:
        drivers.append({
            "factor": "Blood Pressure",
            "severity": "MEDIUM",
            "observed": f"{clin.systolic_bp:.0f}/{clin.diastolic_bp:.0f} mmHg",
            "detail": "Stage 1 elevated blood pressure contributes mortality loading.",
        })

    if clin.hba1c_percentage >= 7.5:
        drivers.append({
            "factor": "Glycemic Control (HbA1c)",
            "severity": "HIGH",
            "observed": f"{clin.hba1c_percentage:.1f}%",
            "detail": "Poorly controlled HbA1c outside auto-acceptance boundaries.",
        })
    elif clin.hba1c_percentage >= 6.5:
        drivers.append({
            "factor": "Glycemic Control (HbA1c)",
            "severity": "MEDIUM",
            "observed": f"{clin.hba1c_percentage:.1f}%",
            "detail": "Diabetic/pre-diabetic HbA1c level adds mortality debit.",
        })

    if clin.serum_creatinine_mg_dl >= 1.5:
        drivers.append({
            "factor": "Renal Function (Creatinine)",
            "severity": "HIGH",
            "observed": f"{clin.serum_creatinine_mg_dl:.2f} mg/dL",
            "detail": "Elevated serum creatinine requires nephrology / renal workup.",
        })

    if fam.early_death_first_degree >= 2:
        drivers.append({
            "factor": "Family Medical History",
            "severity": "MEDIUM",
            "observed": f"{fam.early_death_first_degree} early deaths",
            "detail": "Multiple first-degree hereditary early deaths contribute mortality loading.",
        })

    if not drivers:
        drivers.append({
            "factor": "Clean Multi-Factor Profile",
            "severity": "LOW",
            "observed": "Within standard bounds",
            "detail": "Financial (HLV, CIBIL, PAN), occupational, lifestyle, and clinical biomarkers are all within STP limits.",
        })

    severity_rank = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    drivers.sort(key=lambda d: severity_rank.get(d["severity"], 9))
    return drivers


class UnderwritingMLPredictor:
    """Loads the trained GBDT artifact and serves real-time underwriting classifications."""

    def __init__(self, model_path: Path = DEFAULT_MODEL_PATH) -> None:
        self.model_path = Path(model_path)
        if not self.model_path.exists():
            raise FileNotFoundError(
                f"Trained underwriting ML model artifact not found at {self.model_path}. "
                "Run `python -m app.underwriting.ml.train` first."
            )
        bundle: dict[str, Any] = joblib.load(self.model_path)
        self.model_version: str = bundle["model_version"]
        self.model_type: str = bundle["model_type"]
        self.classifier = bundle["classifier"]
        self.em_regressor = bundle["em_regressor"]
        self.flat_regressor = bundle["flat_regressor"]
        self.classes: list[str] = list(bundle.get("classes", DECISION_CLASSES))
        self.feature_names: list[str] = list(bundle["feature_names"])
        self.metadata: dict[str, Any] = bundle.get("metadata", {})

    def predict(self, payload: UnderwritingApplicantInput | dict[str, Any]) -> MLDecisionResult:
        inp = payload if isinstance(payload, UnderwritingApplicantInput) else UnderwritingApplicantInput.model_validate(payload)
        vec = extract_feature_vector(inp).reshape(1, -1)
        derived = compute_derived_metrics(inp)

        probs = self.classifier.predict_proba(vec)[0]
        pred_idx = int(np.argmax(probs))
        decision = self.classes[pred_idx]
        confidence = round(float(probs[pred_idx]), 5)
        prob_map = {cls: round(float(probs[i]), 5) for i, cls in enumerate(self.classes)}

        if decision == "AUTO_LOAD":
            raw_em = float(np.clip(self.em_regressor.predict(vec)[0], 0.0, 200.0))
            em_pct = int(round(raw_em / 5.0) * 5)
            raw_flat = float(np.clip(self.flat_regressor.predict(vec)[0], 0.0, 10.0))
            flat_extra = round(raw_flat * 2.0) / 2.0
            if flat_extra < 0.5:
                flat_extra = 0.0
        else:
            em_pct = 0
            flat_extra = 0.0

        drivers = _extract_risk_drivers(inp, derived)
        top_reason = drivers[0]["detail"] if drivers else ""
        if decision == "STP_ACC":
            rationale = f"GBDT classifier predicted Straight-Through Approval ({confidence * 100:.1f}% confidence). {top_reason}"
        elif decision == "AUTO_LOAD":
            rationale = (
                f"GBDT classifier predicted Auto-Load (+{em_pct}% Extra Mortality, "
                f"{flat_extra:.1f} per mille flat extra; {confidence * 100:.1f}% confidence). Primary driver: {top_reason}"
            )
        elif decision == "MAN_REF":
            rationale = f"GBDT classifier predicted Manual Underwriter Referral ({confidence * 100:.1f}% confidence). Primary driver: {top_reason}"
        else:
            rationale = f"GBDT classifier predicted Auto-Decline ({confidence * 100:.1f}% confidence). Primary driver: {top_reason}"

        return MLDecisionResult(
            decision=decision,
            decision_label=DECISION_LABELS.get(decision, decision),
            recommended_category=DECISION_TO_AGENT_CATEGORY.get(decision, "REFER_TO_HUMAN_UNDERWRITER"),
            confidence=confidence,
            class_probabilities=prob_map,
            predicted_extra_mortality_pct=em_pct,
            predicted_flat_extra_per_mille=flat_extra,
            derived_metrics=derived,
            risk_drivers=drivers,
            rationale=rationale,
            model_version=self.model_version,
            model_type=self.model_type,
        )

    def predict_batch(self, payloads: list[UnderwritingApplicantInput | dict[str, Any]]) -> list[MLDecisionResult]:
        return [self.predict(item) for item in payloads]

    def get_model_info(self) -> dict[str, Any]:
        return {
            "model_version": self.model_version,
            "model_type": self.model_type,
            "artifact_path": str(self.model_path),
            "classes": self.classes,
            "feature_count": len(self.feature_names),
            "feature_names": self.feature_names,
            "metadata": self.metadata,
        }


@lru_cache(maxsize=1)
def get_underwriting_predictor() -> UnderwritingMLPredictor:
    return UnderwritingMLPredictor()
