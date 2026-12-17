"""Agent 9: Underwriting Recommendation Agent.

Consolidates all agent evidence into an advisory recommendation report.
NEVER autonomously issues, rejects, or modifies a policy — always requires Human Underwriter Review.
"""
from __future__ import annotations

from typing import Any

from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from .base import BaseUnderwritingAgent

CATEGORY_ACTIONS: dict[str, list[str]] = {
    "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION": [
        "Human underwriter to review verified ITR financials, ABHA summary, and questionnaire disclosures.",
        "Confirm final tariff rate and issue policy offer only upon authorized human sign-off.",
    ],
    "ADDITIONAL_INFORMATION_REQUIRED": [
        "Request missing assessment-year ITR returns or clarifying clinical documentation from applicant.",
        "Re-run risk evaluation once supplementary evidence is verified.",
    ],
    "REFER_TO_HUMAN_UNDERWRITER": [
        "Escalate to senior human underwriter to inspect flagged rule breaches and cross-source discrepancies.",
        "Evaluate counter-offer terms, additional medical examination, or special exclusions.",
    ],
    "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA": [
        "Escalate to Chief Underwriter for review of threshold breaches (HLV / PIR / Income Floor).",
        "No automated decline is issued; human underwriter must record formal disposition.",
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

            inconsistencies = ra.inconsistencies_json or []
            missing = ra.missing_evidence_json or []
            failed_rules = [r for r in (ra.rule_evaluations_json or []) if r.get("status") == "FAIL"]

            # Recompute deterministic category from persisted risk assessment
            if ra.overall_risk_tier == "CRITICAL":
                category = "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA"
            elif missing:
                category = "ADDITIONAL_INFORMATION_REQUIRED"
            elif failed_rules or inconsistencies or ra.overall_risk_tier == "HIGH":
                category = "REFER_TO_HUMAN_UNDERWRITER"
            else:
                category = "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION"

            confidence = 0.92 if (not missing and not inconsistencies) else (0.74 if not missing else 0.62)
            supporting_evidence: list[dict[str, Any]] = [
                {"source": "RiskAssessmentAgent", "detail": f"Overall Tier: {ra.overall_risk_tier} (Score {ra.risk_score}/100, Rules {ra.rule_version})"},
                {"source": "FinancialAnalysisAgent", "detail": f"{len(fin_records)} assessment years verified from ITR PDFs"},
            ]
            if med:
                supporting_evidence.append({"source": "MedicalRecordsAgent", "detail": med.summary_text})

            unresolved = [f"Missing: {m}" for m in missing] + [f"Discrepancy: {i.get('description', '')}" for i in inconsistencies]
            uncertainty_notes = [
                "Indicative AI underwriting recommendation generated on synthetic DEMO data.",
                "System cannot autonomously issue, modify, or decline a real insurance policy.",
                "Authorized human underwriter review is mandatory before final disposition.",
            ]
            actions = CATEGORY_ACTIONS.get(category, CATEGORY_ACTIONS["REFER_TO_HUMAN_UNDERWRITER"])
            report_summary = (
                f"Advisory Recommendation: {category.replace('_', ' ').title()}. "
                f"{ra.explanation_narrative}"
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
            )
            rec_id = rec.id
            already_reviewed = len(reviews) > 0

            repo.update_step(
                application_id,
                self.step_key,
                status="COMPLETED" if already_reviewed else "REQUIRES_USER_ACTION",
                progress_percentage=100 if already_reviewed else 85,
                summary={
                    "category": category,
                    "confidence_score": confidence,
                    "requires_human_review": not already_reviewed,
                },
            )

        final_status = "COMPLETED" if already_reviewed else "REQUIRES_USER_ACTION"
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            event_type="WORKFLOW_AWAITING_HUMAN_REVIEW" if not already_reviewed else "WORKFLOW_COMPLETED",
            task="Underwriting recommendation ready",
            status=final_status,
            progress_percentage=100 if already_reviewed else 85,
            message=(
                f"Recommendation ready ({category.replace('_', ' ').title()}) — awaiting authorized human underwriter review"
                if not already_reviewed
                else "Underwriting recommendation and human underwriter sign-off completed"
            ),
            data={"recommendation_id": rec_id, "category": category, "requires_human_review": not already_reviewed},
        )
        return (
            {
                "recommendation_id": rec_id,
                "category": category,
                "confidence_score": confidence,
                "requires_human_review": True,
                "unresolved_issues": unresolved,
            },
            [f"recommendation:{rec_id}", f"risk_assessment:{ra.id}"],
            final_status,
        )
