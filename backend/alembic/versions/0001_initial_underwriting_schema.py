"""Initial 14-table schema for Agentic AI Life Insurance Underwriting Application.

Revision ID: 0001_initial_underwriting
Revises: None
Create Date: 2026-12-17
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_underwriting"
down_revision = None
branch_labels = None
depends_on = None


def _audit_cols() -> list[sa.Column]:
    return [
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("status", sa.String(40), nullable=False, index=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.String(120), nullable=False),
        sa.Column("correlation_id", sa.String(64), nullable=False, index=True),
    ]


def upgrade() -> None:
    op.create_table(
        "customers",
        *_audit_cols(),
        sa.Column("external_subject", sa.String(120), nullable=False, index=True),
        sa.Column("full_name", sa.String(200), nullable=False),
        sa.Column("age", sa.Integer(), nullable=False),
        sa.Column("gender", sa.String(16), nullable=False),
        sa.Column("masked_pan", sa.String(32), nullable=False),
        sa.Column("masked_aadhaar", sa.String(32), nullable=False),
        sa.Column("abha_address", sa.String(120), nullable=False),
        sa.Column("email", sa.String(200), nullable=False),
    )

    op.create_table(
        "underwriting_applications",
        *_audit_cols(),
        sa.Column("application_number", sa.String(64), nullable=False, unique=True),
        sa.Column("quote_id", sa.String(64), nullable=True, unique=True),
        sa.Column("customer_id", sa.String(36), sa.ForeignKey("customers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_name", sa.String(160), nullable=False),
        sa.Column("requested_sum_assured", sa.Float(), nullable=False),
        sa.Column("annual_premium", sa.Float(), nullable=False),
        sa.Column("declared_annual_income", sa.Float(), nullable=True),
        sa.Column("hlv_multiplier", sa.Float(), nullable=False),
        sa.Column("current_step", sa.String(64), nullable=False),
        sa.Column("workflow_id", sa.String(64), nullable=False),
        sa.Column("workflow_state", sa.JSON(), nullable=False),
        sa.Column("is_paused", sa.Boolean(), nullable=False),
        sa.Column("simulation_speed", sa.Float(), nullable=False),
        sa.Column("fault_mode", sa.String(48), nullable=False),
        sa.Column("is_demo", sa.Boolean(), nullable=False),
    )

    op.create_table(
        "customer_consents",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("customer_id", sa.String(36), sa.ForeignKey("customers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("consent_type", sa.String(64), nullable=False),
        sa.Column("scope", sa.String(255), nullable=False),
        sa.Column("purpose", sa.String(255), nullable=False),
        sa.Column("granted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revocation_reason", sa.String(255), nullable=True),
        sa.Column("artifact_hash", sa.String(128), nullable=False),
    )
    op.create_index("idx_consents_app_type", "customer_consents", ["application_id", "consent_type"])

    op.create_table(
        "underwriting_journey_steps",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("step_key", sa.String(64), nullable=False),
        sa.Column("step_order", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("progress_percentage", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("summary_json", sa.JSON(), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
    )
    op.create_index("idx_steps_app_order", "underwriting_journey_steps", ["application_id", "step_order"])

    op.create_table(
        "agent_executions",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("workflow_id", sa.String(64), nullable=False),
        sa.Column("agent_id", sa.String(64), nullable=False),
        sa.Column("agent_name", sa.String(120), nullable=False),
        sa.Column("step_key", sa.String(64), nullable=False),
        sa.Column("progress_percentage", sa.Integer(), nullable=False),
        sa.Column("attempt_number", sa.Integer(), nullable=False),
        sa.Column("max_retries", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("input_json", sa.JSON(), nullable=False),
        sa.Column("output_json", sa.JSON(), nullable=False),
        sa.Column("errors_json", sa.JSON(), nullable=False),
        sa.Column("evidence_references_json", sa.JSON(), nullable=False),
    )
    op.create_index("idx_execs_app_agent", "agent_executions", ["application_id", "agent_name"])

    op.create_table(
        "agent_execution_events",
        *_audit_cols(),
        sa.Column("sequence_no", sa.Integer(), nullable=False),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("execution_id", sa.String(36), sa.ForeignKey("agent_executions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("agent_name", sa.String(120), nullable=False),
        sa.Column("task", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("progress_percentage", sa.Integer(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("payload_json", sa.JSON(), nullable=False),
    )
    op.create_index("idx_events_app_seq", "agent_execution_events", ["application_id", "sequence_no"])

    op.create_table(
        "documents",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("document_type", sa.String(48), nullable=False),
        sa.Column("assessment_year", sa.String(32), nullable=True),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("mime_type", sa.String(80), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("download_progress", sa.Integer(), nullable=False),
        sa.Column("sha256_checksum", sa.String(128), nullable=False),
        sa.Column("encrypted_content", sa.Text(), nullable=True),
        sa.Column("extraction_status", sa.String(40), nullable=False),
        sa.Column("source_provider", sa.String(80), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
    )

    op.create_table(
        "financial_records",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("document_id", sa.String(36), sa.ForeignKey("documents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("assessment_year", sa.String(32), nullable=False),
        sa.Column("gross_total_income", sa.Float(), nullable=False),
        sa.Column("taxable_income", sa.Float(), nullable=False),
        sa.Column("total_deductions", sa.Float(), nullable=False),
        sa.Column("filing_status", sa.String(48), nullable=False),
        sa.Column("extraction_confidence", sa.Float(), nullable=False),
        sa.Column("encrypted_payload", sa.Text(), nullable=True),
        sa.Column("indicators_json", sa.JSON(), nullable=False),
    )

    op.create_table(
        "medical_records",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("abha_consent_id", sa.String(36), sa.ForeignKey("customer_consents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("provider_name", sa.String(120), nullable=False),
        sa.Column("record_date", sa.String(32), nullable=False),
        sa.Column("encrypted_payload", sa.Text(), nullable=True),
        sa.Column("summary_text", sa.Text(), nullable=False),
        sa.Column("risk_flags_json", sa.JSON(), nullable=False),
    )

    op.create_table(
        "questionnaire_responses",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("template_version", sa.String(40), nullable=False),
        sa.Column("questions_json", sa.JSON(), nullable=False),
        sa.Column("answers_json", sa.JSON(), nullable=False),
        sa.Column("ai_followups_json", sa.JSON(), nullable=False),
        sa.Column("validation_errors_json", sa.JSON(), nullable=False),
        sa.Column("is_complete", sa.Boolean(), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "risk_assessments",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("rule_version", sa.String(40), nullable=False),
        sa.Column("overall_risk_tier", sa.String(48), nullable=False),
        sa.Column("risk_score", sa.Float(), nullable=False),
        sa.Column("indicators_json", sa.JSON(), nullable=False),
        sa.Column("rule_evaluations_json", sa.JSON(), nullable=False),
        sa.Column("inconsistencies_json", sa.JSON(), nullable=False),
        sa.Column("missing_evidence_json", sa.JSON(), nullable=False),
        sa.Column("explanation_narrative", sa.Text(), nullable=False),
        sa.Column("evidence_references_json", sa.JSON(), nullable=False),
    )

    op.create_table(
        "underwriting_recommendations",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("risk_assessment_id", sa.String(36), sa.ForeignKey("risk_assessments.id", ondelete="SET NULL"), nullable=True),
        sa.Column("category", sa.String(80), nullable=False),
        sa.Column("confidence_score", sa.Float(), nullable=False),
        sa.Column("uncertainty_notes_json", sa.JSON(), nullable=False),
        sa.Column("supporting_evidence_json", sa.JSON(), nullable=False),
        sa.Column("unresolved_issues_json", sa.JSON(), nullable=False),
        sa.Column("recommended_actions_json", sa.JSON(), nullable=False),
        sa.Column("report_summary", sa.Text(), nullable=False),
        sa.Column("requires_human_review", sa.Boolean(), nullable=False),
    )

    op.create_table(
        "human_review_decisions",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("recommendation_id", sa.String(36), sa.ForeignKey("underwriting_recommendations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reviewer_subject", sa.String(120), nullable=False),
        sa.Column("reviewer_name", sa.String(200), nullable=False),
        sa.Column("reviewer_role", sa.String(48), nullable=False),
        sa.Column("decision", sa.String(64), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("conditions_json", sa.JSON(), nullable=False),
        sa.Column("counter_offer_sum_assured", sa.Float(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "audit_logs",
        *_audit_cols(),
        sa.Column("application_id", sa.String(36), sa.ForeignKey("underwriting_applications.id", ondelete="SET NULL"), nullable=True),
        sa.Column("actor_subject", sa.String(120), nullable=False),
        sa.Column("actor_role", sa.String(48), nullable=False),
        sa.Column("action", sa.String(120), nullable=False),
        sa.Column("resource_type", sa.String(80), nullable=False),
        sa.Column("resource_id", sa.String(80), nullable=False),
        sa.Column("outcome", sa.String(40), nullable=False),
        sa.Column("details_json", sa.JSON(), nullable=False),
    )


def downgrade() -> None:
    for tbl in [
        "audit_logs",
        "human_review_decisions",
        "underwriting_recommendations",
        "risk_assessments",
        "questionnaire_responses",
        "medical_records",
        "financial_records",
        "documents",
        "agent_execution_events",
        "agent_executions",
        "underwriting_journey_steps",
        "customer_consents",
        "underwriting_applications",
        "customers",
    ]:
        op.drop_table(tbl)
