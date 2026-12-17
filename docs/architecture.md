# System Architecture

## 1. High-Level Topology

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    React + TypeScript + Vite Frontend                    │
│  Product Configurator (/illustrations) ──Proceed──► Underwriting UI     │
│  TanStack Query (REST) · Zustand (UI/Demo State) · EventSource (SSE)    │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ /api/v1/* (Vite proxy / Nginx)
┌───────────────────────────────▼─────────────────────────────────────────┐
│                         FastAPI Backend (:8000)                         │
│  Security Layer: OAuth 2.0 / OIDC JWT · RBAC · Ownership Isolation      │
│  Middleware: Correlation-ID · Sensitive-Data Log Redaction · Audit Log  │
├─────────────────────────────────────────────────────────────────────────┤
│  API Controllers (v1)  ──►  Business Services  ──►  Repositories (ORM)  │
│         │                          │                         │          │
│         ▼                          ▼                         ▼          │
│  SSE Event Broker      LangGraph 9-Agent Engine      PostgreSQL 16      │
│  (DB-backed + Push)    (StateGraph + Checkpoints)    (SQLite dev mode)  │
│                                    │                                    │
│              ┌─────────────────────┼─────────────────────┐              │
│              ▼                     ▼                     ▼              │
│     Deterministic Rules     LLM Provider Layer    Mock Integrations     │
│     (JSON Config + Math)   (Mock/OpenAI/Gemini)  (ITD PDF / ABHA ABDM)  │
└─────────────────────────────────────────────────────────────────────────┘
```

## 2. Layered Backend Architecture (`backend/app/underwriting/`)
To preserve 100% backward compatibility with the existing `/api/*` Illustrations endpoints while implementing the full layered enterprise architecture, the new Agentic Underwriting system lives under `backend/app/underwriting/` (exposed via `/api/v1/*`):

- `core/`: Settings (`DATABASE_URL`, `OIDC_*`, `LLM_PROVIDER`, `ENCRYPTION_KEY`), structured logging with PII redaction (`PAN`, `Aadhaar`, `ABHA`, `Bearer`), correlation-ID contextvar, Fernet field encryption.
- `security/`: OAuth 2.0 / OIDC JWT validation (supports external JWKS URL or local HS256 demo token issuer), `Principal` model, RBAC dependencies (`require_roles`), and customer ownership enforcement.
- `models/`: 14 SQLAlchemy 2.0 ORM tables using UUID primary keys, audit columns, and Alembic migrations (`backend/alembic/`).
- `schemas/`: Strict Pydantic v2 request/response contracts, agent output envelope (`AgentExecutionResult`), SSE event schemas, and LLM structured output schemas.
- `repositories/`: Data access layer per aggregate (Application, Consent, Step, AgentExecution, Event, Document, FinancialRecord, MedicalRecord, Questionnaire, RiskAssessment, Recommendation, HumanReview, AuditLog).
- `rules/`: Configurable JSON-backed deterministic rules engine (`rules_config.json`, version `uw-fin-v1.0.0`) for HLV, HLV Utilisation, PIR, CAGR, income volatility detection, medical/questionnaire risk scoring, and recommendation thresholds.
- `integrations/`: Provider abstractions (`ITDProvider`, `MedicalRecordsProvider`, `IdentityConsentProvider`, `LLMProvider`) with realistic mock implementations (including dynamic valid PDF generation via `fpdf2`/`reportlab`-free pure Python PDF writer and deterministic PDF text extraction via `pypdf`), plus fault injection modes.
- `agents/`: 9 specialized agents inheriting from `BaseUnderwritingAgent`, with prompt-injection sanitization, retry/timeout policies, and structured evidence references.
- `orchestration/`: LangGraph `StateGraph` definition, persistent state checkpointing in PostgreSQL/SQLite, pause/resume/HITL interrupt support, parallel branch execution (Medical + ITR when both consents are valid), and restart recovery.
- `events/`: Persistent event publisher writing `agent_execution_events` to DB and fanning out to live asyncio SSE subscribers with `Last-Event-ID` replay.
- `services/`: Business use-case coordinators invoked by thin FastAPI route controllers.
- `api/`: REST routers under `/api/v1/` (`underwriting`, `consents`, `income_tax`, `medical`, `agents`, `auth`).

## 3. Frontend Architecture (`src/underwriting/`)
Mounted seamlessly inside the existing React + TypeScript + Tailwind v4 app (`src/`):
- `types/`: TypeScript interfaces aligned 1:1 with backend Pydantic schemas.
- `services/`: Typed REST client (`underwritingApi.ts`) with JWT auth header injection, correlation IDs, and SSE client (`useUnderwritingEvents.ts`) with exponential-backoff reconnection and `Last-Event-ID`.
- `store/`: Zustand store (`useUnderwritingStore.ts`) managing selected step, demo simulation controls (speed, pause/resume, failure mode), active role/auth token, and execution inspector drawer.
- `hooks/`: TanStack Query hooks for application state, consents, documents, financial summary, medical summary, executions, risk assessment, and recommendation.
- `components/`: All 16 modular UI components (`ApplicationHeader`, `UnderwritingJourneyStepper`, `ConsentManagementPanel`, `AgentExecutionWorkspace`, `AgentProcessFlow`, `LiveAgentActivityTimeline`, `DocumentDownloadProgress`, `FinancialSummaryTable`, `UnderwritingIndicators`, `MedicalRecordsSummary`, `QuestionnaireForm`, `RiskAssessmentDashboard`, `UnderwritingOutcomePanel`, `AgentExecutionDetails`, `ErrorNotification`, `HumanReviewPanel`).
- `pages/UnderwritingWorkspacePage.tsx`: Main 3-panel page mounted at `/illustrations/:quoteId/proposal` and `/illustrations/demo/proposal`.

## 4. Security & AI Safety Controls
1. **Authentication & Isolation:** Every `/api/v1/*` route requires a valid Bearer JWT (OIDC JWKS or local HS256 issuer). Customers can only read/mutate their own `customer_id` applications; `underwriter` and `admin` roles can inspect all applications and submit `human-review` decisions.
2. **Encryption at Rest:** `financial_records.encrypted_payload`, `medical_records.encrypted_payload`, and `documents.encrypted_content` are encrypted with Fernet symmetric encryption before persistence.
3. **Log Redaction:** Custom logging filter masks Aadhaar, PAN, ABHA IDs, email addresses, and Authorization tokens.
4. **Prompt-Injection Defense:** All extracted document strings and mock external payloads pass through `sanitize_untrusted_text()` which flags and neutralizes instruction-override markers (`ignore previous instructions`, `system:`, `approve policy`, etc.) before any optional LLM narrative call.
5. **Human-in-the-Loop Gate:** `UnderwritingRecommendationAgent` can only emit advisory categories; final policy disposition requires an authenticated `underwriter` or `admin` calling `POST /api/v1/underwriting/{id}/human-review`.
