# Multi-Agent Architecture & Design (LangGraph)

## 1. Agent Envelope Contract
Every agent returns a validated `AgentExecutionResult`:
```json
{
  "agent_id": "agent-itr-retrieval",
  "agent_name": "IncomeTaxRetrievalAgent",
  "execution_id": "uuid",
  "workflow_id": "uuid",
  "status": "COMPLETED | FAILED | PAUSED | REQUIRES_USER_ACTION | IN_PROGRESS",
  "progress_percentage": 100,
  "started_at": "2026-12-17T06:00:00Z",
  "completed_at": "2026-12-17T06:00:03Z",
  "output": {},
  "errors": [],
  "evidence_references": ["doc:ITR_AY2025-26.pdf#sha256=..."]
}
```

## 2. Shared LangGraph State & Field Ownership

| State Field | Owner Agent | Purpose |
|---|---|---|
| `workflow_id`, `application_id`, `correlation_id`, `current_node`, `paused`, `simulation_speed`, `fault_mode` | `UnderwritingOrchestratorAgent` | Lifecycle control, correlation, retry & pause/resume |
| `customer_verified`, `consent_matrix`, `consent_errors` | `ConsentManagementAgent` | Authoritative consent status for `ITR_ACCESS`, `ABHA_MEDICAL`, `UNDERWRITING_PROCESSING` |
| `medical_summary`, `medical_flags` | `MedicalRecordsAgent` | Clinical findings, medications, discrepancies |
| `itr_documents`, `itr_retrieval_status` | `IncomeTaxRetrievalAgent` | Metadata & downloaded synthetic ITR PDF references |
| `extracted_financials`, `extraction_confidence` | `FinancialExtractionAgent` | Normalized 3-year AY income, deductions, sources, disclosures |
| `financial_analysis`, `underwriting_indicators` | `FinancialAnalysisAgent` | Deterministic CAGR, HLV, HLV Utilisation, PIR, volatility & affordability flags |
| `questionnaire_template`, `questionnaire_responses`, `questionnaire_complete` | `QuestionnaireAgent` | Validated applicant disclosures & AI-suggested clarifications |
| `risk_assessment` | `RiskAssessmentAgent` | Combined rule evaluation, evidence-backed risk indicators & inconsistencies |
| `recommendation`, `requires_human_review`, `human_review_decision` | `UnderwritingRecommendationAgent` | Advisory recommendation report & HITL gate |

## 3. Specialized Agent Specifications

### Agent 1: `UnderwritingOrchestratorAgent` (`agent-orchestrator`)
- Compiles and executes the LangGraph `StateGraph`.
- Persists state transitions after every node into `underwriting_applications.workflow_state` and `underwriting_journey_steps`.
- Enforces retry policy (exponential backoff for retryable provider errors), per-node execution timeouts (`asyncio.wait_for`), pause/resume checkpoints, and idempotent re-execution.
- Publishes structured SSE events via `EventPublisher`.

### Agent 2: `ConsentManagementAgent` (`agent-consent`)
- Verifies customer identity record and inspects `customer_consents` for active, non-expired, non-revoked consent matching required scope & purpose.
- Blocks `MedicalRecordsAgent` unless `ABHA_MEDICAL` consent is `GRANTED` & unexpired (never treats ABHA ID presence as consent).
- Blocks `IncomeTaxRetrievalAgent` unless `ITR_ACCESS` consent is `GRANTED` & unexpired.
- Writes verifiable entries to `audit_logs` on grant, validation, block, and revocation.

### Agent 3: `MedicalRecordsAgent` (`agent-medical`)
- Invokes `MedicalRecordsProvider` (mock ABHA/ABDM gateway) only when `consent_matrix["ABHA_MEDICAL"] == True`.
- Extracts diagnoses, lab panels, medications, hospitalizations, and flags conflicts or missing follow-up reports.
- Persists encrypted `medical_records` row and emits evidence references.

### Agent 4: `IncomeTaxRetrievalAgent` (`agent-itr-retrieval`)
- Invokes `ITDProvider` (mock Income Tax Department e-Verify & ITR archive) only when `consent_matrix["ITR_ACCESS"] == True`.
- Executes sub-stages: (1) Connect to ITD (e-Verify), (2) Fetch filing history, (3) Download synthetic PDF documents (`AY 2025-26`, `AY 2024-25`, `AY 2023-24`) updating per-file progress and computing SHA-256 checksums.
- Supports simulated failures (timeout, partial download, expired consent, missing document) for retry & resilience testing.

### Agent 5: `FinancialExtractionAgent` (`agent-financial-extraction`)
- Reads downloaded ITR PDF bytes using `pypdf` deterministic text extraction and regex/key-value parsing.
- Extracts gross total income, taxable income, deductions (80C/80D/NPS), income sources (Salary, Other Sources, Capital Gains), financial disclosures, and filing status across assessment years.
- Runs prompt-injection sanitization on untrusted PDF text before any optional LLM enrichment.
- Validates every output record against strict Pydantic `ExtractedITRYear` schemas, assigns extraction confidence (`0.95–0.99` for deterministic parse), and stores encrypted `financial_records`.

### Agent 6: `FinancialAnalysisAgent` (`agent-financial-analysis`)
- Calls pure deterministic Python functions in `rules/financial_calculator.py`:
  - `CAGR = ((latest / oldest) ** (1 / (N - 1))) - 1`
  - `HLV = latest_income * hlv_multiplier`
  - `HLV_Utilisation = (requested_sum_assured / HLV) * 100`
  - `PIR = (annual_premium / latest_income) * 100`
- Detects >35% YoY income spikes/drops, negative CAGR, PIR > 20%, and HLV utilisation > 100%.
- Records formula string, input values, ISO calculation date, and rule version (`uw-fin-v1.0.0`).

### Agent 7: `QuestionnaireAgent` (`agent-questionnaire`)
- Builds structured questions from approved rule templates (`questionnaire_templates.json`), dynamically adding conditional follow-ups (e.g., if medical summary flags hypertension/HbA1c or high SA).
- Validates mandatory answers; interrupts graph (`REQUIRES_USER_ACTION`) until customer submits complete responses via REST API.

### Agent 8: `RiskAssessmentAgent` (`agent-risk-assessment`)
- Evaluates combined financial, medical, and questionnaire records against `rules_config.json`.
- Separates deterministic rule triggers (score, tier, flags, missing evidence) from optional LLM narrative summary (generated through `LLMProvider` abstraction with fallback template).
- Never makes unsupported clinical diagnoses.

### Agent 9: `UnderwritingRecommendationAgent` (`agent-recommendation`)
- Consolidates all evidence references, risk indicators, and unresolved items into a structured recommendation report.
- Maps deterministic rule outcome to one of:
  1. `ELIGIBLE_FOR_FURTHER_UNDERWRITING_CONSIDERATION`
  2. `ADDITIONAL_INFORMATION_REQUIRED`
  3. `REFER_TO_HUMAN_UNDERWRITER`
  4. `OUTSIDE_CONFIGURED_UNDERWRITING_CRITERIA`
- Always sets `requires_human_review = True` and pauses for `HumanReviewPanel` sign-off.
