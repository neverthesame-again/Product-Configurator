# AI-Powered Insurance Product Configurator & Agentic AI Life Insurance Underwriting Application

> **Environment Classification: DEMO / Synthetic Data Only.** All government (ITD, ABHA/ABDM), financial, and clinical records are synthetic fixtures. Indicative metrics and AI recommendations are advisory only and never autonomously issue, modify, or decline a real insurance policy.

## Overview

This repository combines:
1. **Product Configurator & Illustrations (`/illustrations`)** — Identity eKYC (mock), product recommendation, health/financial inputs, and quotation generation.
2. **Agentic AI Life Insurance Underwriting Application (`/illustrations/:quoteId/proposal` & `/illustrations/demo/proposal`)** — Triggered immediately when clicking **Proceed** after generating a quotation on `/illustrations` (or directly via the **Underwriting Demo** button).

### Key Capabilities
- **3-Panel Underwriting Workspace (React + TypeScript + Tailwind + TanStack Query + Zustand + Recharts):**
  - **Left Panel:** 6-step vertical *Underwriting Journey* stepper with Green / Blue / Grey / Red / Amber status badges and mandatory consent/validation gating.
  - **Center Panel:** *Agent Execution Workspace* featuring the Income Tax Department e-Verify header card, 5-stage process flow, individual ITR PDF download progress with SHA-256 verification, live SSE agent activity timeline, Consent Ledger, ABHA Medical Summary, Interactive Questionnaire, Risk Dashboard, and Human Underwriter Sign-off.
  - **Right Panel:** *Underwriting Intelligence* showing Download & Analysis Progress, 6-item extraction checklist, 3-year Extracted Financial Summary (`AY 2025–26`, `AY 2024–25`, `AY 2023–24`), and deterministic Underwriting Indicators (Verified Annual Income, 3-Year CAGR using elapsed annual intervals, Indicative HLV, Requested SA, HLV Utilisation, PIR) with expandable formula, inputs, calculation date, and rule version (`uw-fin-v1.0.0`).
- **9 Specialized Agents Orchestrated via LangGraph:**
  1. `UnderwritingOrchestratorAgent`
  2. `ConsentManagementAgent`
  3. `MedicalRecordsAgent`
  4. `IncomeTaxRetrievalAgent`
  5. `FinancialExtractionAgent` (real `pypdf` deterministic PDF extraction + Pydantic validation)
  6. `FinancialAnalysisAgent` (pure deterministic Python calculations)
  7. `QuestionnaireAgent` (approved template + optional AI follow-ups + HITL interrupt)
  8. `RiskAssessmentAgent` (deterministic rules separated from configurable LLM narrative)
  9. `UnderwritingRecommendationAgent` (advisory report requiring mandatory Human Underwriter Review)
- **Production-Oriented Architecture:** 14 PostgreSQL/SQLAlchemy tables + Alembic migrations, OAuth 2.0/OIDC JWT + RBAC + customer-level isolation, Fernet encryption at rest, PII-redacting logs, prompt-injection sanitization, correlation IDs, persistent DB-backed SSE with `Last-Event-ID` reconnection, and Docker Compose deployment.

---

## Quick Start (Local Development — No Docker Required)

### 1. Start the FastAPI Backend (`:8000`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
*(Uses local SQLite automatically when `DATABASE_URL` is unset; set `DATABASE_URL=postgresql+psycopg://...` for PostgreSQL.)*

### 2. Start the React + Vite Frontend (`:5173`)
```powershell
npm install
npm run dev
```

Open **http://localhost:5173/illustrations** (generate a quotation and click **Proceed**), or open the Master Demo Scenario directly at **http://localhost:5173/illustrations/demo/proposal**.

---

## Quick Start (Docker Compose with PostgreSQL 16)

```bash
cp .env.example .env
docker compose up --build
```
- Frontend UI: `http://localhost:5173/illustrations/demo/proposal`
- Backend API / OpenAPI docs: `http://localhost:8000/docs`
- PostgreSQL 16: `localhost:5432` (Alembic migrations run automatically on backend startup)

---

## Running Automated Tests

### Backend (Pytest — 90 tests)
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Frontend (Vitest + Testing Library + Production Build)
```powershell
npm test
npm run build
```

---

## Documentation & Specifications (`docs/`)
- [Requirements Specification](docs/requirements.md)
- [Functional Specification](docs/functional-specification.md)
- [System Architecture](docs/architecture.md)
- [Multi-Agent Design](docs/agent-design.md)
- [LangGraph Workflow Design](docs/workflow-design.md)
- [OpenAPI 3.1 Specification](docs/api-specification.yaml)
- [Database Design (14 Tables)](docs/database-design.md)
- [Implementation Plan](docs/implementation-plan.md)
- [Task Checklist](docs/tasks.md)
