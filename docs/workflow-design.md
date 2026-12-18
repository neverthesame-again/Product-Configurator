# LangGraph Workflow & State Machine Design

## 1. Workflow Graph Topology

```
START
  │
  ▼
[validate_customer_details]
  │
  ▼
[validate_consents] ──(missing/revoked consent)──► INTERRUPT (REQUIRES_USER_ACTION)
  │
  ├──(parallel when both consents valid)──┐
  ▼                                       ▼
[retrieve_medical_records]       [retrieve_income_tax_records]
  │                                       │
  │                                       ▼
  │                              [extract_financial_data]
  │                                       │
  │                                       ▼
  │                              [analyse_financial_data]
  │                                       │
  └───────────────► [join_evidence] ◄─────┘
                          │
                          ▼
               [complete_questionnaire] ──(incomplete)──► INTERRUPT (REQUIRES_USER_ACTION)
                          │
                          ▼
              [perform_risk_assessment]
                          │
                          ▼
          [generate_recommendation_report]
                          │
                          ▼
             [human_underwriter_review] ──(awaiting sign-off)──► INTERRUPT (REQUIRES_USER_ACTION)
                          │
                          ▼
                         END
```

## 2. Parallel Execution & Join Semantics
- When both `ABHA_MEDICAL` and `ITR_ACCESS` consents are granted and unexpired, the orchestrator dispatches `MedicalRecordsAgent` and the ITR pipeline (`IncomeTaxRetrievalAgent` → `FinancialExtractionAgent` → `FinancialAnalysisAgent`) concurrently using `asyncio.gather` inside the LangGraph parallel retrieval/analysis phase (or runs only the permitted/uncompleted branch when resuming from a specific step, such as the Master Demo where Medical Records is already completed and Income Tax Records is in progress).
- Individual branch failures mark only the failing journey step and execution as `FAILED`, enabling targeted retry via `POST /api/v1/agents/executions/{execution_id}/retry` without re-running completed branches.

## 3. Human-in-the-Loop (HITL) Interrupts & Resume
1. **Consent Gate:** If a mandatory consent is missing, expired, or revoked, the workflow transitions to `REQUIRES_USER_ACTION`, persists checkpoint state, and emits an `AGENT_ACTION_REQUIRED` SSE event. Granting consent (`POST /api/v1/consents`) enables immediate resume (`POST /api/v1/underwriting/applications/{id}/start` or `/resume`).
2. **Questionnaire Gate:** If mandatory questionnaire responses have not yet been submitted, `QuestionnaireAgent` pauses the workflow at Step 4 (`REQUIRES_USER_ACTION`). Submitting responses (`POST /api/v1/underwriting/{id}/questionnaire`) validates answers and resumes directly into Step 5 (`RiskAssessmentAgent`).
3. **Human Underwriter Review Gate:** After `UnderwritingRecommendationAgent` completes, Step 6 enters `REQUIRES_USER_ACTION` ("Awaiting Human Underwriter Sign-off"). Only an authenticated `underwriter` or `admin` submitting `POST /api/v1/underwriting/{id}/human-review` transitions the workflow to `COMPLETED` / `END`.

## 4. Pause, Resume, Timeout, Retry & Restart Recovery
- **Pause/Resume:** Every agent checks `application.is_paused` between work units (e.g., between ITR file downloads or stages). Pausing saves the exact work-unit cursor in DB; resuming continues from that cursor.
- **Retry Policy:** Retryable errors (`ProviderTimeoutError`, `PartialDownloadError`, `TransientServiceError`) automatically retry up to `max_retries=2` with bounded backoff (`0.25s * attempt / speed`), logging each retry attempt as an SSE event. Exhausted retries persist `status=FAILED` and allow manual retry via API.
- **Timeouts:** Each agent invocation runs under `asyncio.wait_for(..., timeout=node_timeout_seconds)`.
- **Restart Recovery:** Because `workflow_state`, `underwriting_journey_steps`, `agent_executions`, `agent_execution_events`, and `documents` are committed to PostgreSQL/SQLite at each stage boundary, restarting FastAPI loses zero state; clients reconnect to SSE with `Last-Event-ID` and receive any missed events plus the latest snapshot.
