"""Agent 8: Risk Assessment Agent.

Combines deterministic financial analysis, ABHA medical summary, and questionnaire responses
against configurable underwriting rules, keeping rule evaluation strictly separate from
optional LLM-generated narrative explanations.
"""
from __future__ import annotations

from typing import Any

from ..integrations.llm_provider import get_llm_provider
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

        risk = evaluate_underwriting_risk(
            financial_analysis=fin_analysis,
            medical_payload=med_payload,
            questionnaire_answers=answers,
            consents_valid=consents_valid,
            documents_count=len(docs),
        )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Generating explainable risk narrative",
            status="IN_PROGRESS",
            progress_percentage=75,
            message=f"Deterministic risk tier: {risk['overall_risk_tier']} ({risk['risk_score']}/100); drafting evidence-backed narrative",
        )
        await self.sleep_or_pause(application_id, speed, 0.5)

        llm = get_llm_provider()
        llm_out = await llm.generate_explanation(
            {
                "overall_risk_tier": risk["overall_risk_tier"],
                "risk_score": risk["risk_score"],
                "rule_version": risk["rule_version"],
                "recommended_category": risk["recommended_category"],
                "financial_summary": fin_analysis.get("summary") or {},
                "inconsistencies": risk["inconsistencies"],
                "missing_evidence": risk["missing_evidence"],
            }
        )

        evidence_refs = [
            f"rules:{risk['rule_version']}",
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
            message=f"Evidence-backed risk assessment completed — Tier: {risk['overall_risk_tier']} (Score {risk['risk_score']}/100)",
            data={"risk_assessment_id": ra_id, "overall_risk_tier": risk["overall_risk_tier"], "risk_score": risk["risk_score"]},
        )
        return {**risk, "risk_assessment_id": ra_id, "explanation_narrative": llm_out.summary, "llm_metadata": llm_out.model_dump()}, evidence_refs, "COMPLETED"
