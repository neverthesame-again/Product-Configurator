"""Strict Pydantic v2 schemas for REST APIs, LangGraph agent envelopes, SSE events, and LLM outputs."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

StepStatus = Literal["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "FAILED", "REQUIRES_USER_ACTION"]
ConsentType = Literal["ITR_ACCESS", "ABHA_MEDICAL", "UNDERWRITING_PROCESSING"]
FaultMode = Literal["none", "itd_timeout", "partial_download", "expired_consent", "missing_document", "medical_error"]
RecommendationCategory = Literal[
    "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION",
    "ADDITIONAL_INFORMATION_REQUIRED",
    "REFER_TO_HUMAN_UNDERWRITER",
    "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA",
]
HumanDecisionType = Literal["APPROVE_FOR_ISSUE", "REQUEST_ADDITIONAL_INFO", "COUNTER_OFFER", "DECLINE"]


class DemoTokenRequest(BaseModel):
    subject: str = "demo-customer-001"
    name: str = "Aarav Mehta (Demo)"
    email: str = "aarav.mehta@demo.meridianlife.local"
    role: Literal["customer", "underwriter", "admin"] = "customer"


class DemoTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    subject: str
    name: str
    role: str
    environment: str = "DEMO"


class ApplicationCreateRequest(BaseModel):
    quote_id: str | None = None
    demo_mode: bool = False
    customer_name: str = "Aarav Mehta"
    age: int = Field(default=40, ge=18, le=80)
    gender: Literal["M", "F", "O"] = "M"
    masked_aadhaar: str = "XXXX XXXX 9012"
    masked_pan: str = "XXXXX4821K"
    abha_address: str = "aarav.mehta.demo@abdm"
    product_name: str = "Meridian Term Shield Plus"
    requested_sum_assured: float = Field(default=20_000_000.0, ge=100_000)
    annual_premium: float = Field(default=42_000.0, ge=1_000)
    declared_annual_income: float | None = 1_800_000.0
    hlv_multiplier: float | None = None
    dob: str | None = None
    bancs_customer: dict[str, Any] | None = None
    associated_policies: list[dict[str, Any]] | None = None


class StartWorkflowRequest(BaseModel):
    simulation_speed: float = Field(default=1.0, ge=0.25, le=10.0)
    fault_mode: FaultMode = "none"
    step: str | None = None


class ConsentCreateRequest(BaseModel):
    application_id: str
    consent_type: ConsentType
    scope: str = Field(min_length=3, max_length=255)
    purpose: str = Field(min_length=3, max_length=255)
    expires_in_days: int = Field(default=30, ge=1, le=365)


class ConsentRevokeRequest(BaseModel):
    reason: str = Field(default="Customer withdrew consent", min_length=3, max_length=255)


class QuestionnaireSubmitRequest(BaseModel):
    answers: dict[str, Any] = Field(default_factory=dict)


class HumanReviewRequest(BaseModel):
    decision: HumanDecisionType
    rationale: str = Field(min_length=5, max_length=2000)
    conditions: list[str] = Field(default_factory=list)
    counter_offer_sum_assured: float | None = Field(default=None, ge=100_000)


class AgentExecutionResult(BaseModel):
    """Canonical structured output envelope returned by every underwriting agent."""

    agent_id: str
    agent_name: str
    execution_id: str
    workflow_id: str
    status: Literal["IN_PROGRESS", "COMPLETED", "FAILED", "PAUSED", "REQUIRES_USER_ACTION"]
    progress_percentage: int = Field(ge=0, le=100)
    started_at: datetime
    completed_at: datetime | None = None
    output: dict[str, Any] = Field(default_factory=dict)
    errors: list[str] = Field(default_factory=list)
    evidence_references: list[str] = Field(default_factory=list)


class ExtractedITRYear(BaseModel):
    """Validated structured financial record extracted from a single ITR PDF."""

    assessment_year: str
    gross_total_income: float = Field(ge=0)
    taxable_income: float = Field(ge=0)
    total_deductions: float = Field(ge=0)
    filing_status: str
    income_sources: dict[str, float] = Field(default_factory=dict)
    deductions_breakdown: dict[str, float] = Field(default_factory=dict)
    financial_disclosures: list[str] = Field(default_factory=list)
    extraction_confidence: float = Field(ge=0.0, le=1.0)
    source_reference: str
    anomalies: list[str] = Field(default_factory=list)


class DerivedMetricDetail(BaseModel):
    key: str
    label: str
    value: float
    formatted_value: str
    unit: str
    formula: str
    inputs: dict[str, Any]
    calculation_date: str
    rule_version: str
    status: Literal["OPTIMAL", "MODERATE", "ELEVATED", "ALERT"] = "OPTIMAL"
    indicative_notice: str = "Indicative underwriting metric. Not a final underwriting decision."


class LLMExplanationOutput(BaseModel):
    """Strict schema validating any optional LLM narrative output."""

    summary: str = Field(min_length=10, max_length=2000)
    key_observations: list[str] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)
    provider: str = "mock"
    model: str = "deterministic-demo-v1"


class SSEEventOut(BaseModel):
    id: str
    sequence_no: int
    event_type: str
    application_id: str
    execution_id: str | None = None
    agent_name: str
    task: str
    description: str = ""
    status: str
    progress_percentage: int
    message: str
    timestamp: str
    data: dict[str, Any] = Field(default_factory=dict)
