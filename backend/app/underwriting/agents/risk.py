"""Agent 8: Risk Assessment Agent.

Combines deterministic financial analysis, ABHA medical summary, and questionnaire responses
against configurable underwriting rules, keeping rule evaluation strictly separate from
optional LLM-generated narrative explanations.
"""
from __future__ import annotations

from typing import Any

from ...services.bancs_service import fetch_customer_associated_policies
from ..integrations.llm_provider import get_llm_provider
from ..ml import build_input_from_underwriting_context, get_underwriting_predictor
from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from ..rules.risk_engine import evaluate_underwriting_risk
from .base import BaseUnderwritingAgent


class RiskAssessmentAgent(BaseUnderwritingAgent):
    agent_id = "agent-risk-assessment"
    agent_name = "RiskAssessmentAgent"
    step_key = "risk_assessment"
    max_retries = 1

    async def execute_task(
        self,
        *,
        application_id: str,
        workflow_id: str,
        execution_id: str,
        state: dict[str, Any],
        attempt: int,
    ) -> tuple[dict[str, Any], list[str], str]:
        speed = float(state.get("simulation_speed", 1.0))

        with db_session() as db:
            UnderwritingRepository(db).update_step(application_id, self.step_key, status="IN_PROGRESS", progress_percentage=20)

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Evaluating multi-factor underwriting rules",
            status="IN_PROGRESS",
            progress_percentage=30,
            message="Combining ITR financial metrics, ABHA clinical summary, and questionnaire disclosures",
        )
        await self.sleep_or_pause(application_id, speed, 0.7)

        with db_session() as db:
            repo = UnderwritingRepository(db)
            app_rec = repo.get_application(application_id)
            cust = repo.get_customer(app_rec.customer_id) if app_rec else None
            fin_records = repo.list_financial_records(application_id)
            fin_analysis = fin_records[0].indicators_json if fin_records and fin_records[0].indicators_json else {}
            med_payload = repo.decode_medical_record(repo.get_medical_record(application_id))
            qr = repo.get_questionnaire(application_id)
            answers = qr.answers_json if qr else {}
            docs = [d for d in repo.list_documents(application_id) if d.document_type == "ITR_PDF" and d.status == "DOWNLOADED"]
            consents_valid = {
                "ITR_ACCESS": bool(repo.get_active_consent(application_id, "ITR_ACCESS")),
                "ABHA_MEDICAL": bool(repo.get_active_consent(application_id, "ABHA_MEDICAL")),
            }
            app_age = cust.age if cust else 34
            app_gender = cust.gender if cust else "MALE"
            app_sa = app_rec.requested_sum_assured if app_rec else 20_000_000.0
            app_pan_verified = bool(cust and cust.masked_pan and cust.status != "UNVERIFIED")
            wf_state = dict(app_rec.workflow_state or {}) if app_rec else {}
            associated_policies = wf_state.get("associated_policies")
            bancs_customer = wf_state.get("bancs_customer")
            cust_name = cust.full_name if cust else "Applicant"
            cust_dob = wf_state.get("customer_dob")

        if associated_policies is None:
            bancs_res = await fetch_customer_associated_policies(full_name=cust_name, dob_iso=cust_dob)
            associated_policies = bancs_res.get("associated_policies") or []
            bancs_customer = bancs_res.get("bancs_customer")
            with db_session() as db:
                repo = UnderwritingRepository(db)
                app_rec = repo.get_application(application_id)
                if app_rec:
                    app_rec.workflow_state = {
                        **(app_rec.workflow_state or {}),
                        "bancs_customer": bancs_customer,
                        "associated_policies": associated_policies,
                    }

        active_bancs_count = sum(1 for p in associated_policies if p.get("is_active"))
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Evaluating TCS BaNCS associated policy multiplicity",
            status="IN_PROGRESS",
            progress_percentage=45,
            message=(
                f"Found {len(associated_policies)} associated BaNCS policy(ies) ({active_bancs_count} active) "
                f"for {(bancs_customer or {}).get('party_bancs_cust_no') or cust_name}; incorporating policy multiplicity into risk score"
            ),
            data={
                "associated_policies_count": len(associated_policies),
                "active_associated_policies_count": active_bancs_count,
                "bancs_party_cust_no": (bancs_customer or {}).get("party_cust_no"),
            },
        )

        risk = evaluate_underwriting_risk(
            financial_analysis=fin_analysis,
            medical_payload=med_payload,
            questionnaire_answers=answers,
            consents_valid=consents_valid,
            documents_count=len(docs),
            associated_policies=associated_policies,
        )

        # Run Gradient-Boosted Decision Tree (GBDT) underwriting classification model
        ml_input = build_input_from_underwriting_context(
            age=app_age,
            gender=app_gender,
            requested_sum_assured=app_sa,
            financial_analysis=fin_analysis,
            medical_payload=med_payload,
            questionnaire_answers=answers,
            pan_verified=app_pan_verified,
        )
        ml_result = get_underwriting_predictor().predict(ml_input)
        ml_dict = ml_result.model_dump()

        ml_status = (
            "PASS"
            if ml_result.decision == "STP_ACC"
            else ("FAIL" if ml_result.decision == "AUTO_DEC" else "WARN")
        )
        ml_impact = {"STP_ACC": 0, "AUTO_LOAD": 10, "MAN_REF": 18, "AUTO_DEC": 35}.get(ml_result.decision, 0)
        risk["rule_evaluations"].append(
            {
                "rule_id": "ML-GBDT-01",
                "dimension": "ML Decision Classifier",
                "name": f"GBDT Underwriting Decision ({ml_result.model_version})",
                "status": ml_status,
                "observed": (
                    f"{ml_result.decision} ({ml_result.confidence * 100:.1f}% conf"
                    + (
                        f", +{ml_result.predicted_extra_mortality_pct}% EM"
                        if ml_result.predicted_extra_mortality_pct > 0
                        else ""
                    )
                    + (
                        f", {ml_result.predicted_flat_extra_per_mille:.1f}‰ flat"
                        if ml_result.predicted_flat_extra_per_mille > 0
                        else ""
                    )
                    + ")"
                ),
                "threshold": "STP_ACC / AUTO_LOAD within risk appetite",
                "impact_points": ml_impact,
                "ml_decision": ml_result.decision,
                "ml_confidence": ml_result.confidence,
                "class_probabilities": ml_result.class_probabilities,
                "predicted_extra_mortality_pct": ml_result.predicted_extra_mortality_pct,
                "predicted_flat_extra_per_mille": ml_result.predicted_flat_extra_per_mille,
            }
        )
        ml_score_val = int(round((ml_result.class_probabilities.get("STP_ACC", 0.0) + 0.7 * ml_result.class_probabilities.get("AUTO_LOAD", 0.0)) * 100))
        risk["indicators"].append(
            {
                "dimension": "ML Underwriting Classifier (GBDT)",
                "score": max(0, min(100, ml_score_val)),
                "status": "STRONG" if ml_result.decision == "STP_ACC" else ("REVIEW" if ml_result.decision in {"AUTO_LOAD", "MAN_REF"} else "ALERT"),
                "detail": (
                    f"{ml_result.decision_label} ({ml_result.confidence * 100:.1f}% confidence"
                    + (f", +{ml_result.predicted_extra_mortality_pct}% EM" if ml_result.predicted_extra_mortality_pct else "")
                    + ")"
                ),
            }
        )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Running Gradient-Boosted Underwriting Classifier",
            status="IN_PROGRESS",
            progress_percentage=60,
            message=ml_result.rationale,
            data={
                "ml_decision": ml_result.decision,
                "ml_confidence": ml_result.confidence,
                "class_probabilities": ml_result.class_probabilities,
                "predicted_extra_mortality_pct": ml_result.predicted_extra_mortality_pct,
                "predicted_flat_extra_per_mille": ml_result.predicted_flat_extra_per_mille,
            },
        )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Generating explainable risk narrative",
            status="IN_PROGRESS",
            progress_percentage=75,
            message=f"Deterministic risk tier: {risk['overall_risk_tier']} ({risk['risk_score']}/100) · GBDT: {ml_result.decision}; drafting evidence-backed narrative",
        )
        await self.sleep_or_pause(application_id, speed, 0.5)

        llm = get_llm_provider()
        llm_out = await llm.generate_explanation(
            {
                "overall_risk_tier": risk["overall_risk_tier"],
                "risk_score": risk["risk_score"],
                "rule_version": risk["rule_version"],
                "recommended_category": risk["recommended_category"],
                "ml_prediction": ml_dict,
                "financial_summary": fin_analysis.get("summary") or {},
                "inconsistencies": risk["inconsistencies"],
                "missing_evidence": risk["missing_evidence"],
                "associated_policies_count": len(associated_policies),
                "active_associated_policies_count": active_bancs_count,
                "bancs_party_cust_no": (bancs_customer or {}).get("party_cust_no"),
            }
        )

        evidence_refs = [
            f"rules:{risk['rule_version']}",
            f"ml_model:{ml_result.model_version}/{ml_result.decision}({ml_result.confidence:.2f})",
            f"bancs_policies:{len(associated_policies)}_associated({active_bancs_count}_active)",
            f"financial_records:{len(fin_records)}_years",
            f"documents:{len(docs)}_itr_pdfs",
            f"llm_narrative:{llm_out.provider}/{llm_out.model}",
        ]
        if med_payload:
            evidence_refs.append(f"abha_record:{med_payload.get('id', 'verified')}")

        with db_session() as db:
            repo = UnderwritingRepository(db)
            ra = repo.save_risk_assessment(
                application_id=application_id,
                rule_version=risk["rule_version"],
                overall_risk_tier=risk["overall_risk_tier"],
                risk_score=risk["risk_score"],
                indicators=risk["indicators"],
                rule_evaluations=risk["rule_evaluations"],
                inconsistencies=risk["inconsistencies"],
                missing_evidence=risk["missing_evidence"],
                explanation_narrative=llm_out.summary,
                evidence_references=evidence_refs,
            )
            ra_id = ra.id
            repo.update_step(
                application_id,
                self.step_key,
                status="COMPLETED",
                progress_percentage=100,
                summary={
                    "overall_risk_tier": risk["overall_risk_tier"],
                    "risk_score": risk["risk_score"],
                    "ml_decision": ml_result.decision,
                    "ml_confidence": ml_result.confidence,
                    "inconsistencies_count": len(risk["inconsistencies"]),
                    "missing_evidence_count": len(risk["missing_evidence"]),
                },
            )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Risk assessment completed",
            status="COMPLETED",
            progress_percentage=100,
            message=f"Evidence-backed risk assessment completed — Tier: {risk['overall_risk_tier']} (Score {risk['risk_score']}/100) · GBDT: {ml_result.decision}",
            data={
                "risk_assessment_id": ra_id,
                "overall_risk_tier": risk["overall_risk_tier"],
                "risk_score": risk["risk_score"],
                "ml_decision": ml_result.decision,
                "ml_confidence": ml_result.confidence,
            },
        )
        return (
            {
                **risk,
                "risk_assessment_id": ra_id,
                "ml_prediction": ml_dict,
                "explanation_narrative": llm_out.summary,
                "llm_metadata": llm_out.model_dump(),
            },
            evidence_refs,
            "COMPLETED",
        )
