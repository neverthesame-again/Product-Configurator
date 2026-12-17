# Implementation Plan

## Phase 1: Architecture & Specifications (Complete)
- Author all 9 specification artifacts under `docs/`.

## Phase 2: Backend Core, Database, Security, Rules & REST APIs
1. Add backend packages to `backend/.venv` and `backend/requirements.txt`: `sqlalchemy>=2.0`, `alembic>=1.14`, `psycopg[binary]>=3.2`, `langgraph>=0.2`, `pypdf>=5.0`, `cryptography>=44.0`, `PyJWT>=2.10`.
2. Implement `backend/app/underwriting/core/` (config, encryption, PII-redacting logging, correlation ID middleware).
3. Implement `backend/app/underwriting/security/` (OAuth 2.0 / OIDC JWT verification + local demo issuer, RBAC, customer ownership guard).
4. Implement `backend/app/underwriting/models/` (all 14 SQLAlchemy tables) + Alembic setup & initial migration `0001_initial_underwriting_schema.py`.
5. Implement `backend/app/underwriting/rules/` (`rules_config.json`, `questionnaire_templates.json`, deterministic `financial_calculator.py`, `risk_engine.py`).
6. Implement `backend/app/underwriting/integrations/` (provider interfaces + mock ITD service with valid synthetic PDF generation & `pypdf` extraction, mock ABHA/ABDM medical service, configurable `LLMProvider` abstraction with prompt-injection defense).
7. Implement `backend/app/underwriting/repositories/`, `events/`, `services/`, and `/api/v1/*` routes mounted into `backend/app/main.py` alongside existing `/api/*` routes.

## Phase 3: LangGraph 9-Agent Orchestration
1. Implement `BaseUnderwritingAgent` with timeout, retry, structured `AgentExecutionResult`, and SSE event emission.
2. Implement all 9 specialized agents (`UnderwritingOrchestratorAgent`, `ConsentManagementAgent`, `MedicalRecordsAgent`, `IncomeTaxRetrievalAgent`, `FinancialExtractionAgent`, `FinancialAnalysisAgent`, `QuestionnaireAgent`, `RiskAssessmentAgent`, `UnderwritingRecommendationAgent`).
3. Build LangGraph `StateGraph` (`orchestration/graph.py`) with parallel medical + ITR branch support, HITL interrupts (Consent, Questionnaire, Human Review), pause/resume, targeted execution retry, and restart state recovery.

## Phase 4: React Frontend UI (`src/underwriting/`)
1. Install `@tanstack/react-query`, `zustand`, `recharts` (plus `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` for automated UI testing).
2. Build all 16 reusable components matching the 3-panel Section 2 visual design and existing `Product-Configurator` theme.
3. Replace `ProposalPlaceholderPage` on `/illustrations/:quoteId/proposal` with `UnderwritingWorkspacePage`, add `/illustrations/demo/proposal`, and add a quick **"Underwriting Demo"** button on `/illustrations` for instant demo access alongside the normal **Proceed** button flow.

## Phase 5: Frontend-Backend Real-Time Integration
1. Wire TanStack Query + Zustand + resilient `EventSource` SSE hook (`Last-Event-ID` reconnect).
2. Connect Start Demo, Pause, Resume, Retry, Reset, Simulation Speed, Fault Injection, Consent Grant/Revoke, Medical/ITR Retrieval, Questionnaire Submission, Execution Inspector, and Human Underwriter Review to live `/api/v1/*` endpoints.

## Phase 6: Automated Testing & Validation
1. Backend pytest suite (`backend/tests/underwriting/`): financial math, consent validation, PDF extraction & prompt-injection sanitizer, LangGraph orchestration, retries/failures, RBAC & customer isolation, REST & SSE APIs, and E2E scenarios including restart recovery.
2. Frontend Vitest + Testing Library suite (`src/underwriting/__tests__/`): stepper gating, indicators/formulas, live timeline/downloads, API integration, and workflow interactions.
3. Verify existing 81 Illustrations backend tests still pass + TypeScript & Vite production build passes + live full-stack smoke test.

## Phase 7: Docker Compose, Mock Services & Documentation
1. Create `docker-compose.yml` (PostgreSQL 16, FastAPI backend, Vite/Nginx frontend, standalone mock service containers/stubs under `mock-services/`), Dockerfiles, `.env.example`, and comprehensive root `README.md`.
