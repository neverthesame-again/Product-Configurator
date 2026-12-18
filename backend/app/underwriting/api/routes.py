"""Thin FastAPI route controllers for Agentic AI Life Insurance Underwriting (/api/v1/*)."""
from __future__ import annotations

import asyncio
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ...services.bancs_service import fetch_customer_associated_policies
from ..agents.orchestrator import orchestrator_agent
from ..core.config import environment_mode
from ..events.broker import event_broker
from ..ml import MLDecisionResult, UnderwritingApplicantInput, get_underwriting_predictor
from ..models.database import get_db
from ..orchestration.graph import _medical_agent, _run_itr_pipeline
from ..schemas.contracts import (
    ApplicationCreateRequest,
    ConsentCreateRequest,
    ConsentRevokeRequest,
    DemoTokenRequest,
    DemoTokenResponse,
    HumanReviewRequest,
    QuestionnaireSubmitRequest,
    StartWorkflowRequest,
)
from ..security.auth import Principal, get_current_principal, issue_demo_token, require_roles
from ..services.underwriting_service import UnderwritingService

router = APIRouter(tags=["Agentic Underwriting v1"])


# ---------- Auth (Demo OIDC / OAuth 2.0 Token Issuer) ----------
@router.post("/auth/demo-token", response_model=DemoTokenResponse)
async def create_demo_token(req: DemoTokenRequest) -> DemoTokenResponse:
    token = issue_demo_token(subject=req.subject, name=req.name, email=req.email, role=req.role)
    return DemoTokenResponse(
        access_token=token,
        subject=req.subject,
        name=req.name,
        role=req.role,
        environment=environment_mode(),
    )


