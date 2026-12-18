# Requirements Specification — Agentic AI Life Insurance Underwriting Application

> **Environment Classification:** DEMO / Synthetic Data Only. All financial metrics and AI recommendations are indicative and require authorized human underwriter review before any policy action.

## 1. Purpose & Integration Context
The Agentic AI Life Insurance Underwriting Application extends the **AI-Powered Insurance Product Configurator** directly after the **Illustrations** step: once a quotation is generated on `/illustrations` and the user clicks **Proceed**, the application transitions to `/illustrations/:quoteId/proposal` (the Underwriting Workspace). A standalone demo entry route (`/illustrations/demo/proposal`) also loads the canonical Master Demo Scenario directly.

## 2. Functional Requirements

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| FR-01 | **6-Step Underwriting Journey Stepper** | Left panel displays: (1) Basic Details & Consents, (2) ABHA Medical Records, (3) Income Tax Records, (4) Detailed Questionnaire, (5) Risk Assessment (Agentic), (6) Underwriting Outcome. Supports `NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `FAILED`, `REQUIRES_USER_ACTION` with Green / Blue / Grey / Red / Amber indicators. |
| FR-02 | **Step Gating & Navigation** | Users can review completed steps and navigate to permitted steps, but cannot bypass mandatory consent or validation gates. |
| FR-03 | **Agent Execution Workspace (Center Panel)** | Displays active step workspace. For **Income Tax Records**, renders Header Card (Income Tax Department · Government of India · ITR Access Authorised · status), 5-stage Process Flow (Connect to ITD e-Verify → Download ITR Returns → Extract Financial Data → Analyse Underwriting Metrics → Compile Financial Summary), Document Download Progress (per-file status & progress), and Live Agent Activity Timeline (agent, timestamp, task, description, status, %, error/retry). |
| FR-04 | **Underwriting Intelligence Panel (Right Panel)** | Displays: (1) Download & Analysis Progress (progress bar, completed steps, overall %), (2) Information to be Extracted checklist (6 items), (3) Extracted Financial Summary across 3 assessment years (AY 2025–26, AY 2024–25, AY 2023–24), (4) Underwriting Indicators (Verified Annual Income, 3-Year CAGR, Indicative HLV, Requested Sum Assured, HLV Utilisation, PIR) with formula, inputs, calculation date, rule version, and indicative-only notice. |
| FR-05 | **9-Agent LangGraph Orchestration** | Orchestrator, Consent Management, Medical Records, Income Tax Retrieval, Financial Extraction, Financial Analysis, Questionnaire, Risk Assessment, and Underwriting Recommendation agents implemented via LangGraph state machine with parallel execution where dependencies & consent permit. |
| FR-06 | **Consent Governance** | Explicit customer consents (`ITR_ACCESS`, `ABHA_MEDICAL`, `UNDERWRITING_PROCESSING`) with scope, purpose, expiry, status, audit trail, and revocation. Missing, expired, or revoked consent blocks downstream data retrieval. ABHA ID alone never authorizes medical retrieval. |
| FR-07 | **Deterministic Calculations & PDF Extraction** | Financial extraction parses generated synthetic ITR PDFs via Python PDF extraction (`pypdf` + structured parser) with Pydantic validation. All financial formulas (HLV, HLV Utilisation, PIR, CAGR using elapsed intervals `n-1`) execute in deterministic Python rule engine—never via LLM math. |
| FR-08 | **Interactive Questionnaire & HITL Interrupts** | Questionnaire Agent serves approved template questions (plus optional AI-suggested follow-ups), validates mandatory answers, and pauses workflow until submitted. Final underwriting outcome always pauses for Human Underwriter Review. |
| FR-09 | **Real-Time SSE Streaming** | Backend persists events in DB and streams via `GET /api/v1/underwriting/{id}/events` with `Last-Event-ID` reconnection. Progress percentages reflect actual completed work units. |
| FR-10 | **Demo Controls & Master Scenario** | Synthetic customer: Age 40, Requested SA ₹2,00,00,000, AY 2025–26 ₹18,00,000, AY 2024–25 ₹16,50,000, AY 2023–24 ₹15,80,000, HLV Multiplier 25. Initial state: Steps 1–2 Completed, Step 3 In Progress, Steps 4–6 Pending. Controls: Start Demo, Pause, Resume, Retry Failed Activity, Reset Demo, Simulation Speed (0.5×–4×), Failure Simulation toggles. |

## 3. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | **Security & Auth** | OAuth 2.0 / OIDC JWT bearer authentication with RBAC (`customer`, `underwriter`, `admin`), strict customer-level ownership isolation, and local OIDC/JWT demo token issuer for development. |
| NFR-02 | **Data Protection** | Field-level encryption at rest (Fernet AES-128-CBC/HMAC) for sensitive financial & medical JSON payloads, PII redaction in structured logs, and immutable `audit_logs` with `correlation_id`. |
| NFR-03 | **AI Safety** | Retrieved documents treated as untrusted data; prompt-injection sanitizer strips instruction patterns; LLM outputs validated by strict Pydantic schemas with timeout/retry and deterministic fallback. |
| NFR-04 | **Persistence & Recovery** | 14 PostgreSQL tables (UUID PKs, timestamps, `correlation_id`) managed via SQLAlchemy 2.0 + Alembic migrations. Automatic SQLite fallback for zero-Docker local runs. Workflow state & events survive page refresh and backend restart. |
| NFR-05 | **Observability & Audit** | Every request carries `X-Correlation-ID`; every agent execution records `agent_id`, `execution_id`, `workflow_id`, timestamps, inputs/outputs, errors, and `evidence_references`. |
| NFR-06 | **Accessibility & Responsiveness** | Responsive desktop and tablet 3-column / collapsible layout, keyboard-accessible stepper/tabs/modals, clear DEMO synthetic data badges. |
