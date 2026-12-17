"""End-to-end, API, LangGraph orchestration, consent, failure/retry, RBAC, and restart-recovery tests."""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.underwriting.models.database import init_db, reset_engine_cache


@pytest.fixture()
def uw_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_underwriting.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("AGENT_LATENCY", "off")
    reset_engine_cache()
    init_db()
    with TestClient(app) as client:
        yield client, db_file
    reset_engine_cache()


def _token(client: TestClient, role: str = "customer", subject: str = "cust-a") -> dict[str, str]:
    r = client.post(
        "/api/v1/auth/demo-token",
        json={"subject": subject, "name": f"Test {role}", "email": f"{subject}@demo.local", "role": role},
    )
    assert r.status_code == 200
    tok = r.json()["access_token"]
    return {"Authorization": f"Bearer {tok}"}


def test_e2e_complete_underwriting_journey_and_human_review(uw_client):
    client, db_file = uw_client
    cust_headers = _token(client, "customer", "cust-e2e")
    uw_headers = _token(client, "underwriter", "uw-lead")

    # 1. Create Master Demo Application -> matches screenshot initial state
    r_create = client.post("/api/v1/underwriting/applications", json={"demo_mode": True}, headers=cust_headers)
    assert r_create.status_code == 201
    snap = r_create.json()
    app_id = snap["id"]
    steps_by_key = {s["step_key"]: s["status"] for s in snap["steps"]}
    assert steps_by_key == {
        "basic_details_consents": "COMPLETED",
        "abha_medical_records": "IN_PROGRESS",
        "income_tax_records": "NOT_STARTED",
        "detailed_questionnaire": "NOT_STARTED",
        "risk_assessment": "NOT_STARTED",
        "underwriting_outcome": "NOT_STARTED",
    }

    # 2. Start LangGraph workflow synchronously -> runs 5-stage ABHA + 5-stage ITR pipeline and pauses at Questionnaire HITL
    r_start = client.post(
        f"/api/v1/underwriting/applications/{app_id}/start?sync=true",
        json={"simulation_speed": 4.0, "fault_mode": "none"},
        headers=cust_headers,
    )
    assert r_start.status_code == 202
    assert r_start.json()["result"]["halt_reason"] == "QUESTIONNAIRE_REQUIRED"

    # Verify both ABHA FHIR bundles (3) and ITR PDF documents (3) downloaded & verified
    r_docs = client.get(f"/api/v1/income-tax/{app_id}/documents", headers=cust_headers)
    all_docs = r_docs.json()["documents"]
    itr_docs = [d for d in all_docs if d["document_type"] == "ITR_PDF"]
    abha_docs = [d for d in all_docs if d["document_type"] == "ABHA_FHIR"]
    assert len(abha_docs) == 3
    assert len(itr_docs) == 3
    assert all(d["status"] == "DOWNLOADED" and d["sha256_checksum"] for d in itr_docs)

    r_sum = client.get(f"/api/v1/income-tax/{app_id}/summary", headers=cust_headers)
    assert len(r_sum.json()["years"]) == 3
    assert r_sum.json()["indicators"]["summary"]["indicative_hlv"] == 45_000_000.0
    assert r_sum.json()["indicators"]["summary"]["income_cagr_pct"] == 6.74

    # 3. Submit questionnaire -> completes Step 4, then run workflow to finish Risk & Recommendation
    r_q = client.post(
        f"/api/v1/underwriting/{app_id}/questionnaire",
        json={
            "answers": {
                "occupation_class": "Salaried - Corporate / IT / Finance",
                "tobacco_use": "No",
                "alcohol_consumption": "None",
                "hazardous_avocations": "No",
                "existing_life_cover_inr": 1000000,
                "family_history_cardiac_cancer": "No",
                "hospitalization_past_5y": "No",
            }
        },
        headers=cust_headers,
    )
    assert r_q.status_code == 200

    r_resume = client.post(
        f"/api/v1/underwriting/applications/{app_id}/start?sync=true",
        json={"simulation_speed": 4.0, "fault_mode": "none"},
        headers=cust_headers,
    )
    assert r_resume.status_code == 202
    assert r_resume.json()["result"]["halt_reason"] == "HUMAN_REVIEW_REQUIRED"

    r_risk = client.get(f"/api/v1/underwriting/{app_id}/risk-assessment", headers=cust_headers)
    assert r_risk.json()["risk_assessment"]["overall_risk_tier"] == "LOW"

    r_rec = client.get(f"/api/v1/underwriting/{app_id}/recommendation", headers=cust_headers)
    assert r_rec.json()["recommendation"]["category"] == "ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION"
    assert r_rec.json()["recommendation"]["requires_human_review"] is True

    # 4. Customer cannot submit Human Review (RBAC 403)
    r_forbid = client.post(
        f"/api/v1/underwriting/{app_id}/human-review",
        json={"decision": "APPROVE_FOR_ISSUE", "rationale": "Self approval attempt"},
        headers=cust_headers,
    )
    assert r_forbid.status_code == 403

    # 5. Authorized underwriter submits final decision
    r_hr = client.post(
        f"/api/v1/underwriting/{app_id}/human-review",
        json={"decision": "APPROVE_FOR_ISSUE", "rationale": "All synthetic evidence verified and approved."},
        headers=uw_headers,
    )
    assert r_hr.status_code == 201

    # 6. Simulate backend restart (dispose engine cache) & verify full workflow recovery + SSE replay
    reset_engine_cache()
    assert db_file.exists()
    r_after = client.get(f"/api/v1/underwriting/applications/{app_id}", headers=cust_headers)
    assert r_after.status_code == 200
    assert r_after.json()["status"] == "COMPLETED"
    assert r_after.json()["completed_steps"] == 6

    r_sse = client.get(f"/api/v1/underwriting/{app_id}/events?once=true&after=0", headers=cust_headers)
    assert r_sse.status_code == 200
    assert "event: WORKFLOW_COMPLETED" in r_sse.text


