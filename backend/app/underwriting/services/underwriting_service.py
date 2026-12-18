"""Business service coordinating repositories, consent checks, demo seeding, LangGraph orchestration, and human review."""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from ...services.bancs_service import summarize_policy_multiplicity
from ..agents.orchestrator import orchestrator_agent
from ..agents.questionnaire import build_ai_followups, validate_questionnaire_answers
from ..core.config import environment_mode
from ..events.broker import event_broker, serialize_event
from ..integrations.medical_provider import MockABHAProvider
from ..models.entities import Customer, UnderwritingApplication
from ..repositories.repo import UnderwritingRepository
from ..rules.financial_calculator import resolve_hlv_multiplier
from ..rules.risk_engine import load_questionnaire_template
from ..schemas.contracts import (
    ApplicationCreateRequest,
    ConsentCreateRequest,
    HumanReviewRequest,
    QuestionnaireSubmitRequest,
)
from ..security.auth import Principal, enforce_application_access

DEMO_QUOTE_ID = "DEMO-UW-001"


class UnderwritingService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = UnderwritingRepository(db)

    def _get_app_and_check_access(self, application_id: str, principal: Principal) -> tuple[UnderwritingApplication, Customer]:
        app = self.repo.get_application(application_id)
        if not app:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Application '{application_id}' not found")
        customer = self.repo.get_customer(app.customer_id)
        if not customer:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated customer not found")
        enforce_application_access(principal, customer.external_subject)
        return app, customer

    def _seed_initial_demo_state(self, app: UnderwritingApplication, customer: Customer, actor: str) -> None:
        """Seed the initial underwriting state after clicking Proceed from Quotation:
        - Step 1 Basic Details & Consents: COMPLETED (3 active consents)
        - Step 2 ABHA / ABDM Medical Records: IN_PROGRESS (queued for live 5-stage retrieval)
        - Step 3 Income Tax Records: NOT_STARTED (executes automatically right after ABHA)
        - Steps 4-6: NOT_STARTED
        """
        c_uw = self.repo.grant_consent(
            application_id=app.id,
            customer_id=customer.id,
            consent_type="UNDERWRITING_PROCESSING",
            scope="Life Insurance Underwriting & Risk Evaluation",
            purpose="Evaluate insurance proposal eligibility and compile advisory report",
            expires_in_days=30,
            created_by=actor,
        )
        self.repo.grant_consent(
            application_id=app.id,
            customer_id=customer.id,
            consent_type="ABHA_MEDICAL",
            scope="ABHA/ABDM Preventive & Clinical Health Records (Last 5 Years)",
            purpose="Medical underwriting clinical summary via consent-verified HIP gateway",
            expires_in_days=30,
            created_by=actor,
        )
        self.repo.grant_consent(
            application_id=app.id,
            customer_id=customer.id,
            consent_type="ITR_ACCESS",
            scope="Income Tax Department ITR-1/2/3 Returns (3 Assessment Years)",
            purpose="Verify multi-year income, HLV capacity, and premium affordability",
            expires_in_days=30,
            created_by=actor,
        )

        # Step 1: Completed
        self.repo.update_step(
            app.id,
            "basic_details_consents",
            status="COMPLETED",
            progress_percentage=100,
            summary={"customer_verified": True, "consents_active": 3, "artifact": c_uw.artifact_hash[:12]},
        )

        # Step 2: ABHA Medical Records In Progress (ready to execute live with 5-stage pipeline)
        self.repo.update_step(
            app.id,
            "abha_medical_records",
            status="IN_PROGRESS",
            progress_percentage=0,
            summary={"abha_stage": "ready"},
        )

        # Step 3: Income Tax Records Pending (executes live right after ABHA completes)
        self.repo.update_step(
            app.id,
            "income_tax_records",
            status="NOT_STARTED",
            progress_percentage=0,
            summary={"itd_stage": "ready", "itd_authorized": True},
        )

        # Pre-seed questionnaire template
        tpl = load_questionnaire_template()
        self.repo.save_questionnaire(
            application_id=app.id,
            template_version=tpl["template_version"],
            questions=tpl["questions"],
            answers={},
            ai_followups=build_ai_followups(app.requested_sum_assured, None),
            validation_errors=[],
            is_complete=False,
        )

        # Initial baseline events
        self.repo.append_event(
            application_id=app.id,
            execution_id=None,
            event_type="AGENT_PROGRESS",
            agent_name="ConsentManagementAgent",
            task="Consents & Identity Verified",
            description="Verified applicant profile and active consents (Underwriting, ABHA Medical, ITR Access).",
            status="COMPLETED",
            progress_percentage=100,
            message="Active consents verified (ABHA Consent Active, ITR Access Authorised).",
            payload={"step_key": "basic_details_consents"},
        )
        self.repo.append_event(
            application_id=app.id,
            execution_id=None,
            event_type="AGENT_PROGRESS",
            agent_name="MedicalRecordsAgent",
            task="Ready to retrieve ABHA / ABDM Medical Records",
            description="ABHA consent verified. Click 'Start Underwriting' to initiate live ABDM HIP discovery, clinical record extraction, and Income Tax verification.",
            status="IN_PROGRESS",
            progress_percentage=0,
            message="Awaiting underwriting start — ABHA / ABDM Medical Records queued for live retrieval.",
            payload={"abha_stage": "ready", "step_key": "abha_medical_records"},
        )

        app.current_step = "abha_medical_records"
        app.status = "IN_PROGRESS"

    def create_or_get_application(self, req: ApplicationCreateRequest, principal: Principal) -> dict[str, Any]:
        quote_id = DEMO_QUOTE_ID if req.demo_mode and not req.quote_id else req.quote_id
        if quote_id:
            existing = self.repo.get_application_by_quote(quote_id)
            if existing:
                customer = self.repo.get_customer(existing.customer_id)
                if customer:
                    enforce_application_access(principal, customer.external_subject)
                wf_state = dict(existing.workflow_state or {})
                changed = False
                if req.demo_mode and customer and customer.full_name != "Robin Brown":
                    customer.full_name = "Robin Brown"
                    changed = True
                if req.associated_policies is not None and not wf_state.get("associated_policies"):
                    wf_state["associated_policies"] = req.associated_policies
                    changed = True
                if req.bancs_customer is not None and not wf_state.get("bancs_customer"):
                    wf_state["bancs_customer"] = req.bancs_customer
                    changed = True
                if req.dob and not wf_state.get("customer_dob"):
                    wf_state["customer_dob"] = req.dob
                    changed = True
                if changed:
                    existing.workflow_state = wf_state
                    self.db.commit()
                return self.build_application_snapshot(existing.id, principal)

        age = 40 if req.demo_mode else req.age
        requested_sa = 20_000_000.0 if req.demo_mode else req.requested_sum_assured
        annual_premium = 42_000.0 if req.demo_mode else req.annual_premium
        declared_income = 1_800_000.0 if req.demo_mode else req.declared_annual_income
        hlv_mult = 25.0 if req.demo_mode else resolve_hlv_multiplier(age, req.hlv_multiplier)

        customer = self.repo.create_customer(
            external_subject=principal.subject,
            full_name="Robin Brown" if req.demo_mode else req.customer_name,
            age=age,
            gender=req.gender,
            masked_pan=req.masked_pan,
            masked_aadhaar=req.masked_aadhaar,
            abha_address=req.abha_address,
            email=principal.email or "demo@meridianlife.local",
            created_by=principal.subject,
        )
        app = self.repo.create_application(
            customer=customer,
            quote_id=quote_id,
            product_name=req.product_name,
            requested_sum_assured=requested_sa,
            annual_premium=annual_premium,
            declared_annual_income=declared_income,
            hlv_multiplier=hlv_mult,
            is_demo=True,
            created_by=principal.subject,
        )
        app.workflow_state = {
            **(app.workflow_state or {}),
            "customer_dob": req.dob,
            "bancs_customer": req.bancs_customer,
            "associated_policies": req.associated_policies or [],
        }

        # Seed initial demo state so both the Master Demo and Proceed-from-Illustrations start smoothly with active demo consents & ABHA verified
        self._seed_initial_demo_state(app, customer, actor=principal.subject)
        self.repo.log_audit(
            actor_subject=principal.subject,
            actor_role=principal.role,
            action="APPLICATION_CREATED",
            resource_type="underwriting_application",
            resource_id=app.id,
            application_id=app.id,
            details={"quote_id": quote_id, "demo_mode": req.demo_mode, "requested_sum_assured": requested_sa},
        )
        self.db.commit()
        return self.build_application_snapshot(app.id, principal)

    def reset_application(self, application_id: str, principal: Principal) -> dict[str, Any]:
        app, customer = self._get_app_and_check_access(application_id, principal)
        # Clear runtime records and re-seed initial screenshot state cleanly
        from ..models.entities import (
            AgentExecution,
            AgentExecutionEvent,
            CustomerConsent,
            Document,
            FinancialRecord,
            HumanReviewDecision,
            MedicalRecord,
            QuestionnaireResponse,
            RiskAssessment,
            UnderwritingRecommendation,
        )

        for model in (
            HumanReviewDecision,
            UnderwritingRecommendation,
            RiskAssessment,
            QuestionnaireResponse,
            FinancialRecord,
            MedicalRecord,
            Document,
            AgentExecutionEvent,
            AgentExecution,
            CustomerConsent,
        ):
            self.db.query(model).filter(model.application_id == app.id).delete()

        for step in self.repo.list_steps(app.id):
            step.status = "NOT_STARTED"
            step.progress_percentage = 0
            step.started_at = None
            step.completed_at = None
            step.summary_json = {}
            step.error_message = None

        preserved_bancs = {
            k: v
            for k, v in (app.workflow_state or {}).items()
            if k in {"customer_dob", "bancs_customer", "associated_policies"}
        }
        app.is_paused = False
        app.fault_mode = "none"
        app.workflow_state = preserved_bancs
        self.db.flush()

        self._seed_initial_demo_state(app, customer, actor=principal.subject)
        self.repo.log_audit(
            actor_subject=principal.subject,
            actor_role=principal.role,
            action="APPLICATION_RESET",
            resource_type="underwriting_application",
            resource_id=app.id,
            application_id=app.id,
        )
        self.db.commit()
        return self.build_application_snapshot(app.id, principal)

    def grant_consent(self, req: ConsentCreateRequest, principal: Principal) -> dict[str, Any]:
        app, customer = self._get_app_and_check_access(req.application_id, principal)
        consent = self.repo.grant_consent(
            application_id=app.id,
            customer_id=customer.id,
            consent_type=req.consent_type,
            scope=req.scope,
            purpose=req.purpose,
            expires_in_days=req.expires_in_days,
            created_by=principal.subject,
        )
        self.repo.log_audit(
            actor_subject=principal.subject,
            actor_role=principal.role,
            action="CONSENT_GRANTED",
            resource_type="customer_consent",
            resource_id=consent.id,
            application_id=app.id,
            details={"consent_type": consent.consent_type, "scope": consent.scope},
        )
        # Re-evaluate step 1 status if all 3 consents are now valid
        all_ok = all(
            bool(self.repo.get_active_consent(app.id, c))
            for c in ("UNDERWRITING_PROCESSING", "ABHA_MEDICAL", "ITR_ACCESS")
        )
        if all_ok:
            self.repo.update_step(app.id, "basic_details_consents", status="COMPLETED", progress_percentage=100)
        self.db.commit()
        event_broker.publish(
            application_id=app.id,
            event_type="CONSENT_UPDATED",
            agent_name="ConsentManagementAgent",
            task=f"Consent granted: {consent.consent_type}",
            status="COMPLETED",
            progress_percentage=100,
            message=f"Customer granted {consent.consent_type} consent (expires {consent.expires_at.date().isoformat() if consent.expires_at else ''})",
            data={"consent_id": consent.id, "consent_type": consent.consent_type, "status": consent.status},
        )
        return self._serialize_consent(consent)

    def revoke_consent(self, consent_id: str, reason: str, principal: Principal) -> dict[str, Any]:
        consent = self.repo.get_consent(consent_id)
        if not consent:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consent not found")
        app, _ = self._get_app_and_check_access(consent.application_id, principal)
        revoked = self.repo.revoke_consent(consent_id, reason, actor=principal.subject)
        if not revoked:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consent not found")
        self.repo.update_step(
            app.id,
            "basic_details_consents",
            status="REQUIRES_USER_ACTION",
            progress_percentage=65,
            error_message=f"{revoked.consent_type} consent was revoked by customer.",
        )
        self.db.commit()
        event_broker.publish(
            application_id=app.id,
            event_type="CONSENT_REVOKED",
            agent_name="ConsentManagementAgent",
            task=f"Consent revoked: {revoked.consent_type}",
            status="REQUIRES_USER_ACTION",
            progress_percentage=0,
            message=f"Customer revoked {revoked.consent_type} consent — downstream retrieval blocked.",
            data={"consent_id": revoked.id, "consent_type": revoked.consent_type, "status": "REVOKED"},
        )
        return self._serialize_consent(revoked)

    def submit_questionnaire(
        self, application_id: str, req: QuestionnaireSubmitRequest, principal: Principal
    ) -> dict[str, Any]:
        app, _ = self._get_app_and_check_access(application_id, principal)
        tpl = load_questionnaire_template()
        questions = tpl["questions"]
        errors = validate_questionnaire_answers(questions, req.answers)
        med = self.repo.decode_medical_record(self.repo.get_medical_record(app.id))
        followups = build_ai_followups(app.requested_sum_assured, med)
        is_complete = len(errors) == 0

        qr = self.repo.save_questionnaire(
            application_id=app.id,
            template_version=tpl["template_version"],
            questions=questions,
            answers=req.answers,
            ai_followups=followups,
            validation_errors=errors,
            is_complete=is_complete,
        )
        if not is_complete:
            self.db.commit()
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"message": "Mandatory questionnaire answers missing or invalid", "errors": errors},
            )

        self.repo.update_step(
            app.id,
            "detailed_questionnaire",
            status="COMPLETED",
            progress_percentage=100,
            summary={"template_version": tpl["template_version"], "answered_count": len(req.answers)},
        )
        self.repo.log_audit(
            actor_subject=principal.subject,
            actor_role=principal.role,
            action="QUESTIONNAIRE_SUBMITTED",
            resource_type="questionnaire_response",
            resource_id=qr.id,
            application_id=app.id,
        )
        self.db.commit()

        event_broker.publish(
            application_id=app.id,
            event_type="AGENT_PROGRESS",
            agent_name="QuestionnaireAgent",
            task="Questionnaire submitted & validated",
            status="COMPLETED",
            progress_percentage=100,
            message="Customer completed all mandatory underwriting questions; resuming agentic Risk Assessment.",
            data={"step_key": "detailed_questionnaire"},
        )
        # Automatically resume LangGraph workflow into Risk Assessment -> Recommendation
        orchestrator_agent.launch_workflow_background(app.id, simulation_speed=app.simulation_speed, fault_mode="none")
        return {
            "id": qr.id,
            "template_version": qr.template_version,
            "is_complete": qr.is_complete,
            "answers": qr.answers_json,
            "ai_followups": qr.ai_followups_json,
            "submitted_at": qr.submitted_at.isoformat() if qr.submitted_at else None,
        }

    def submit_human_review(
        self, application_id: str, req: HumanReviewRequest, principal: Principal
    ) -> dict[str, Any]:
        if principal.role not in {"underwriter", "admin"}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Human underwriter review requires 'underwriter' or 'admin' role.",
            )
        app, _ = self._get_app_and_check_access(application_id, principal)
        rec = self.repo.get_recommendation(app.id)
        if not rec:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Cannot submit human review before UnderwritingRecommendationAgent completes.",
            )
        hr = self.repo.save_human_review(
            application_id=app.id,
            recommendation_id=rec.id,
            reviewer_subject=principal.subject,
            reviewer_name=principal.name,
            reviewer_role=principal.role,
            decision=req.decision,
            rationale=req.rationale,
            conditions=req.conditions,
            counter_offer_sum_assured=req.counter_offer_sum_assured,
        )
        rec.status = "REVIEWED"
        app.status = "COMPLETED"
        app.current_step = "underwriting_outcome"
        self.repo.update_step(
            app.id,
            "underwriting_outcome",
            status="COMPLETED",
            progress_percentage=100,
            summary={"human_decision": req.decision, "reviewer": principal.name},
        )
        self.repo.log_audit(
            actor_subject=principal.subject,
            actor_role=principal.role,
            action="HUMAN_UNDERWRITER_DECISION",
            resource_type="human_review_decision",
            resource_id=hr.id,
            application_id=app.id,
            details={"decision": req.decision, "counter_offer_sum_assured": req.counter_offer_sum_assured},
        )
        self.db.commit()

        event_broker.publish(
            application_id=app.id,
            event_type="WORKFLOW_COMPLETED",
            agent_name="HumanUnderwriter",
            task="Human underwriter decision recorded",
            status="COMPLETED",
            progress_percentage=100,
            message=f"Authorized underwriter {principal.name} recorded final decision: {req.decision}",
            data={"decision": req.decision, "review_id": hr.id},
        )
        return self._serialize_human_review(hr)

    def pause_workflow(self, application_id: str, principal: Principal) -> dict[str, Any]:
        app, _ = self._get_app_and_check_access(application_id, principal)
        app.is_paused = True
        app.status = "PAUSED"
        self.db.commit()
        return {"application_id": app.id, "is_paused": True, "status": app.status}

    def resume_workflow(self, application_id: str, principal: Principal) -> dict[str, Any]:
        app, _ = self._get_app_and_check_access(application_id, principal)
        app.is_paused = False
        app.status = "IN_PROGRESS"
        self.db.commit()
        orchestrator_agent.launch_workflow_background(app.id, simulation_speed=app.simulation_speed, fault_mode=app.fault_mode)
        return {"application_id": app.id, "is_paused": False, "status": "IN_PROGRESS"}

    # ---------- Read / Snapshot Builders ----------
    def build_status(self, application_id: str, principal: Principal) -> dict[str, Any]:
        app, _ = self._get_app_and_check_access(application_id, principal)
        steps = self.repo.list_steps(app.id)
        completed = sum(1 for s in steps if s.status == "COMPLETED")
        overall_pct = int(round(sum(s.progress_percentage for s in steps) / max(len(steps), 1)))
        return {
            "application_id": app.id,
            "application_number": app.application_number,
            "status": app.status,
            "is_paused": app.is_paused,
            "is_running": orchestrator_agent.is_running(app.id),
            "current_step": app.current_step,
            "simulation_speed": app.simulation_speed,
            "fault_mode": app.fault_mode,
            "completed_steps": completed,
            "total_steps": len(steps),
            "overall_progress_percentage": overall_pct,
            "steps": [self._serialize_step(s) for s in steps],
        }

    def build_application_snapshot(self, application_id: str, principal: Principal) -> dict[str, Any]:
        app, customer = self._get_app_and_check_access(application_id, principal)
        steps = self.repo.list_steps(app.id)
        consents = self.repo.list_consents(app.id)
        docs = self.repo.list_documents(app.id)
        fin_rows = [self.repo.decode_financial_record(r) for r in self.repo.list_financial_records(app.id)]
        indicators = fin_rows[0]["indicators"] if fin_rows and fin_rows[0].get("indicators") else None
        med = self.repo.decode_medical_record(self.repo.get_medical_record(app.id))
        qr = self.repo.get_questionnaire(app.id)
        ra = self.repo.get_risk_assessment(app.id)
        rec = self.repo.get_recommendation(app.id)
        reviews = self.repo.list_human_reviews(app.id)
        execs = self.repo.list_executions(app.id)
        events = [serialize_event(e) for e in self.repo.list_events(app.id)]

        completed = sum(1 for s in steps if s.status == "COMPLETED")
        overall_pct = int(round(sum(s.progress_percentage for s in steps) / max(len(steps), 1)))
        wf_state = app.workflow_state or {}
        associated_policies = list(wf_state.get("associated_policies") or [])
        bancs_customer = wf_state.get("bancs_customer")
        policy_multiplicity = summarize_policy_multiplicity(associated_policies)

        return {
            "environment": environment_mode(),
            "synthetic_data_notice": "Automated Straight-Through Underwriting powered by ABHA & ITR verification.",
            "id": app.id,
            "application_number": app.application_number,
            "quote_id": app.quote_id,
            "workflow_id": app.workflow_id,
            "correlation_id": app.correlation_id,
            "status": app.status,
            "is_paused": app.is_paused,
            "is_running": orchestrator_agent.is_running(app.id),
            "is_demo": app.is_demo,
            "simulation_speed": app.simulation_speed,
            "fault_mode": app.fault_mode,
            "current_step": app.current_step,
            "product_name": app.product_name,
            "requested_sum_assured": app.requested_sum_assured,
            "annual_premium": app.annual_premium,
            "declared_annual_income": app.declared_annual_income,
            "hlv_multiplier": app.hlv_multiplier,
            "completed_steps": completed,
            "total_steps": len(steps),
            "overall_progress_percentage": overall_pct,
            "customer": {
                "id": customer.id,
                "full_name": customer.full_name,
                "age": customer.age,
                "gender": customer.gender,
                "masked_pan": customer.masked_pan,
                "masked_aadhaar": customer.masked_aadhaar,
                "abha_address": customer.abha_address,
                "status": customer.status,
            },
            "bancs_customer": bancs_customer,
            "associated_policies": associated_policies,
            "policy_multiplicity": policy_multiplicity,
            "steps": [self._serialize_step(s) for s in steps],
            "consents": [self._serialize_consent(c) for c in consents],
            "documents": [self._serialize_document(d) for d in docs],
            "financial_summary": {
                "years": fin_rows,
                "indicators": indicators,
            },
            "medical_summary": med,
            "questionnaire": {
                "template_version": qr.template_version,
                "questions": qr.questions_json,
                "answers": qr.answers_json,
                "ai_followups": qr.ai_followups_json,
                "validation_errors": qr.validation_errors_json,
                "is_complete": qr.is_complete,
                "submitted_at": qr.submitted_at.isoformat() if qr.submitted_at else None,
            }
            if qr
            else None,
            "risk_assessment": self._serialize_risk(ra) if ra else None,
            "recommendation": self._serialize_recommendation(rec, app=app, ra=ra, indicators=indicators) if rec else None,
            "human_reviews": [self._serialize_human_review(h) for h in reviews],
            "executions": [self._serialize_execution(e) for e in execs],
            "events": events,
        }

    # ---------- Entity Serializers ----------
    @staticmethod
    def _serialize_step(s) -> dict[str, Any]:
        return {
            "id": s.id,
            "step_key": s.step_key,
            "step_order": s.step_order,
            "title": s.title,
            "status": s.status,
            "progress_percentage": s.progress_percentage,
            "started_at": s.started_at.isoformat() if s.started_at else None,
            "completed_at": s.completed_at.isoformat() if s.completed_at else None,
            "summary": s.summary_json or {},
            "error_message": s.error_message,
        }

    @staticmethod
    def _serialize_consent(c) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        exp = c.expires_at
        if exp and exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        is_active = c.status == "GRANTED" and (exp is None or exp > now)
        return {
            "id": c.id,
            "application_id": c.application_id,
            "consent_type": c.consent_type,
            "scope": c.scope,
            "purpose": c.purpose,
            "status": c.status,
            "is_active": is_active,
            "granted_at": c.granted_at.isoformat() if c.granted_at else None,
            "expires_at": c.expires_at.isoformat() if c.expires_at else None,
            "revoked_at": c.revoked_at.isoformat() if c.revoked_at else None,
            "revocation_reason": c.revocation_reason,
            "artifact_hash": c.artifact_hash,
        }

    @staticmethod
    def _serialize_document(d) -> dict[str, Any]:
        return {
            "id": d.id,
            "application_id": d.application_id,
            "document_type": d.document_type,
            "assessment_year": d.assessment_year,
            "file_name": d.file_name,
            "mime_type": d.mime_type,
            "size_bytes": d.size_bytes,
            "download_progress": d.download_progress,
            "sha256_checksum": d.sha256_checksum,
            "extraction_status": d.extraction_status,
            "source_provider": d.source_provider,
            "status": d.status,
            "error_message": d.error_message,
            "updated_at": d.updated_at.isoformat() if d.updated_at else None,
        }

    @staticmethod
    def _serialize_execution(e) -> dict[str, Any]:
        return {
            "execution_id": e.id,
            "workflow_id": e.workflow_id,
            "agent_id": e.agent_id,
            "agent_name": e.agent_name,
            "step_key": e.step_key,
            "status": e.status,
            "progress_percentage": e.progress_percentage,
            "attempt_number": e.attempt_number,
            "max_retries": e.max_retries,
            "started_at": e.started_at.isoformat() if e.started_at else None,
            "completed_at": e.completed_at.isoformat() if e.completed_at else None,
            "output": e.output_json or {},
            "errors": e.errors_json or [],
            "evidence_references": e.evidence_references_json or [],
            "correlation_id": e.correlation_id,
        }

    @staticmethod
    def _serialize_risk(ra) -> dict[str, Any]:
        return {
            "id": ra.id,
            "rule_version": ra.rule_version,
            "overall_risk_tier": ra.overall_risk_tier,
            "risk_score": ra.risk_score,
            "indicators": ra.indicators_json or [],
            "rule_evaluations": ra.rule_evaluations_json or [],
            "inconsistencies": ra.inconsistencies_json or [],
            "missing_evidence": ra.missing_evidence_json or [],
            "explanation_narrative": ra.explanation_narrative,
            "evidence_references": ra.evidence_references_json or [],
            "updated_at": ra.updated_at.isoformat() if ra.updated_at else None,
        }

    @staticmethod
    def _serialize_recommendation(
        rec,
        *,
        app=None,
        ra=None,
        indicators: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        rule_evals = (ra.rule_evaluations_json if ra else None) or []
        ml_rule = next((r for r in rule_evals if r.get("rule_id") == "ML-GBDT-01"), None)
        ml_decision = ml_rule.get("ml_decision") if ml_rule else None
        em_pct = int(ml_rule.get("predicted_extra_mortality_pct") or 0) if ml_rule else 0
        flat_extra = float(ml_rule.get("predicted_flat_extra_per_mille") or 0.0) if ml_rule else 0.0

        req_sa = float(app.requested_sum_assured) if app else 0.0
        base_prem = float(app.annual_premium) if app else 0.0
        fin_summary = (indicators or {}).get("summary") or {}
        indicative_hlv = float(fin_summary.get("indicative_hlv") or 0.0)

        decision_status = "APPROVED"
        approved_sa = req_sa
        approved_prem = base_prem
        counter_offer: dict[str, Any] | None = None

        if rec.category == "OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA" or ml_decision == "AUTO_DEC":
            decision_status = "DECLINED"
            approved_sa = 0.0
            approved_prem = 0.0
        elif (
            ml_decision in {"AUTO_LOAD", "MAN_REF"}
            or rec.category in {"REFER_TO_HUMAN_UNDERWRITER", "ADDITIONAL_INFORMATION_REQUIRED"}
            or em_pct > 0
            or flat_extra > 0
        ):
            decision_status = "APPROVED_WITH_COUNTER_OFFER"
            offered_sa = req_sa
            conditions: list[str] = []
            if indicative_hlv > 0 and req_sa > indicative_hlv:
                offered_sa = round(indicative_hlv / 100_000.0) * 100_000.0
                conditions.append(f"Sum Assured adjusted to maximum allowable HLV cap (INR {offered_sa:,.0f}).")
            loading_pct = em_pct if em_pct > 0 else (25 if ml_decision == "MAN_REF" else 0)
            scale = (offered_sa / req_sa) if req_sa > 0 else 1.0
            revised_prem = round(base_prem * scale * (1.0 + loading_pct / 100.0) + flat_extra * (offered_sa / 1000.0), 2)
            if loading_pct > 0:
                conditions.append(f"+{loading_pct}% Extra Mortality risk loading applied automatically by GBDT classifier.")
            if flat_extra > 0:
                conditions.append(f"INR {flat_extra:.1f} per mille occupational flat extra applied.")
            if not conditions:
                conditions.append("Risk-adjusted terms applied automatically based on verified financial & clinical profile.")
            approved_sa = offered_sa
            approved_prem = revised_prem
            counter_offer = {
                "required": True,
                "reason": (
                    f"GBDT Underwriting Classifier ({ml_decision or rec.category}) applied automated "
                    "risk-adjusted counter-offer terms — no manual review required."
                ),
                "requested_sum_assured": req_sa,
                "offered_sum_assured": offered_sa,
                "original_annual_premium": base_prem,
                "revised_annual_premium": revised_prem,
                "loading_pct": loading_pct,
                "conditions": conditions,
            }

        return {
            "id": rec.id,
            "category": rec.category,
            "ml_decision": ml_decision,
            "decision_status": decision_status,
            "approved_sum_assured": approved_sa if app else None,
            "approved_annual_premium": approved_prem if app else None,
            "counter_offer": counter_offer,
            "confidence_score": rec.confidence_score,
            "uncertainty_notes": rec.uncertainty_notes_json or [],
            "supporting_evidence": rec.supporting_evidence_json or [],
            "unresolved_issues": rec.unresolved_issues_json or [],
            "recommended_actions": rec.recommended_actions_json or [],
            "report_summary": rec.report_summary,
            "requires_human_review": False,
            "status": rec.status,
            "updated_at": rec.updated_at.isoformat() if rec.updated_at else None,
        }

    @staticmethod
    def _serialize_human_review(h) -> dict[str, Any]:
        return {
            "id": h.id,
            "reviewer_subject": h.reviewer_subject,
            "reviewer_name": h.reviewer_name,
            "reviewer_role": h.reviewer_role,
            "decision": h.decision,
            "rationale": h.rationale,
            "conditions": h.conditions_json or [],
            "counter_offer_sum_assured": h.counter_offer_sum_assured,
            "decided_at": h.decided_at.isoformat() if h.decided_at else None,
        }
