"""Agent 7: Questionnaire Agent.

Generates approved template questions + optional AI-suggested follow-ups (never inventing
mandatory disclosures), validates mandatory answers, and pauses workflow until completed.
"""
from __future__ import annotations

from typing import Any

from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from ..rules.risk_engine import load_questionnaire_template
from .base import BaseUnderwritingAgent


def validate_questionnaire_answers(questions: list[dict[str, Any]], answers: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    for q in questions:
        if not q.get("required"):
            continue
        qid = q["id"]
        val = answers.get(qid)
        if val is None or (isinstance(val, str) and not val.strip()):
            errors.append(f"Mandatory question '{q['label']}' is required.")
        elif q.get("type") == "number":
            try:
                num = float(val)
                if num < float(q.get("min", 0)):
                    errors.append(f"'{q['label']}' must be >= {q.get('min', 0)}.")
            except (TypeError, ValueError):
                errors.append(f"'{q['label']}' must be a valid number.")
    return errors


def build_ai_followups(app_sa: float, medical_payload: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Optional clarifying follow-ups suggested from context (strictly non-mandatory)."""
    followups: list[dict[str, Any]] = []
    if app_sa >= 15_000_000:
        followups.append(
            {
                "id": "followup_high_sa_purpose",
                "label": "AI-Suggested Clarification (Optional): Primary financial objective for ₹1.5 Cr+ cover (income replacement, home loan protection, or estate planning)?",
                "mandatory": False,
                "rationale": "High Sum Assured proposal — helps human underwriter assess financial justification.",
            }
        )
    if medical_payload and medical_payload.get("diagnoses"):
        diag_names = ", ".join(d.get("condition", "") for d in medical_payload["diagnoses"])
        followups.append(
            {
                "id": "followup_abha_context",
                "label": f"AI-Suggested Clarification (Optional): Any recent changes in symptoms or treatment for ABHA-noted condition(s) ({diag_names})?",
                "mandatory": False,
                "rationale": "Contextual check derived from consent-verified ABHA summary.",
            }
        )
    return followups


class QuestionnaireAgent(BaseUnderwritingAgent):
    agent_id = "agent-questionnaire"
    agent_name = "QuestionnaireAgent"
    step_key = "detailed_questionnaire"
    max_retries = 0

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
        tpl = load_questionnaire_template()
        questions = tpl["questions"]
        tpl_version = tpl["template_version"]

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Preparing underwriting questionnaire",
            status="IN_PROGRESS",
            progress_percentage=35,
            message=f"Loading approved questionnaire template {tpl_version} and validating applicant responses",
        )
        await self.sleep_or_pause(application_id, speed, 0.4)

        with db_session() as db:
            repo = UnderwritingRepository(db)
            app = repo.get_application(application_id)
            if not app:
                raise ValueError(f"Application {application_id} not found")
            med = repo.decode_medical_record(repo.get_medical_record(application_id))
            followups = build_ai_followups(app.requested_sum_assured, med)
            existing = repo.get_questionnaire(application_id)
            answers = dict(existing.answers_json) if existing and existing.answers_json else {}
            errors = validate_questionnaire_answers(questions, answers)
            is_complete = len(errors) == 0 and bool(answers)

            repo.save_questionnaire(
                application_id=application_id,
                template_version=tpl_version,
                questions=questions,
                answers=answers,
                ai_followups=followups,
                validation_errors=errors,
                is_complete=is_complete,
            )
            if is_complete:
                repo.update_step(
                    application_id,
                    self.step_key,
                    status="COMPLETED",
                    progress_percentage=100,
                    summary={"template_version": tpl_version, "answered_count": len(answers)},
                )
            else:
                repo.update_step(
                    application_id,
                    self.step_key,
                    status="REQUIRES_USER_ACTION",
                    progress_percentage=50,
                    summary={"template_version": tpl_version, "missing_count": len(errors)},
                )

        if not is_complete:
            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                event_type="AGENT_ACTION_REQUIRED",
                task="Awaiting customer questionnaire responses",
                status="REQUIRES_USER_ACTION",
                progress_percentage=50,
                message=f"Customer action required: complete {len(errors)} mandatory underwriting question(s) to continue",
                data={"step_key": self.step_key, "validation_errors": errors},
            )
            return (
                {"is_complete": False, "template_version": tpl_version, "validation_errors": errors, "ai_followups": followups},
                [f"template:{tpl_version}"],
                "REQUIRES_USER_ACTION",
            )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Questionnaire validated",
            status="COMPLETED",
            progress_percentage=100,
            message="All mandatory underwriting disclosures validated and forwarded to Risk Assessment Agent",
            data={"step_key": self.step_key},
        )
        return (
            {"is_complete": True, "template_version": tpl_version, "answers": answers},
            [f"questionnaire:{tpl_version}:submitted"],
            "COMPLETED",
        )