def test_missing_or_revoked_consent_blocks_downstream_retrieval(uw_client):
    client, _ = uw_client
    headers = _token(client, "customer", "cust-consent")
    snap = client.post("/api/v1/underwriting/applications", json={"demo_mode": True}, headers=headers).json()
    app_id = snap["id"]

    itr_consent = next(c for c in snap["consents"] if c["consent_type"] == "ITR_ACCESS")
    abha_consent = next(c for c in snap["consents"] if c["consent_type"] == "ABHA_MEDICAL")

    # Revoke both consents
    assert client.post(f"/api/v1/consents/{itr_consent['id']}/revoke", json={"reason": "Withdrawn"}, headers=headers).status_code == 200
    assert client.post(f"/api/v1/consents/{abha_consent['id']}/revoke", json={"reason": "Withdrawn"}, headers=headers).status_code == 200

    # Direct retrieval endpoints must block with 403
    assert client.post(f"/api/v1/income-tax/{app_id}/retrieve?sync=true", json={}, headers=headers).status_code == 403
    assert client.post(f"/api/v1/medical/{app_id}/retrieve?sync=true", json={}, headers=headers).status_code == 403

    # LangGraph ConsentManagementAgent must halt with CONSENT_REQUIRED
    r_start = client.post(f"/api/v1/underwriting/applications/{app_id}/start?sync=true", json={}, headers=headers)
    assert r_start.json()["result"]["halt_reason"] == "CONSENT_REQUIRED"


def test_failed_itr_retrieval_retry_and_incomplete_documents(uw_client):
    client, _ = uw_client
    headers = _token(client, "customer", "cust-retry")
    snap = client.post("/api/v1/underwriting/applications", json={"demo_mode": True}, headers=headers).json()
    app_id = snap["id"]

    # Inject ITD timeout -> fails after bounded automatic retries
    r_fail = client.post(
        f"/api/v1/underwriting/applications/{app_id}/start?sync=true",
        json={"simulation_speed": 4.0, "fault_mode": "itd_timeout"},
        headers=headers,
    )
    assert r_fail.status_code == 202
    assert r_fail.json()["result"]["halted"] is True

    execs = client.get(f"/api/v1/agents/{app_id}/executions", headers=headers).json()["executions"]
    failed = next(e for e in execs if e["agent_name"] == "IncomeTaxRetrievalAgent" and e["status"] == "FAILED")

    # Manual retry recovers cleanly
    r_retry = client.post(f"/api/v1/agents/executions/{failed['execution_id']}/retry?sync=true", headers=headers)
    assert r_retry.status_code == 202
    assert r_retry.json()["result"]["status"] == "COMPLETED"

    # Test missing document scenario on a fresh application
    snap2 = client.post(
        "/api/v1/underwriting/applications",
        json={"quote_id": "Q-MISSING-DOC", "customer_name": "Priya Nair", "age": 38, "requested_sum_assured": 10000000, "annual_premium": 30000},
        headers=headers,
    ).json()
    app2_id = snap2["id"]
    client.post(
        f"/api/v1/underwriting/applications/{app2_id}/start?sync=true",
        json={"simulation_speed": 4.0, "fault_mode": "missing_document"},
        headers=headers,
    )
    docs2 = [d for d in client.get(f"/api/v1/income-tax/{app2_id}/documents", headers=headers).json()["documents"] if d["document_type"] == "ITR_PDF"]
    assert len(docs2) == 2


def test_partial_download_auto_recovers_on_retry(uw_client):
    client, _ = uw_client
    headers = _token(client, "customer", "cust-partial")
    snap = client.post("/api/v1/underwriting/applications", json={"demo_mode": True}, headers=headers).json()
    app_id = snap["id"]

    r_start = client.post(
        f"/api/v1/underwriting/applications/{app_id}/start?sync=true",
        json={"simulation_speed": 4.0, "fault_mode": "partial_download"},
        headers=headers,
    )
    assert r_start.status_code == 202
    # Auto-retried and proceeded to Questionnaire gate
    assert r_start.json()["result"]["halt_reason"] == "QUESTIONNAIRE_REQUIRED"


def test_authentication_and_customer_isolation(uw_client):
    client, _ = uw_client
    # Unauthenticated request rejected with 401
    assert client.post("/api/v1/underwriting/applications", json={"demo_mode": True}).status_code == 401

    cust_a = _token(client, "customer", "customer-alice")
    cust_b = _token(client, "customer", "customer-bob")
    uw = _token(client, "underwriter", "uw-reviewer")

    app_id = client.post("/api/v1/underwriting/applications", json={"demo_mode": True}, headers=cust_a).json()["id"]

    # Customer B cannot access Customer A's application or SSE stream
    assert client.get(f"/api/v1/underwriting/applications/{app_id}", headers=cust_b).status_code == 403
    assert client.get(f"/api/v1/underwriting/{app_id}/events?once=true", headers=cust_b).status_code == 403

    # Underwriter CAN inspect Customer A's application
    assert client.get(f"/api/v1/underwriting/applications/{app_id}", headers=uw).status_code == 200
