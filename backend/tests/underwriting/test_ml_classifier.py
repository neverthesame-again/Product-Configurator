"""Tests for the Gradient-Boosted Underwriting ML Classifier & API integration."""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.underwriting.ml import (
    DECISION_CLASSES,
    UnderwritingApplicantInput,
    build_input_from_underwriting_context,
    get_underwriting_predictor,
)
from app.underwriting.models.database import init_db, reset_engine_cache


def _clean_stp_payload() -> dict:
    return {
        "applicant": {
            "age": 30,
            "gender": "MALE",
            "annual_income_inr": 1_800_000,
            "pan_status": "VERIFIED",
            "cibil_score": 790,
            "iib_undeclared_cover_inr": 0,
        },
        "proposal": {"term_sum_assured_inr": 20_000_000, "riders_requested": ["ADB", "CI"]},
        "occupation": {"code": "OCC-101", "class": 1, "is_hazardous": False},
        "lifestyle": {
            "tobacco_usage": "NON_USER",
            "alcohol_units_per_week": 2,
            "illicit_substance_history": False,
        },
        "biometrics": {"height_cm": 175, "weight_kg": 72, "bmi": 23.51},
        "clinical": {
            "systolic_bp": 118,
            "diastolic_bp": 76,
            "hba1c_percentage": 5.3,
            "total_cholesterol_mg_dl": 175,
            "serum_creatinine_mg_dl": 0.9,
            "known_critical_pathology": False,
        },
        "family_history": {"early_death_first_degree": 0},
    }


def _auto_load_payload() -> dict:
    # Moderate tobacco (+40% EM) + BMI 31.35 (+25% EM) = +65% EM (within <=75% auto-load limit)
    p = _clean_stp_payload()
    p["lifestyle"]["tobacco_usage"] = "CIGARETTE_MODERATE"
    p["biometrics"]["weight_kg"] = 96
    p["biometrics"]["bmi"] = 31.35
    return p


def _manual_referral_cumulative_debits_payload() -> dict:
    # Moderate tobacco (+40%) + BMI 31.35 (+25%) + Stage 1 BP (+25%) = +90% EM (>75% cap -> MAN_REF)
    p = _auto_load_payload()
    p["clinical"]["systolic_bp"] = 144
    p["clinical"]["diastolic_bp"] = 88
    return p


def _manual_referral_hlv_payload() -> dict:
    p = _clean_stp_payload()
    # Age 30 -> 25x HLV = 4.5Cr; 5.0Cr = 111% HLV (between 101% and 125% -> MAN_REF)
    p["proposal"]["term_sum_assured_inr"] = 50_000_000
    return p


def _manual_referral_heavy_smoker_payload() -> dict:
    p = _clean_stp_payload()
    p["lifestyle"]["tobacco_usage"] = "CIGARETTE_HEAVY"
    return p


def _auto_decline_cibil_payload() -> dict:
    p = _clean_stp_payload()
    p["applicant"]["cibil_score"] = 510
    return p


def _auto_decline_hazardous_occ_payload() -> dict:
    p = _clean_stp_payload()
    p["occupation"] = {"code": "OCC-401", "class": 4, "is_hazardous": True}
    return p


def _auto_decline_critical_pathology_payload() -> dict:
    p = _clean_stp_payload()
    p["clinical"]["known_critical_pathology"] = True
    return p


def _auto_decline_unverified_pan_payload() -> dict:
    p = _clean_stp_payload()
    p["applicant"]["pan_status"] = "UNVERIFIED"
    return p


def test_trained_gbdt_model_quality_gates():
    predictor = get_underwriting_predictor()
    info = predictor.get_model_info()
    assert info["model_version"] == "uw-gbdt-v1.0.0"
    assert "GradientBoosting" in info["model_type"]
    assert tuple(info["classes"]) == DECISION_CLASSES
    holdout = info["metadata"]["holdout_metrics"]
    assert holdout["accuracy"] >= 0.985
    assert holdout["f1_macro"] >= 0.985
    assert holdout["roc_auc_ovr_macro"] >= 0.995


def test_gbdt_predictions_across_all_four_decision_classes():
    predictor = get_underwriting_predictor()

    res_stp = predictor.predict(_clean_stp_payload())
    assert res_stp.decision == "STP_ACC"
    assert res_stp.confidence >= 0.85
    assert res_stp.predicted_extra_mortality_pct == 0
    assert res_stp.predicted_flat_extra_per_mille == 0.0

    res_load = predictor.predict(_auto_load_payload())
    assert res_load.decision == "AUTO_LOAD"
    assert res_load.predicted_extra_mortality_pct > 0

    res_ref_debits = predictor.predict(_manual_referral_cumulative_debits_payload())
    assert res_ref_debits.decision == "MAN_REF"

    res_ref_hlv = predictor.predict(_manual_referral_hlv_payload())
    assert res_ref_hlv.decision == "MAN_REF"
    assert res_ref_hlv.derived_metrics["hlv_ratio"] > 1.0

    res_ref_smoke = predictor.predict(_manual_referral_heavy_smoker_payload())
    assert res_ref_smoke.decision == "MAN_REF"

    for decl_payload in (
        _auto_decline_cibil_payload(),
        _auto_decline_hazardous_occ_payload(),
        _auto_decline_critical_pathology_payload(),
        _auto_decline_unverified_pan_payload(),
    ):
        res_dec = predictor.predict(decl_payload)
        assert res_dec.decision == "AUTO_DEC"
        assert res_dec.recommended_category == "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA"


