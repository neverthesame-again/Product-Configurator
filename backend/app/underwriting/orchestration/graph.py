"""LangGraph StateGraph orchestrating all 9 specialized life insurance underwriting agents.

Workflow:
  START
    -> validate_customer_and_consents (Agent 2)
    -> parallel_evidence_retrieval    (Agent 3 MedicalRecords + Agent 4->5->6 ITR Pipeline concurrently when consented)
    -> complete_questionnaire         (Agent 7 - interrupts if incomplete)
    -> perform_risk_assessment        (Agent 8)
    -> generate_recommendation        (Agent 9 - pauses for Human Underwriter Review)
  END
"""
from __future__ import annotations

import asyncio
from typing import Any

from langgraph.graph import END, START, StateGraph

from ..agents.analysis import FinancialAnalysisAgent
from ..agents.consent import ConsentManagementAgent
from ..agents.extraction import FinancialExtractionAgent
from ..agents.income_tax import IncomeTaxRetrievalAgent
from ..agents.medical import MedicalRecordsAgent
from ..agents.questionnaire import QuestionnaireAgent
from ..agents.recommendation import UnderwritingRecommendationAgent
from ..agents.risk import RiskAssessmentAgent
from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from .state import WorkflowState

_consent_agent = ConsentManagementAgent()
_medical_agent = MedicalRecordsAgent()
_itr_agent = IncomeTaxRetrievalAgent()
_extraction_agent = FinancialExtractionAgent()
_analysis_agent = FinancialAnalysisAgent()
_questionnaire_agent = QuestionnaireAgent()
_risk_agent = RiskAssessmentAgent()
_recommendation_agent = UnderwritingRecommendationAgent()


def _persist_checkpoint(application_id: str, node: str, patch: dict[str, Any], app_status: str | None = None) -> None:
    with db_session() as db:
        repo = UnderwritingRepository(db)
        app = repo.get_application(application_id)
        if not app:
            return
        app.workflow_state = {**(app.workflow_state or {}), "last_node": node, **patch}
        if app_status:
            app.status = app_status


def _step_status(application_id: str, step_key: str) -> str:
    with db_session() as db:
        step = UnderwritingRepository(db).get_step(application_id, step_key)
        return step.status if step else "NOT_STARTED"


async def node_validate_consents(state: WorkflowState) -> WorkflowState:
    app_id = state["application_id"]
    wf_id = state["workflow_id"]
    res = await _consent_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
    halted = res.status != "COMPLETED"
    patch = {
        "current_node": "validate_consents",
        "customer_verified": bool(res.output.get("customer_verified")),
        "consent_matrix": res.output.get("consent_matrix", {}),
        "missing_consents": res.output.get("missing_consents", []),
        "halted": halted,
        "halt_reason": "CONSENT_REQUIRED" if res.status == "REQUIRES_USER_ACTION" else (res.status if halted else ""),
    }
    _persist_checkpoint(app_id, "validate_consents", patch, app_status="REQUIRES_USER_ACTION" if halted else "IN_PROGRESS")
    return patch  # type: ignore[return-value]


async def _run_itr_pipeline(state: WorkflowState) -> dict[str, Any]:
    app_id = state["application_id"]
    wf_id = state["workflow_id"]
    r_itr = await _itr_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
    if r_itr.status != "COMPLETED":
        return {"ok": False, "status": r_itr.status, "stage": "itr_retrieval"}

    r_ext = await _extraction_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
    if r_ext.status != "COMPLETED":
        return {"ok": False, "status": r_ext.status, "stage": "financial_extraction"}

    r_ana = await _analysis_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
    if r_ana.status != "COMPLETED":
        return {"ok": False, "status": r_ana.status, "stage": "financial_analysis"}

    return {
        "ok": True,
        "status": "COMPLETED",
        "documents": r_itr.output.get("documents", []),
        "extracted": r_ext.output.get("extracted_years", []),
        "analysis": r_ana.output,
    }


