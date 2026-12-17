"""Repository layer abstracting all SQLAlchemy persistence operations across the 14 underwriting tables."""
from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.correlation import get_correlation_id
from ..core.encryption import decrypt_bytes, decrypt_json, encrypt_bytes, encrypt_json
from ..core.logging import redact_dict
from ..models.entities import (
    AgentExecution,
    AgentExecutionEvent,
    AuditLog,
    Customer,
    CustomerConsent,
    Document,
    FinancialRecord,
    HumanReviewDecision,
    MedicalRecord,
    QuestionnaireResponse,
    RiskAssessment,
    UnderwritingApplication,
    UnderwritingJourneyStep,
    UnderwritingRecommendation,
)

JOURNEY_STEP_DEFS: list[tuple[str, int, str]] = [
    ("basic_details_consents", 1, "Basic Details & Consents"),
    ("abha_medical_records", 2, "ABHA Medical Records"),
    ("income_tax_records", 3, "Income Tax Records"),
    ("detailed_questionnaire", 4, "Detailed Questionnaire"),
    ("risk_assessment", 5, "Risk Assessment (Agentic)"),
    ("underwriting_outcome", 6, "Underwriting Outcome"),
]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class UnderwritingRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    # ---------- Audit Logs ----------
    def log_audit(
        self,
        *,
        actor_subject: str,
        actor_role: str,
        action: str,
        resource_type: str,
        resource_id: str,
        application_id: str | None = None,
        outcome: str = "SUCCESS",
        details: dict[str, Any] | None = None,
    ) -> AuditLog:
        entry = AuditLog(
            application_id=application_id,
            actor_subject=actor_subject,
            actor_role=actor_role,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            outcome=outcome,
            details_json=redact_dict(details or {}),
            status=outcome,
            created_by=actor_subject,
            correlation_id=get_correlation_id(),
        )
        self.db.add(entry)
        self.db.flush()
        return entry

    # ---------- Customers & Applications ----------
    def create_customer(
        self,
        *,
        external_subject: str,
        full_name: str,
        age: int,
        gender: str = "M",
        masked_pan: str = "XXXXX4821K",
        masked_aadhaar: str = "XXXX XXXX 9012",
        abha_address: str = "aarav.mehta.demo@abdm",
        email: str = "aarav.mehta@demo.meridianlife.local",
        created_by: str = "system",
    ) -> Customer:
        cust = Customer(
            external_subject=external_subject,
            full_name=full_name,
            age=age,
            gender=gender,
            masked_pan=masked_pan,
            masked_aadhaar=masked_aadhaar,
            abha_address=abha_address,
            email=email,
            status="VERIFIED",
            created_by=created_by,
            correlation_id=get_correlation_id(),
        )
        self.db.add(cust)
        self.db.flush()
        return cust

    def get_application(self, application_id: str) -> UnderwritingApplication | None:
        return self.db.get(UnderwritingApplication, application_id)

    def get_application_by_quote(self, quote_id: str) -> UnderwritingApplication | None:
        stmt = select(UnderwritingApplication).where(UnderwritingApplication.quote_id == quote_id)
        return self.db.scalars(stmt).first()

    def get_customer(self, customer_id: str) -> Customer | None:
        return self.db.get(Customer, customer_id)

    def create_application(
        self,
        *,
        customer: Customer,
        quote_id: str | None,
        product_name: str,
        requested_sum_assured: float,
        annual_premium: float,
        declared_annual_income: float | None,
        hlv_multiplier: float,
        is_demo: bool,
        created_by: str,
    ) -> UnderwritingApplication:
        app_num = f"UW-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
        app = UnderwritingApplication(
            application_number=app_num,
            quote_id=quote_id,
            customer_id=customer.id,
            product_name=product_name,
            requested_sum_assured=requested_sum_assured,
            annual_premium=annual_premium,
            declared_annual_income=declared_annual_income,
            hlv_multiplier=hlv_multiplier,
            current_step="basic_details_consents",
            workflow_id=str(uuid.uuid4()),
            workflow_state={},
            is_paused=False,
            simulation_speed=1.0,
            fault_mode="none",
            is_demo=is_demo,
            status="CREATED",
            created_by=created_by,
            correlation_id=get_correlation_id(),
        )
        self.db.add(app)
        self.db.flush()

        for step_key, order, title in JOURNEY_STEP_DEFS:
            step = UnderwritingJourneyStep(
                application_id=app.id,
                step_key=step_key,
                step_order=order,
                title=title,
                status="NOT_STARTED",
                progress_percentage=0,
                summary_json={},
                created_by=created_by,
                correlation_id=get_correlation_id(),
            )
            self.db.add(step)
        self.db.flush()
        return app

    # ---------- Journey Steps ----------
    def list_steps(self, application_id: str) -> list[UnderwritingJourneyStep]:
        stmt = (
            select(UnderwritingJourneyStep)
            .where(UnderwritingJourneyStep.application_id == application_id)
            .order_by(UnderwritingJourneyStep.step_order.asc())
        )
        return list(self.db.scalars(stmt).all())

    def get_step(self, application_id: str, step_key: str) -> UnderwritingJourneyStep | None:
        stmt = select(UnderwritingJourneyStep).where(
            UnderwritingJourneyStep.application_id == application_id,
            UnderwritingJourneyStep.step_key == step_key,
        )
        return self.db.scalars(stmt).first()

    def update_step(
        self,
        application_id: str,
        step_key: str,
        *,
        status: str,
        progress_percentage: int | None = None,
        summary: dict[str, Any] | None = None,
        error_message: str | None = None,
    ) -> UnderwritingJourneyStep | None:
        step = self.get_step(application_id, step_key)
        if not step:
            return None
        step.status = status
        if progress_percentage is not None:
            step.progress_percentage = max(0, min(100, int(progress_percentage)))
        if status == "IN_PROGRESS" and step.started_at is None:
            step.started_at = _utcnow()
        if status == "COMPLETED":
            step.progress_percentage = 100
            step.completed_at = _utcnow()
            step.error_message = None
        if summary is not None:
            step.summary_json = {**(step.summary_json or {}), **summary}
        if error_message is not None:
            step.error_message = error_message
        step.updated_at = _utcnow()
        self.db.flush()
        return step

    # ---------- Consents ----------
    def list_consents(self, application_id: str) -> list[CustomerConsent]:
        stmt = (
            select(CustomerConsent)
            .where(CustomerConsent.application_id == application_id)
            .order_by(CustomerConsent.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_consent(self, consent_id: str) -> CustomerConsent | None:
        return self.db.get(CustomerConsent, consent_id)

    def grant_consent(
        self,
        *,
        application_id: str,
        customer_id: str,
        consent_type: str,
        scope: str,
        purpose: str,
        expires_in_days: int = 30,
        created_by: str = "customer",
    ) -> CustomerConsent:
        now = _utcnow()
        # Supersede any prior active consent of the same type for clean audit trail
        existing = self.db.scalars(
            select(CustomerConsent).where(
                CustomerConsent.application_id == application_id,
                CustomerConsent.consent_type == consent_type,
                CustomerConsent.status == "GRANTED",
            )
        ).all()
        for prev in existing:
            prev.status = "SUPERSEDED"
            prev.updated_at = now

        exp = now + timedelta(days=expires_in_days)
        artifact_hash = hashlib.sha256(
            f"{application_id}:{customer_id}:{consent_type}:{scope}:{now.isoformat()}".encode("utf-8")
        ).hexdigest()

        consent = CustomerConsent(
            application_id=application_id,
            customer_id=customer_id,
            consent_type=consent_type,
            scope=scope,
            purpose=purpose,
            granted_at=now,
            expires_at=exp,
            artifact_hash=artifact_hash,
            status="GRANTED",
            created_by=created_by,
            correlation_id=get_correlation_id(),
        )
        self.db.add(consent)
        self.db.flush()
        return consent

    def revoke_consent(self, consent_id: str, reason: str, actor: str) -> CustomerConsent | None:
        consent = self.get_consent(consent_id)
        if not consent:
            return None
        now = _utcnow()
        consent.status = "REVOKED"
        consent.revoked_at = now
        consent.revocation_reason = reason
        consent.updated_at = now
        self.db.flush()
        self.log_audit(
            actor_subject=actor,
            actor_role="customer",
            action="CONSENT_REVOKED",
            resource_type="customer_consent",
            resource_id=consent.id,
            application_id=consent.application_id,
            details={"consent_type": consent.consent_type, "reason": reason},
        )
        return consent

    def get_active_consent(self, application_id: str, consent_type: str) -> CustomerConsent | None:
        now = _utcnow()
        stmt = (
            select(CustomerConsent)
            .where(
                CustomerConsent.application_id == application_id,
                CustomerConsent.consent_type == consent_type,
                CustomerConsent.status == "GRANTED",
            )
            .order_by(CustomerConsent.granted_at.desc())
        )
        consent = self.db.scalars(stmt).first()
        if not consent:
            return None
        exp = _as_utc(consent.expires_at)
        if exp and exp < now:
            consent.status = "EXPIRED"
            self.db.flush()
            return None
        return consent

    # ---------- Agent Executions & Events ----------
    def create_execution(
        self,
        *,
        application_id: str,
        workflow_id: str,
        agent_id: str,
        agent_name: str,
        step_key: str,
        input_data: dict[str, Any] | None = None,
        attempt_number: int = 1,
        max_retries: int = 2,
        created_by: str = "orchestrator",
    ) -> AgentExecution:
        ex = AgentExecution(
            application_id=application_id,
            workflow_id=workflow_id,
            agent_id=agent_id,
            agent_name=agent_name,
            step_key=step_key,
            status="IN_PROGRESS",
            progress_percentage=0,
            attempt_number=attempt_number,
            max_retries=max_retries,
            started_at=_utcnow(),
            input_json=redact_dict(input_data or {}),
            output_json={},
            errors_json=[],
            evidence_references_json=[],
            created_by=created_by,
            correlation_id=get_correlation_id(),
        )
        self.db.add(ex)
        self.db.flush()
        return ex

    def update_execution(
        self,
        execution_id: str,
        *,
        status: str,
        progress_percentage: int,
        output: dict[str, Any] | None = None,
        errors: list[str] | None = None,
        evidence_references: list[str] | None = None,
        completed: bool = False,
    ) -> AgentExecution | None:
        ex = self.db.get(AgentExecution, execution_id)
        if not ex:
            return None
        ex.status = status
        ex.progress_percentage = max(0, min(100, int(progress_percentage)))
        if output is not None:
            ex.output_json = redact_dict(output)
        if errors is not None:
            ex.errors_json = errors
        if evidence_references is not None:
            ex.evidence_references_json = evidence_references
        if completed:
            ex.completed_at = _utcnow()
        ex.updated_at = _utcnow()
        self.db.flush()
        return ex

    def get_execution(self, execution_id: str) -> AgentExecution | None:
        return self.db.get(AgentExecution, execution_id)

    def list_executions(self, application_id: str) -> list[AgentExecution]:
        stmt = (
            select(AgentExecution)
            .where(AgentExecution.application_id == application_id)
            .order_by(AgentExecution.created_at.asc())
        )
        return list(self.db.scalars(stmt).all())

    def append_event(
        self,
        *,
        application_id: str,
        execution_id: str | None,
        event_type: str,
        agent_name: str,
        task: str,
        description: str,
        status: str,
        progress_percentage: int,
        message: str,
        payload: dict[str, Any] | None = None,
    ) -> AgentExecutionEvent:
        max_seq = self.db.scalar(
            select(func.coalesce(func.max(AgentExecutionEvent.sequence_no), 0)).where(
                AgentExecutionEvent.application_id == application_id
            )
        )
        next_seq = int(max_seq or 0) + 1
        ev = AgentExecutionEvent(
            sequence_no=next_seq,
            application_id=application_id,
            execution_id=execution_id,
            event_type=event_type,
            agent_name=agent_name,
            task=task,
            description=description,
            status=status,
            progress_percentage=max(0, min(100, int(progress_percentage))),
            message=message,
            payload_json=redact_dict(payload or {}),
            created_by=agent_name,
            correlation_id=get_correlation_id(),
        )
        self.db.add(ev)
        self.db.flush()
        return ev

    def list_events(self, application_id: str, after_seq: int = 0) -> list[AgentExecutionEvent]:
        stmt = (
            select(AgentExecutionEvent)
            .where(
                AgentExecutionEvent.application_id == application_id,
                AgentExecutionEvent.sequence_no > after_seq,
            )
            .order_by(AgentExecutionEvent.sequence_no.asc())
        )
        return list(self.db.scalars(stmt).all())

    # ---------- Documents ----------
    def upsert_document(
        self,
        *,
        application_id: str,
        document_type: str,
        assessment_year: str | None,
        file_name: str,
        status: str,
        download_progress: int,
        size_bytes: int = 0,
        sha256_checksum: str = "",
        raw_bytes: bytes | None = None,
        extraction_status: str = "PENDING",
        source_provider: str = "MockITDProvider",
        error_message: str | None = None,
    ) -> Document:
        stmt = select(Document).where(
            Document.application_id == application_id,
            Document.file_name == file_name,
        )
        doc = self.db.scalars(stmt).first()
        if doc is None:
            doc = Document(
                application_id=application_id,
                document_type=document_type,
                assessment_year=assessment_year,
                file_name=file_name,
                mime_type="application/pdf",
                source_provider=source_provider,
                created_by="IncomeTaxRetrievalAgent",
                correlation_id=get_correlation_id(),
            )
            self.db.add(doc)

        doc.status = status
        doc.download_progress = max(0, min(100, int(download_progress)))
        doc.size_bytes = size_bytes or doc.size_bytes
        if sha256_checksum:
            doc.sha256_checksum = sha256_checksum
        if raw_bytes is not None:
            doc.encrypted_content = encrypt_bytes(raw_bytes)
        doc.extraction_status = extraction_status
        doc.error_message = error_message
        doc.updated_at = _utcnow()
        self.db.flush()
        return doc

    def list_documents(self, application_id: str) -> list[Document]:
        stmt = (
            select(Document)
            .where(Document.application_id == application_id)
            .order_by(Document.assessment_year.desc(), Document.file_name.asc())
        )
        return list(self.db.scalars(stmt).all())

    def get_document_bytes(self, doc: Document) -> bytes | None:
        return decrypt_bytes(doc.encrypted_content)

    # ---------- Financial Records ----------
    def save_financial_record(
        self,
        *,
        application_id: str,
        document_id: str | None,
        assessment_year: str,
        gross_total_income: float,
        taxable_income: float,
        total_deductions: float,
        filing_status: str,
        extraction_confidence: float,
        full_payload: dict[str, Any],
        indicators: dict[str, Any] | None = None,
    ) -> FinancialRecord:
        stmt = select(FinancialRecord).where(
            FinancialRecord.application_id == application_id,
            FinancialRecord.assessment_year == assessment_year,
        )
        rec = self.db.scalars(stmt).first()
        if rec is None:
            rec = FinancialRecord(
                application_id=application_id,
                document_id=document_id,
                assessment_year=assessment_year,
                created_by="FinancialExtractionAgent",
                correlation_id=get_correlation_id(),
            )
            self.db.add(rec)
        rec.document_id = document_id or rec.document_id
        rec.gross_total_income = gross_total_income
        rec.taxable_income = taxable_income
        rec.total_deductions = total_deductions
        rec.filing_status = filing_status
        rec.extraction_confidence = extraction_confidence
        rec.encrypted_payload = encrypt_json(full_payload)
        if indicators is not None:
            rec.indicators_json = indicators
        rec.status = "EXTRACTED"
        rec.updated_at = _utcnow()
        self.db.flush()
        return rec

    def list_financial_records(self, application_id: str) -> list[FinancialRecord]:
        stmt = (
            select(FinancialRecord)
            .where(FinancialRecord.application_id == application_id)
            .order_by(FinancialRecord.assessment_year.desc())
        )
        return list(self.db.scalars(stmt).all())

    def decode_financial_record(self, rec: FinancialRecord) -> dict[str, Any]:
        payload = decrypt_json(rec.encrypted_payload) or {}
        return {
            "id": rec.id,
            "document_id": rec.document_id,
            "assessment_year": rec.assessment_year,
            "gross_total_income": rec.gross_total_income,
            "taxable_income": rec.taxable_income,
            "total_deductions": rec.total_deductions,
            "filing_status": rec.filing_status,
            "extraction_confidence": rec.extraction_confidence,
            "income_sources": payload.get("income_sources", {}),
            "deductions_breakdown": payload.get("deductions_breakdown", {}),
            "financial_disclosures": payload.get("financial_disclosures", []),
            "source_reference": payload.get("source_reference", ""),
            "anomalies": payload.get("anomalies", []),
            "indicators": rec.indicators_json or {},
        }

    # ---------- Medical Records ----------
    def save_medical_record(
        self,
        *,
        application_id: str,
        abha_consent_id: str | None,
        provider_name: str,
        record_date: str,
        payload: dict[str, Any],
        summary_text: str,
        risk_flags: list[dict[str, Any]],
    ) -> MedicalRecord:
        stmt = select(MedicalRecord).where(MedicalRecord.application_id == application_id)
        rec = self.db.scalars(stmt).first()
        if rec is None:
            rec = MedicalRecord(
                application_id=application_id,
                created_by="MedicalRecordsAgent",
                correlation_id=get_correlation_id(),
            )
            self.db.add(rec)
        rec.abha_consent_id = abha_consent_id
        rec.provider_name = provider_name
        rec.record_date = record_date
        rec.encrypted_payload = encrypt_json(payload)
        rec.summary_text = summary_text
        rec.risk_flags_json = risk_flags
        rec.status = "VERIFIED"
        rec.updated_at = _utcnow()
        self.db.flush()
        return rec

    def get_medical_record(self, application_id: str) -> MedicalRecord | None:
        stmt = select(MedicalRecord).where(MedicalRecord.application_id == application_id)
        return self.db.scalars(stmt).first()

    def decode_medical_record(self, rec: MedicalRecord | None) -> dict[str, Any] | None:
        if not rec:
            return None
        payload = decrypt_json(rec.encrypted_payload) or {}
        return {
            "id": rec.id,
            "abha_consent_id": rec.abha_consent_id,
            "provider_name": rec.provider_name,
            "record_date": rec.record_date,
            "summary_text": rec.summary_text,
            "risk_flags": rec.risk_flags_json or [],
            **payload,
        }

    # ---------- Questionnaire ----------
    def save_questionnaire(
        self,
        *,
        application_id: str,
        template_version: str,
        questions: list[dict[str, Any]],
        answers: dict[str, Any],
        ai_followups: list[dict[str, Any]],
        validation_errors: list[str],
        is_complete: bool,
    ) -> QuestionnaireResponse:
        stmt = select(QuestionnaireResponse).where(QuestionnaireResponse.application_id == application_id)
        qr = self.db.scalars(stmt).first()
        if qr is None:
            qr = QuestionnaireResponse(
                application_id=application_id,
                created_by="QuestionnaireAgent",
                correlation_id=get_correlation_id(),
            )
            self.db.add(qr)
        qr.template_version = template_version
        qr.questions_json = questions
        qr.answers_json = answers
        qr.ai_followups_json = ai_followups
        qr.validation_errors_json = validation_errors
        qr.is_complete = is_complete
        qr.status = "COMPLETED" if is_complete else "REQUIRES_USER_ACTION"
        if is_complete:
            qr.submitted_at = _utcnow()
        qr.updated_at = _utcnow()
        self.db.flush()
        return qr

    def get_questionnaire(self, application_id: str) -> QuestionnaireResponse | None:
        stmt = select(QuestionnaireResponse).where(QuestionnaireResponse.application_id == application_id)
        return self.db.scalars(stmt).first()

    # ---------- Risk Assessment & Recommendations & Human Review ----------
    def save_risk_assessment(
        self,
        *,
        application_id: str,
        rule_version: str,
        overall_risk_tier: str,
        risk_score: float,
        indicators: list[dict[str, Any]],
        rule_evaluations: list[dict[str, Any]],
        inconsistencies: list[dict[str, Any]],
        missing_evidence: list[str],
        explanation_narrative: str,
        evidence_references: list[str],
    ) -> RiskAssessment:
        stmt = select(RiskAssessment).where(RiskAssessment.application_id == application_id)
        ra = self.db.scalars(stmt).first()
        if ra is None:
            ra = RiskAssessment(
                application_id=application_id,
                created_by="RiskAssessmentAgent",
                correlation_id=get_correlation_id(),
            )
            self.db.add(ra)
        ra.rule_version = rule_version
        ra.overall_risk_tier = overall_risk_tier
        ra.risk_score = risk_score
        ra.indicators_json = indicators
        ra.rule_evaluations_json = rule_evaluations
        ra.inconsistencies_json = inconsistencies
        ra.missing_evidence_json = missing_evidence
        ra.explanation_narrative = explanation_narrative
        ra.evidence_references_json = evidence_references
        ra.status = "COMPLETED"
        ra.updated_at = _utcnow()
        self.db.flush()
        return ra

    def get_risk_assessment(self, application_id: str) -> RiskAssessment | None:
        stmt = select(RiskAssessment).where(RiskAssessment.application_id == application_id)
        return self.db.scalars(stmt).first()

    def save_recommendation(
        self,
        *,
        application_id: str,
        risk_assessment_id: str | None,
        category: str,
        confidence_score: float,
        uncertainty_notes: list[str],
        supporting_evidence: list[dict[str, Any]],
        unresolved_issues: list[str],
        recommended_actions: list[str],
        report_summary: str,
        requires_human_review: bool = False,
        status: str = "COMPLETED",
    ) -> UnderwritingRecommendation:
        stmt = select(UnderwritingRecommendation).where(UnderwritingRecommendation.application_id == application_id)
        rec = self.db.scalars(stmt).first()
        if rec is None:
            rec = UnderwritingRecommendation(
                application_id=application_id,
                created_by="UnderwritingRecommendationAgent",
                correlation_id=get_correlation_id(),
            )
            self.db.add(rec)
        rec.risk_assessment_id = risk_assessment_id
        rec.category = category
        rec.confidence_score = confidence_score
        rec.uncertainty_notes_json = uncertainty_notes
        rec.supporting_evidence_json = supporting_evidence
        rec.unresolved_issues_json = unresolved_issues
        rec.recommended_actions_json = recommended_actions
        rec.report_summary = report_summary
        rec.requires_human_review = requires_human_review
        rec.status = status
        rec.updated_at = _utcnow()
        self.db.flush()
        return rec

    def get_recommendation(self, application_id: str) -> UnderwritingRecommendation | None:
        stmt = select(UnderwritingRecommendation).where(UnderwritingRecommendation.application_id == application_id)
        return self.db.scalars(stmt).first()

    def save_human_review(
        self,
        *,
        application_id: str,
        recommendation_id: str | None,
        reviewer_subject: str,
        reviewer_name: str,
        reviewer_role: str,
        decision: str,
        rationale: str,
        conditions: list[str],
        counter_offer_sum_assured: float | None,
    ) -> HumanReviewDecision:
        hr = HumanReviewDecision(
            application_id=application_id,
            recommendation_id=recommendation_id,
            reviewer_subject=reviewer_subject,
            reviewer_name=reviewer_name,
            reviewer_role=reviewer_role,
            decision=decision,
            rationale=rationale,
            conditions_json=conditions,
            counter_offer_sum_assured=counter_offer_sum_assured,
            decided_at=_utcnow(),
            status="DECIDED",
            created_by=reviewer_subject,
            correlation_id=get_correlation_id(),
        )
        self.db.add(hr)
        self.db.flush()
        return hr

    def list_human_reviews(self, application_id: str) -> list[HumanReviewDecision]:
        stmt = (
            select(HumanReviewDecision)
            .where(HumanReviewDecision.application_id == application_id)
            .order_by(HumanReviewDecision.decided_at.desc())
        )
        return list(self.db.scalars(stmt).all())