def test_context_adapter_maps_underwriting_records():
    inp = build_input_from_underwriting_context(
        age=34,
        gender="M",
        requested_sum_assured=20_000_000,
        financial_analysis={"summary": {"verified_annual_income": 1_800_000}},
        medical_payload={
            "vitals": {"bmi": 24.6, "blood_pressure": "124/80 mmHg"},
            "lab_panels": [
                {"test": "HbA1c", "value": "5.5%"},
                {"test": "Fasting Lipid Profile (LDL)", "value": "118 mg/dL"},
                {"test": "Serum Creatinine", "value": "0.9 mg/dL"},
            ],
            "risk_flags": [],
        },
        questionnaire_answers={
            "occupation_class": "Salaried - Corporate / IT / Finance",
            "tobacco_use": "No",
            "alcohol_consumption": "None",
            "hazardous_avocations": "No",
            "family_history_cardiac_cancer": "No",
        },
    )
    assert isinstance(inp, UnderwritingApplicantInput)
    res = get_underwriting_predictor().predict(inp)
    assert res.decision == "STP_ACC"


def test_ml_api_endpoints_and_agent_integration(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_ml_uw.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("AGENT_LATENCY", "off")
    reset_engine_cache()
    init_db()

    with TestClient(app) as client:
        # 1. Model info endpoint
        r_info = client.get("/api/v1/underwriting/ml/model-info")
        assert r_info.status_code == 200
        assert r_info.json()["model_version"] == "uw-gbdt-v1.0.0"

        # 2. Single prediction endpoint
        r_pred = client.post("/api/v1/underwriting/ml/predict", json=_auto_load_payload())
        assert r_pred.status_code == 200
        body = r_pred.json()
        assert body["decision"] == "AUTO_LOAD"
        assert sum(body["class_probabilities"].values()) == pytest.approx(1.0, abs=1e-3)
        assert body["predicted_extra_mortality_pct"] > 0

        # 3. Batch prediction endpoint
        r_batch = client.post(
            "/api/v1/underwriting/ml/predict/batch",
            json={
                "applications": [
                    _clean_stp_payload(),
                    _auto_load_payload(),
                    _manual_referral_hlv_payload(),
                    _auto_decline_cibil_payload(),
                ]
            },
        )
        assert r_batch.status_code == 200
        batch_body = r_batch.json()
        assert batch_body["count"] == 4
        assert batch_body["decision_summary"] == {
            "STP_ACC": 1,
            "AUTO_LOAD": 1,
            "MAN_REF": 1,
            "AUTO_DEC": 1,
        }

        # 4. End-to-end RiskAssessmentAgent & RecommendationAgent ML-GBDT-01 integration
        tok = client.post(
            "/api/v1/auth/demo-token",
            json={"subject": "cust-ml", "name": "ML Demo", "email": "ml@demo.local", "role": "customer"},
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {tok}"}

        app_id = client.post("/api/v1/underwriting/applications", json={"demo_mode": True}, headers=headers).json()["id"]
        client.post(
            f"/api/v1/underwriting/applications/{app_id}/start?sync=true",
            json={"simulation_speed": 4.0, "fault_mode": "none"},
            headers=headers,
        )
        r_q = client.post(
            f"/api/v1/underwriting/{app_id}/questionnaire",
            json={
                "answers": {
                    "itr_income_source": "Salaried - Corporate / IT / Finance",
                    "itr_verified_annual_income": 1800000,
                    "itr_filing_continuity": "Verified (3 Consecutive AYs)",
                    "itr_existing_life_deduction": 150000,
                    "abha_hospitalization_5y": "No",
                    "abha_chronic_conditions": "None",
                    "abha_ongoing_medications": "None / Preventive Supplements Only",
                    "abha_vitals_lab_status": "Normal Across All Panels",
                }
            },
            headers=headers,
        )
        assert r_q.status_code == 200
        client.post(
            f"/api/v1/underwriting/applications/{app_id}/start?sync=true",
            json={"simulation_speed": 4.0, "fault_mode": "none"},
            headers=headers,
        )

        ra = client.get(f"/api/v1/underwriting/{app_id}/risk-assessment", headers=headers).json()["risk_assessment"]
        ml_rules = [r for r in ra["rule_evaluations"] if r["rule_id"] == "ML-GBDT-01"]
        assert len(ml_rules) == 1
        assert ml_rules[0]["ml_decision"] == "STP_ACC"

        rec = client.get(f"/api/v1/underwriting/{app_id}/recommendation", headers=headers).json()["recommendation"]
        assert any("GBDT" in ev["source"] for ev in rec["supporting_evidence"])
        assert rec["requires_human_review"] is False
        assert rec["decision_status"] == "APPROVED"

        snap = client.get(f"/api/v1/underwriting/applications/{app_id}", headers=headers).json()
        assert snap["completed_steps"] == 6
        assert snap["overall_progress_percentage"] == 100
        step6 = next(s for s in snap["steps"] if s["step_key"] == "underwriting_outcome")
        assert step6["status"] == "COMPLETED"
        assert step6["progress_percentage"] == 100

    reset_engine_cache()