# ---------- Underwriting Journey ----------
@router.post("/underwriting/applications", status_code=status.HTTP_201_CREATED)
async def create_application(
    req: ApplicationCreateRequest,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if req.associated_policies is None:
        lookup_name = "Robin Brown" if req.demo_mode else req.customer_name
        lookup_dob = "1975-01-01" if req.demo_mode and not req.dob else req.dob
        bancs_res = await fetch_customer_associated_policies(
            full_name=lookup_name,
            dob_iso=lookup_dob,
        )
        req = req.model_copy(
            update={
                "dob": lookup_dob,
                "bancs_customer": req.bancs_customer or bancs_res.get("bancs_customer"),
                "associated_policies": bancs_res.get("associated_policies") or [],
            }
        )
    return UnderwritingService(db).create_or_get_application(req, principal)


@router.get("/underwriting/applications/{application_id}")
async def get_application(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).build_application_snapshot(application_id, principal)


@router.post("/underwriting/applications/{application_id}/start", status_code=status.HTTP_202_ACCEPTED)
async def start_workflow(
    application_id: str,
    req: StartWorkflowRequest = StartWorkflowRequest(),
    sync: bool = Query(default=False, description="Run synchronously (useful in deterministic tests)"),
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    if sync:
        result = await orchestrator_agent.execute_workflow(
            application_id,
            simulation_speed=req.simulation_speed,
            fault_mode=req.fault_mode,
        )
        return {"application_id": application_id, "started": True, "sync": True, "result": result}
    orchestrator_agent.launch_workflow_background(
        application_id,
        simulation_speed=req.simulation_speed,
        fault_mode=req.fault_mode,
    )
    return {"application_id": application_id, "started": True, "sync": False}


@router.post("/underwriting/applications/{application_id}/pause")
async def pause_workflow(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).pause_workflow(application_id, principal)


@router.post("/underwriting/applications/{application_id}/resume", status_code=status.HTTP_202_ACCEPTED)
async def resume_workflow(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).resume_workflow(application_id, principal)


@router.post("/underwriting/applications/{application_id}/reset")
async def reset_application(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).reset_application(application_id, principal)


@router.get("/underwriting/applications/{application_id}/status")
async def get_application_status(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).build_status(application_id, principal)


# ---------- Consent ----------
@router.post("/consents", status_code=status.HTTP_201_CREATED)
async def create_consent(
    req: ConsentCreateRequest,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).grant_consent(req, principal)


@router.get("/consents/{application_id}")
async def list_consents(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    consents = svc.repo.list_consents(application_id)
    return {"application_id": application_id, "consents": [svc._serialize_consent(c) for c in consents]}


@router.post("/consents/{consent_id}/revoke")
async def revoke_consent(
    consent_id: str,
    req: ConsentRevokeRequest = ConsentRevokeRequest(),
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).revoke_consent(consent_id, req.reason, principal)


# ---------- Income Tax ----------
@router.post("/income-tax/{application_id}/retrieve", status_code=status.HTTP_202_ACCEPTED)
async def retrieve_income_tax(
    application_id: str,
    req: StartWorkflowRequest = StartWorkflowRequest(),
    sync: bool = Query(default=False),
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    app, _ = svc._get_app_and_check_access(application_id, principal)
    if not svc.repo.get_active_consent(application_id, "ITR_ACCESS"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active, unexpired ITR_ACCESS customer consent is required before retrieving Income Tax records.",
        )
    state = {
        "application_id": app.id,
        "workflow_id": app.workflow_id,
        "simulation_speed": req.simulation_speed,
        "fault_mode": req.fault_mode,
    }
    if sync:
        res = await _run_itr_pipeline(state)
        return {"application_id": app.id, "result": res}
    asyncio.create_task(_run_itr_pipeline(state))
    return {"application_id": app.id, "started": True}


@router.get("/income-tax/{application_id}/documents")
async def list_itr_documents(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    docs = svc.repo.list_documents(application_id)
    return {"application_id": application_id, "documents": [svc._serialize_document(d) for d in docs]}


@router.get("/income-tax/{application_id}/summary")
async def get_itr_summary(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    years = [svc.repo.decode_financial_record(r) for r in svc.repo.list_financial_records(application_id)]
    indicators = years[0]["indicators"] if years and years[0].get("indicators") else None
    return {"application_id": application_id, "years": years, "indicators": indicators}


# ---------- Medical Records ----------
@router.post("/medical/{application_id}/retrieve", status_code=status.HTTP_202_ACCEPTED)
async def retrieve_medical_records(
    application_id: str,
    req: StartWorkflowRequest = StartWorkflowRequest(),
    sync: bool = Query(default=False),
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    app, _ = svc._get_app_and_check_access(application_id, principal)
    if not svc.repo.get_active_consent(application_id, "ABHA_MEDICAL"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active, unexpired ABHA_MEDICAL consent is required; ABHA ID alone does not authorize access.",
        )
    state = {"simulation_speed": req.simulation_speed, "fault_mode": req.fault_mode}
    if sync:
        res = await _medical_agent.run(application_id=app.id, workflow_id=app.workflow_id, state=state)
        return {"application_id": app.id, "result": res.model_dump()}
    asyncio.create_task(_medical_agent.run(application_id=app.id, workflow_id=app.workflow_id, state=state))
    return {"application_id": app.id, "started": True}


@router.get("/medical/{application_id}/summary")
async def get_medical_summary(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    med = svc.repo.decode_medical_record(svc.repo.get_medical_record(application_id))
    return {"application_id": application_id, "medical_summary": med}


# ---------- Questionnaire ----------
@router.get("/underwriting/{application_id}/questionnaire")
async def get_questionnaire(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    qr = svc.repo.get_questionnaire(application_id)
    if not qr:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Questionnaire not initialized yet")
    return {
        "application_id": application_id,
        "template_version": qr.template_version,
        "questions": qr.questions_json,
        "answers": qr.answers_json,
        "ai_followups": qr.ai_followups_json,
        "validation_errors": qr.validation_errors_json,
        "is_complete": qr.is_complete,
        "submitted_at": qr.submitted_at.isoformat() if qr.submitted_at else None,
    }


@router.post("/underwriting/{application_id}/questionnaire")
async def submit_questionnaire(
    application_id: str,
    req: QuestionnaireSubmitRequest,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).submit_questionnaire(application_id, req, principal)


# ---------- Agents ----------
@router.get("/agents/{application_id}/executions")
async def list_agent_executions(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    execs = svc.repo.list_executions(application_id)
    return {"application_id": application_id, "executions": [svc._serialize_execution(e) for e in execs]}


@router.get("/agents/executions/{execution_id}")
async def get_agent_execution(
    execution_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    ex = svc.repo.get_execution(execution_id)
    if not ex:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent execution not found")
    svc._get_app_and_check_access(ex.application_id, principal)
    return svc._serialize_execution(ex)


@router.post("/agents/executions/{execution_id}/retry", status_code=status.HTTP_202_ACCEPTED)
async def retry_agent_execution(
    execution_id: str,
    sync: bool = Query(default=False),
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    ex = svc.repo.get_execution(execution_id)
    if not ex:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent execution not found")
    svc._get_app_and_check_access(ex.application_id, principal)
    if sync:
        res = await orchestrator_agent.retry_execution(execution_id)
        return {"execution_id": execution_id, "retried": True, "result": res}
    asyncio.create_task(orchestrator_agent.retry_execution(execution_id))
    return {"execution_id": execution_id, "retried": True}


# ---------- Risk Assessment, Recommendation & Human Review ----------
@router.get("/underwriting/{application_id}/risk-assessment")
async def get_risk_assessment(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    ra = svc.repo.get_risk_assessment(application_id)
    return {"application_id": application_id, "risk_assessment": svc._serialize_risk(ra) if ra else None}


@router.get("/underwriting/{application_id}/recommendation")
async def get_recommendation(
    application_id: str,
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    svc = UnderwritingService(db)
    app, _ = svc._get_app_and_check_access(application_id, principal)
    rec = svc.repo.get_recommendation(application_id)
    ra = svc.repo.get_risk_assessment(application_id)
    fin_rows = [svc.repo.decode_financial_record(r) for r in svc.repo.list_financial_records(application_id)]
    indicators = fin_rows[0]["indicators"] if fin_rows and fin_rows[0].get("indicators") else None
    reviews = svc.repo.list_human_reviews(application_id)
    return {
        "application_id": application_id,
        "recommendation": svc._serialize_recommendation(rec, app=app, ra=ra, indicators=indicators) if rec else None,
        "human_reviews": [svc._serialize_human_review(h) for h in reviews],
    }


@router.post("/underwriting/{application_id}/human-review", status_code=status.HTTP_201_CREATED)
async def submit_human_review(
    application_id: str,
    req: HumanReviewRequest,
    principal: Principal = Depends(require_roles("underwriter", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return UnderwritingService(db).submit_human_review(application_id, req, principal)


# ---------- Real-Time Events (SSE) ----------
@router.get("/underwriting/{application_id}/events")
async def stream_underwriting_events(
    application_id: str,
    after: int = Query(default=0, ge=0),
    once: bool = Query(default=False),
    last_event_id: str | None = Header(default=None, alias="Last-Event-ID"),
    principal: Principal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    svc = UnderwritingService(db)
    svc._get_app_and_check_access(application_id, principal)
    cursor = after
    if last_event_id and last_event_id.isdigit():
        cursor = max(cursor, int(last_event_id))
    return StreamingResponse(
        event_broker.subscribe(application_id, after_seq=cursor, once=once),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ---------- ML Classification Model (Gradient-Boosted Decision Trees) ----------
class BatchPredictRequest(BaseModel):
    applications: list[UnderwritingApplicantInput] = Field(..., min_length=1, max_length=200)


@router.get("/underwriting/ml/model-info")
async def get_ml_model_info() -> dict[str, Any]:
    """Return GBDT underwriting classifier metadata, holdout metrics, confusion matrix & feature importances."""
    return get_underwriting_predictor().get_model_info()


@router.post("/underwriting/ml/predict", response_model=MLDecisionResult)
async def predict_underwriting_decision(payload: UnderwritingApplicantInput) -> MLDecisionResult:
    """Classify a customer's underwriting decision (STP_ACC, AUTO_LOAD, MAN_REF, AUTO_DEC) via trained GBDT."""
    return get_underwriting_predictor().predict(payload)


@router.post("/underwriting/ml/predict/batch")
async def predict_underwriting_batch(req: BatchPredictRequest) -> dict[str, Any]:
    """Batch-classify multiple customer underwriting proposals."""
    results = get_underwriting_predictor().predict_batch(req.applications)
    counts: dict[str, int] = {}
    for res in results:
        counts[res.decision] = counts.get(res.decision, 0) + 1
    return {
        "count": len(results),
        "decision_summary": counts,
        "predictions": [r.model_dump() for r in results],
    }
