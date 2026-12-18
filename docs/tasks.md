# Implementation Task Checklist

## Phase 1: Specifications
- [x] `docs/requirements.md`
- [x] `docs/functional-specification.md`
- [x] `docs/architecture.md`
- [x] `docs/agent-design.md`
- [x] `docs/api-specification.yaml`
- [x] `docs/database-design.md`
- [x] `docs/workflow-design.md`
- [x] `docs/implementation-plan.md`
- [x] `docs/tasks.md`

## Phase 2: Backend Core, DB, Security, Rules & REST APIs
- [ ] Install Python dependencies in `backend/.venv` and update `backend/requirements.txt`
- [ ] Build `core/` (config, Fernet encryption, PII log redaction, correlation ID)
- [ ] Build `security/` (OAuth2/OIDC JWT auth, RBAC, customer ownership guard)
- [ ] Build 14 SQLAlchemy ORM models & Alembic migration `0001_initial_underwriting_schema.py`
- [ ] Build deterministic rule engine (`financial_calculator.py`, `risk_engine.py`, JSON rules)
- [ ] Build mock ITD PDF generator/extractor (`pypdf`), mock ABHA provider, LLM provider abstraction & prompt-injection guard
- [ ] Build repositories, persistent SSE event publisher, services, and `/api/v1/*` routes

## Phase 3: LangGraph 9-Agent Orchestration
- [ ] Implement all 9 specialized agents with strict output envelopes & evidence citations
- [ ] Implement LangGraph `StateGraph` with parallel branches, HITL interrupts, pause/resume, retries, timeouts, and restart recovery

## Phase 4 & 5: React Frontend & Real-Time Integration
- [ ] Install `@tanstack/react-query`, `zustand`, `recharts`, and Vitest testing stack
- [ ] Build all 16 reusable components + 3-panel `UnderwritingWorkspacePage`
- [ ] Mount on `/illustrations/:quoteId/proposal` (after Proceed) and `/illustrations/demo/proposal`
- [ ] Wire REST APIs, TanStack Query, Zustand, and `Last-Event-ID` SSE stream

## Phase 6: Testing & Validation
- [ ] Write & pass backend unit, API, agent orchestration, RBAC, fault/retry, and E2E recovery tests
- [ ] Write & pass frontend component, API integration, and workflow interaction tests
- [ ] Verify existing 81 Illustrations tests and production build (`npm run build`)

## Phase 7: Docker Compose & Documentation
- [ ] Create `docker-compose.yml`, Dockerfiles, `mock-services/`, `.env.example`, and root `README.md`
