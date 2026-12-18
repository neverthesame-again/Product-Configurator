"""Agent 9: Underwriting Recommendation Agent.

Consolidates all agent evidence and GBDT ML classification into a straight-through
automated underwriting decision — zero manual intervention required.
"""
from __future__ import annotations

from typing import Any

from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from .base import BaseUnderwritingAgent

CATEGORY_ACTIONS: dict[str, list[str]] = {
    "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION": [
        "Straight-through automated approval granted on verified ITR financials, ABHA medical summary, and GBDT risk classification.",
        "Policy proposal and benefit schedule are ready for instant digital issuance — no manual intervention required.",
    ],
    "ADDITIONAL_INFORMATION_REQUIRED": [
        "Automated counter-offer terms applied based on available verified ITR and ABHA records.",
        "Revised Sum Assured / risk loading calculated automatically without manual intervention.",
    ],
    "REFER_TO_HUMAN_UNDERWRITER": [
        "Automated counter-offer terms generated to align Sum Assured and risk loading with underwriting appetite.",
        "Customer can accept revised automated terms immediately — no manual underwriter queue required.",
    ],
    "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA": [
        "Automated decline issued by GBDT Underwriting Classifier and deterministic threshold checks (HLV / PIR / Risk Appetite).",
        "Adjust Sum Assured within allowable HLV limits or resolve risk factors to re-apply automatically.",
    ],
}


class UnderwritingRecommendationAgent(BaseUnderwritingAgent):
    agent_id = "agent-recommendation"
    agent_name = "UnderwritingRecommendationAgent"
    step_key = "underwriting_outcome"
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
            UnderwritingRepository(db).update_step(application_id, self.step_key, status="IN_PROGRESS", progress_percentage=30)

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Consolidating multi-agent underwriting report",
            status="IN_PROGRESS",
            progress_percentage=45,
            message="Synthesizing Consent, Medical, Financial, Questionnaire, and Risk Assessment evidence",
        )
        await self.sleep_or_pause(application_id, speed, 0.6)

        with db_session() as db:
            repo = UnderwritingRepository(db)
            ra = repo.get_risk_assessment(application_id)
            if not ra:
                raise ValueError("Risk assessment must complete before generating a recommendation.")
            fin_records = repo.list_financial_records(application_id)
            med = repo.get_medical_record(application_id)
            reviews = repo.list_human_reviews(application_id)
            app_rec = repo.get_application(application_id)
            bancs_policies = list(((app_rec.workflow_state or {}).get("associated_policies") or [])) if app_rec else []
            active_bancs = sum(1 for p in bancs_policies if p.get("is_active"))

            inconsistencies = ra.inconsistencies_json or []
            missing = ra.missing_evidence_json or []
            rule_evals = ra.rule_evaluations_json or []
            failed_rules = [r for r in rule_evals if r.get("status") == "FAIL"]
            ml_rule = next((r for r in rule_evals if r.get("rule_id") == "ML-GBDT-01"), None)
            ml_decision = ml_rule.get("ml_decision") if ml_rule else None

            # Recompute underwriting recommendation combining deterministic rules + GBDT ML classification
            if ra.overall_risk_tier == "CRITICAL" or ml_decision == "AUTO_DEC":
                category = "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA"
            elif missing:
                category = "ADDITIONAL_INFORMATION_REQUIRED"
            elif failed_rules or inconsistencies or ra.overall_risk_tier == "HIGH" or ml_decision == "MAN_REF":
                category = "REFER_TO_HUMAN_UNDERWRITER"
            else:
                category = "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION"

            confidence = 0.92 if (not missing and not inconsistencies) else (0.74 if not missing else 0.62)
            if ml_rule and isinstance(ml_rule.get("ml_confidence"), (int, float)):
                confidence = round(0.5 * confidence + 0.5 * float(ml_rule["ml_confidence"]), 3)

            supporting_evidence: list[dict[str, Any]] = [
                {"source": "RiskAssessmentAgent", "detail": f"Overall Tier: {ra.overall_risk_tier} (Score {ra.risk_score}/100, Rules {ra.rule_version})"},
                {"source": "FinancialAnalysisAgent", "detail": f"{len(fin_records)} assessment years verified from ITR PDFs"},
            ]
            if ml_rule:
                supporting_evidence.append(
                    {
                        "source": "UnderwritingMLClassifier (GBDT)",
                        "detail": f"{ml_rule.get('name', 'GBDT Classifier')}: {ml_rule.get('observed', ml_decision)}",
                    }
                )
            if med:
                supporting_evidence.append({"source": "MedicalRecordsAgent", "detail": med.summary_text})
            if bancs_policies:
                supporting_evidence.append(
                    {
                        "source": "TCS BaNCS Policy Registry",
                        "detail": f"{active_bancs} active / {len(bancs_policies)} total associated policy(ies) evaluated for multiplicity risk",
                    }
                )

            unresolved = [f"Missing: {m}" for m in missing] + [f"Discrepancy: {i.get('description', '')}" for i in inconsistencies]
            uncertainty_notes = [
                "Automated straight-through decision generated by the GBDT Underwriting Classifier and deterministic financial rules on DEMO data.",
                "No manual underwriter intervention is required.",
            ]
            actions = CATEGORY_ACTIONS.get(category, CATEGORY_ACTIONS["REFER_TO_HUMAN_UNDERWRITER"])
            decision_headline = {
                "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION": "Automated Straight-Through Approval",
                "ADDITIONAL_INFORMATION_REQUIRED": "Automated Counter-Offer (Supplementary Terms)",
                "REFER_TO_HUMAN_UNDERWRITER": "Automated Counter-Offer (Risk-Adjusted Terms)",
                "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA": "Automated Decline (Outside Underwriting Criteria)",
            }.get(category, "Automated Underwriting Decision")
            ml_summary = (
                f" GBDT Classifier: {ml_rule.get('observed', ml_decision)}."
                if ml_rule
                else ""
            )
            report_summary = (
                f"{decision_headline} — Risk Tier: {ra.overall_risk_tier} "
                f"(Score {ra.risk_score}/100, Rules {ra.rule_version}).{ml_summary} "
                "Completed automatically with zero manual intervention."
            )

            rec = repo.save_recommendation(
                application_id=application_id,
                risk_assessment_id=ra.id,
                category=category,
                confidence_score=confidence,
                uncertainty_notes=uncertainty_notes,
                supporting_evidence=supporting_evidence,
                unresolved_issues=unresolved,
                recommended_actions=actions,
                report_summary=report_summary,
                requires_human_review=False,
                status="COMPLETED",
            )
            rec_id = rec.id

            repo.update_step(
                application_id,
                self.step_key,
                status="COMPLETED",
                progress_percentage=100,
                summary={
                    "category": category,
                    "ml_decision": ml_decision,
                    "confidence_score": confidence,
                    "requires_human_review": False,
                },
            )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            event_type="WORKFLOW_COMPLETED",
            task="Automated underwriting decision completed",
            status="COMPLETED",
            progress_percentage=100,
            message=f"{decision_headline} completed automatically (confidence {round(confidence * 100)}%) — no manual intervention required",
            data={"recommendation_id": rec_id, "category": category, "ml_decision": ml_decision, "requires_human_review": False},
        )
        return (
            {
                "recommendation_id": rec_id,
                "category": category,
                "ml_decision": ml_decision,
                "confidence_score": confidence,
                "requires_human_review": False,
                "unresolved_issues": unresolved,
            },
            [f"recommendation:{rec_id}", f"risk_assessment:{ra.id}"],
            "COMPLETED",
        )
