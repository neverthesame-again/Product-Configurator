"""All 14 SQLAlchemy 2.0 ORM entities for the Agentic AI Life Insurance Underwriting Application.

Tables:
 1. customers
 2. underwriting_applications
 3. customer_consents
 4. underwriting_journey_steps
 5. agent_executions
 6. agent_execution_events
 7. documents
 8. financial_records
 9. medical_records
10. questionnaire_responses
11. risk_assessments
12. underwriting_recommendations
13. human_review_decisions
14. audit_logs
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _uuid_str() -> str:
    return str(uuid.uuid4())


class AuditMixin:
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="ACTIVE", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)
    created_by: Mapped[str] = mapped_column(String(120), nullable=False, default="system")
    correlation_id: Mapped[str] = mapped_column(String(64), nullable=False, default=_uuid_str, index=True)


class Customer(AuditMixin, Base):
    __tablename__ = "customers"

    external_subject: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    age: Mapped[int] = mapped_column(Integer, nullable=False)
    gender: Mapped[str] = mapped_column(String(16), nullable=False, default="M")
    masked_pan: Mapped[str] = mapped_column(String(32), nullable=False, default="XXXXX1234X")
    masked_aadhaar: Mapped[str] = mapped_column(String(32), nullable=False, default="XXXX XXXX 9012")
    abha_address: Mapped[str] = mapped_column(String(120), nullable=False, default="demo.user@abdm")
    email: Mapped[str] = mapped_column(String(200), nullable=False, default="demo@meridianlife.local")

    applications: Mapped[list["UnderwritingApplication"]] = relationship(back_populates="customer")


class UnderwritingApplication(AuditMixin, Base):
    __tablename__ = "underwriting_applications"

    application_number: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    quote_id: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    customer_id: Mapped[str] = mapped_column(String(36), ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    product_name: Mapped[str] = mapped_column(String(160), nullable=False, default="Meridian Term Shield Plus")
    requested_sum_assured: Mapped[float] = mapped_column(Float, nullable=False, default=20_000_000.0)
    annual_premium: Mapped[float] = mapped_column(Float, nullable=False, default=42_000.0)
    declared_annual_income: Mapped[float | None] = mapped_column(Float, nullable=True)
    hlv_multiplier: Mapped[float] = mapped_column(Float, nullable=False, default=25.0)
    current_step: Mapped[str] = mapped_column(String(64), nullable=False, default="income_tax_records")
    workflow_id: Mapped[str] = mapped_column(String(64), nullable=False, default=_uuid_str, index=True)
    workflow_state: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    is_paused: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    simulation_speed: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    fault_mode: Mapped[str] = mapped_column(String(48), nullable=False, default="none")
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    customer: Mapped["Customer"] = relationship(back_populates="applications")
    consents: Mapped[list["CustomerConsent"]] = relationship(back_populates="application", cascade="all, delete-orphan")
    steps: Mapped[list["UnderwritingJourneyStep"]] = relationship(back_populates="application", cascade="all, delete-orphan")
    executions: Mapped[list["AgentExecution"]] = relationship(back_populates="application", cascade="all, delete-orphan")
    documents: Mapped[list["Document"]] = relationship(back_populates="application", cascade="all, delete-orphan")
    financial_records: Mapped[list["FinancialRecord"]] = relationship(back_populates="application", cascade="all, delete-orphan")
    medical_records: Mapped[list["MedicalRecord"]] = relationship(back_populates="application", cascade="all, delete-orphan")


class CustomerConsent(AuditMixin, Base):
    __tablename__ = "customer_consents"
    __table_args__ = (Index("idx_consents_app_type", "application_id", "consent_type"),)

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    customer_id: Mapped[str] = mapped_column(String(36), ForeignKey("customers.id", ondelete="CASCADE"), nullable=False)
    consent_type: Mapped[str] = mapped_column(String(64), nullable=False)
    scope: Mapped[str] = mapped_column(String(255), nullable=False)
    purpose: Mapped[str] = mapped_column(String(255), nullable=False)
    granted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revocation_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    artifact_hash: Mapped[str] = mapped_column(String(128), nullable=False, default="")

    application: Mapped["UnderwritingApplication"] = relationship(back_populates="consents")


class UnderwritingJourneyStep(AuditMixin, Base):
    __tablename__ = "underwriting_journey_steps"
    __table_args__ = (Index("idx_steps_app_order", "application_id", "step_order"),)

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    step_key: Mapped[str] = mapped_column(String(64), nullable=False)
    step_order: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    progress_percentage: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    application: Mapped["UnderwritingApplication"] = relationship(back_populates="steps")


class AgentExecution(AuditMixin, Base):
    __tablename__ = "agent_executions"
    __table_args__ = (Index("idx_execs_app_agent", "application_id", "agent_name"),)

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    workflow_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    agent_id: Mapped[str] = mapped_column(String(64), nullable=False)
    agent_name: Mapped[str] = mapped_column(String(120), nullable=False)
    step_key: Mapped[str] = mapped_column(String(64), nullable=False)
    progress_percentage: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    attempt_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    max_retries: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    input_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    output_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    errors_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    evidence_references_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)

    application: Mapped["UnderwritingApplication"] = relationship(back_populates="executions")


class AgentExecutionEvent(AuditMixin, Base):
    __tablename__ = "agent_execution_events"
    __table_args__ = (Index("idx_events_app_seq", "application_id", "sequence_no"),)

    sequence_no: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    execution_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("agent_executions.id", ondelete="SET NULL"), nullable=True
    )
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, default="AGENT_PROGRESS")
    agent_name: Mapped[str] = mapped_column(String(120), nullable=False)
    task: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    progress_percentage: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    payload_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)


class Document(AuditMixin, Base):
    __tablename__ = "documents"

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    document_type: Mapped[str] = mapped_column(String(48), nullable=False, default="ITR_PDF")
    assessment_year: Mapped[str | None] = mapped_column(String(32), nullable=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(80), nullable=False, default="application/pdf")
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    download_progress: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sha256_checksum: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    encrypted_content: Mapped[str | None] = mapped_column(Text, nullable=True)
    extraction_status: Mapped[str] = mapped_column(String(40), nullable=False, default="PENDING")
    source_provider: Mapped[str] = mapped_column(String(80), nullable=False, default="MockITDProvider")
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    application: Mapped["UnderwritingApplication"] = relationship(back_populates="documents")


class FinancialRecord(AuditMixin, Base):
    __tablename__ = "financial_records"

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    document_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)
    assessment_year: Mapped[str] = mapped_column(String(32), nullable=False)
    gross_total_income: Mapped[float] = mapped_column(Float, nullable=False)
    taxable_income: Mapped[float] = mapped_column(Float, nullable=False)
    total_deductions: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    filing_status: Mapped[str] = mapped_column(String(48), nullable=False, default="Filed")
    extraction_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.98)
    encrypted_payload: Mapped[str | None] = mapped_column(Text, nullable=True)
    indicators_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

    application: Mapped["UnderwritingApplication"] = relationship(back_populates="financial_records")


class MedicalRecord(AuditMixin, Base):
    __tablename__ = "medical_records"

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    abha_consent_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("customer_consents.id", ondelete="SET NULL"), nullable=True
    )
    provider_name: Mapped[str] = mapped_column(String(120), nullable=False, default="MockABHAProvider")
    record_date: Mapped[str] = mapped_column(String(32), nullable=False, default="2026-10-15")
    encrypted_payload: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    risk_flags_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)

    application: Mapped["UnderwritingApplication"] = relationship(back_populates="medical_records")


class QuestionnaireResponse(AuditMixin, Base):
    __tablename__ = "questionnaire_responses"

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    template_version: Mapped[str] = mapped_column(String(40), nullable=False, default="uw-q-v1.0.0")
    questions_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    answers_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    ai_followups_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    validation_errors_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    is_complete: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RiskAssessment(AuditMixin, Base):
    __tablename__ = "risk_assessments"

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    rule_version: Mapped[str] = mapped_column(String(40), nullable=False, default="uw-fin-v1.0.0")
    overall_risk_tier: Mapped[str] = mapped_column(String(48), nullable=False, default="MODERATE")
    risk_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    indicators_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    rule_evaluations_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    inconsistencies_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    missing_evidence_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    explanation_narrative: Mapped[str] = mapped_column(Text, nullable=False, default="")
    evidence_references_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)


class UnderwritingRecommendation(AuditMixin, Base):
    __tablename__ = "underwriting_recommendations"

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    risk_assessment_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("risk_assessments.id", ondelete="SET NULL"), nullable=True
    )
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.88)
    uncertainty_notes_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    supporting_evidence_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    unresolved_issues_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    recommended_actions_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    report_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    requires_human_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class HumanReviewDecision(AuditMixin, Base):
    __tablename__ = "human_review_decisions"

    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recommendation_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("underwriting_recommendations.id", ondelete="SET NULL"), nullable=True
    )
    reviewer_subject: Mapped[str] = mapped_column(String(120), nullable=False)
    reviewer_name: Mapped[str] = mapped_column(String(200), nullable=False)
    reviewer_role: Mapped[str] = mapped_column(String(48), nullable=False)
    decision: Mapped[str] = mapped_column(String(64), nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    conditions_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    counter_offer_sum_assured: Mapped[float | None] = mapped_column(Float, nullable=True)
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)


class AuditLog(AuditMixin, Base):
    __tablename__ = "audit_logs"

    application_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("underwriting_applications.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_subject: Mapped[str] = mapped_column(String(120), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(48), nullable=False)
    action: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    resource_type: Mapped[str] = mapped_column(String(80), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(80), nullable=False)
    outcome: Mapped[str] = mapped_column(String(40), nullable=False, default="SUCCESS")
    details_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
