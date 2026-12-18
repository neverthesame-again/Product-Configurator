"""Shared LangGraph WorkflowState with explicit agent field ownership."""
from __future__ import annotations

from typing import Any, TypedDict


class WorkflowState(TypedDict, total=False):
    # Owned by UnderwritingOrchestratorAgent
    application_id: str
    workflow_id: str
    correlation_id: str
    simulation_speed: float
    fault_mode: str
    target_step: str | None
    halted: bool
    halt_reason: str
    current_node: str

    # Owned by ConsentManagementAgent
    customer_verified: bool
    consent_matrix: dict[str, bool]
    missing_consents: list[str]

    # Owned by MedicalRecordsAgent
    medical_completed: bool
    medical_summary: dict[str, Any]

    # Owned by IncomeTaxRetrievalAgent
    itr_retrieved: bool
    itr_documents: list[dict[str, Any]]

    # Owned by FinancialExtractionAgent
    financials_extracted: bool
    extracted_financials: list[dict[str, Any]]

    # Owned by FinancialAnalysisAgent
    financials_analysed: bool
    financial_analysis: dict[str, Any]

    # Owned by QuestionnaireAgent
    questionnaire_complete: bool

    # Owned by RiskAssessmentAgent
    risk_assessment: dict[str, Any]

    # Owned by UnderwritingRecommendationAgent
    recommendation: dict[str, Any]
    requires_human_review: bool