async def node_parallel_evidence_retrieval(state: WorkflowState) -> WorkflowState:
    """Execute consented evidence retrieval branches: ABHA Medical Records followed by ITR Pipeline
    so each stage renders smoothly on screen during live underwriting execution while preserving
    independent branch recovery and fault isolation.
    """
    app_id = state["application_id"]
    wf_id = state["workflow_id"]
    consent_matrix = state.get("consent_matrix") or {}

    med_already_done = _step_status(app_id, "abha_medical_records") == "COMPLETED"
    itr_already_done = _step_status(app_id, "income_tax_records") == "COMPLETED"

    patch: dict[str, Any] = {"current_node": "parallel_evidence_retrieval", "halted": False, "halt_reason": ""}

    if not med_already_done and consent_matrix.get("ABHA_MEDICAL"):
        m_res = await _medical_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
        if m_res.status != "COMPLETED":
            patch["halted"] = True
            patch["halt_reason"] = f"MEDICAL_{m_res.status}"
            app_status = "PAUSED" if m_res.status == "PAUSED" else "FAILED"
            _persist_checkpoint(app_id, "parallel_evidence_retrieval", patch, app_status=app_status)
            return patch  # type: ignore[return-value]
        patch["medical_completed"] = True
        patch["medical_summary"] = m_res.output
    elif med_already_done:
        patch["medical_completed"] = True

    if not itr_already_done and consent_matrix.get("ITR_ACCESS"):
        with db_session() as db:
            app = UnderwritingRepository(db).get_application(app_id)
            if app:
                app.current_step = "income_tax_records"
        i_res = await _run_itr_pipeline(state)
        if not i_res["ok"]:
            patch["halted"] = True
            patch["halt_reason"] = f"ITR_{i_res['status']}"
        else:
            patch["itr_retrieved"] = True
            patch["financials_extracted"] = True
            patch["financials_analysed"] = True
            patch["itr_documents"] = i_res["documents"]
            patch["extracted_financials"] = i_res["extracted"]
            patch["financial_analysis"] = i_res["analysis"]
    elif itr_already_done:
        patch["itr_retrieved"] = True
        patch["financials_extracted"] = True
        patch["financials_analysed"] = True

    app_status = "PAUSED" if "PAUSED" in patch["halt_reason"] else ("FAILED" if patch["halted"] else "IN_PROGRESS")
    _persist_checkpoint(app_id, "parallel_evidence_retrieval", patch, app_status=app_status)
    return patch  # type: ignore[return-value]


async def node_complete_questionnaire(state: WorkflowState) -> WorkflowState:
    app_id = state["application_id"]
    wf_id = state["workflow_id"]
    res = await _questionnaire_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
    halted = res.status != "COMPLETED"
    patch = {
        "current_node": "complete_questionnaire",
        "questionnaire_complete": not halted,
        "halted": halted,
        "halt_reason": "QUESTIONNAIRE_REQUIRED" if res.status == "REQUIRES_USER_ACTION" else (res.status if halted else ""),
    }
    _persist_checkpoint(app_id, "complete_questionnaire", patch, app_status="REQUIRES_USER_ACTION" if halted else "IN_PROGRESS")
    return patch  # type: ignore[return-value]


async def node_risk_assessment(state: WorkflowState) -> WorkflowState:
    app_id = state["application_id"]
    wf_id = state["workflow_id"]
    res = await _risk_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
    halted = res.status != "COMPLETED"
    patch = {
        "current_node": "risk_assessment",
        "risk_assessment": res.output,
        "halted": halted,
        "halt_reason": res.status if halted else "",
    }
    _persist_checkpoint(app_id, "risk_assessment", patch, app_status="FAILED" if halted else "IN_PROGRESS")
    return patch  # type: ignore[return-value]


async def node_recommendation(state: WorkflowState) -> WorkflowState:
    app_id = state["application_id"]
    wf_id = state["workflow_id"]
    res = await _recommendation_agent.run(application_id=app_id, workflow_id=wf_id, state=dict(state))
    patch = {
        "current_node": "recommendation",
        "recommendation": res.output,
        "requires_human_review": res.status == "REQUIRES_USER_ACTION",
        "halted": res.status != "COMPLETED",
        "halt_reason": "HUMAN_REVIEW_REQUIRED" if res.status == "REQUIRES_USER_ACTION" else "",
    }
    final_app_status = "AWAITING_HUMAN_REVIEW" if res.status == "REQUIRES_USER_ACTION" else "COMPLETED"
    _persist_checkpoint(app_id, "recommendation", patch, app_status=final_app_status)
    return patch  # type: ignore[return-value]


def _route_or_end(next_node: str):
    def _router(state: WorkflowState) -> str:
        return END if state.get("halted") else next_node

    return _router


def build_underwriting_graph():
    builder = StateGraph(WorkflowState)
    builder.add_node("validate_consents", node_validate_consents)
    builder.add_node("parallel_evidence_retrieval", node_parallel_evidence_retrieval)
    builder.add_node("complete_questionnaire", node_complete_questionnaire)
    builder.add_node("risk_assessment", node_risk_assessment)
    builder.add_node("recommendation", node_recommendation)

    builder.add_edge(START, "validate_consents")
    builder.add_conditional_edges("validate_consents", _route_or_end("parallel_evidence_retrieval"))
    builder.add_conditional_edges("parallel_evidence_retrieval", _route_or_end("complete_questionnaire"))
    builder.add_conditional_edges("complete_questionnaire", _route_or_end("risk_assessment"))
    builder.add_conditional_edges("risk_assessment", _route_or_end("recommendation"))
    builder.add_edge("recommendation", END)
    return builder.compile()


underwriting_graph = build_underwriting_graph()
