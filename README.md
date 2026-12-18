# CoverNova — AI-Powered Insurance Product Configurator

CoverNova is an end-to-end **AI-first Insurance Product Configuration, Actuarial Pricing & Agentic Underwriting Platform** built for IRDAI-regulated Indian life and health insurance products.

## Demo Walkthrough

![CoverNova Live Walkthrough](docs/demo/covernova-demo.gif)

> **Full HD Video (1280×720 MP4):** [Watch / Download `docs/demo/covernova-demo.mp4`](docs/demo/covernova-demo.mp4)

**What the walkthrough demonstrates:**
1. **Customer Portal (`Explore Plans`)** — Browse flagship LIC & Aviva products alongside newly onboarded custom products.
2. **Product Detail & Interactive Benefit Simulator** — Real-time policy benefit & payout projections powered by the Spring Boot BaNCS Calculation Service.
3. **Graphical Premium Calculation Deviation & Launch Readiness** — Interactive Recharts visualizations verifying premium outputs against full-precision actuarial benchmarks, `±₹0.02` (`TOL-02`) variance bands, tolerance verdict scorecards (`TOL-01`..`TOL-06`), and payment-frequency distributions.
4. **Config Studio (`Calculation Rules`)** — Inspect/edit per-product Groovy scripts (`calculation-service/premium-scripts/<CODE>/premium.groovy`), run live **Interactive Premium Simulations** with step-by-step waterfall traces, execute the 6-scenario **Launch Confidence Suite**, and review the **Deviation Register**.
5. **Guided Buyer Advisor (`Nova`)** — Conversational, plain-English plan recommendation engine aware of both built-in and uploaded products.
6. **Instant Illustrations & Agentic Underwriting** — Aadhaar eKYC, ABHA/ITR consent, GBDT underwriting risk scoring, TCS BaNCS associated policy lookup, and live SSE agent activity tracing.

---

## Core Capabilities

| Area | Highlights |
|---|---|
| **Autonomous Product Onboarding** | Upload 1–3 product filing PDFs/images to extract identity, eligibility, benefits, riders, policy terms, formulas, and persist to local SQL storage. |
| **Per-Product Groovy Premium Scripts** | Automatically creates and validates sandboxed Groovy scripts under `calculation-service/premium-scripts/<PRODUCT-CODE>/premium.groovy` on every product upload. |
| **Interactive Simulator & Launch Confidence Suite** | Test any applicant profile live (even before saving edits) with a full 6-step premium waterfall (`Base Rate → High-SA Rebate → PPT Factor → Medical Loading → Modal Loading → GST`) and one-click 6-scenario boundary testing. |
| **Actuarial Deviation Model** | Benchmarks pricing outputs across 24 synthetic test cases using the `R / E / T / A / S` deviation taxonomy, `S1–S4` severity scale, `TOL-01..TOL-06` tolerance rules, interactive Recharts graphs, and exportable JSON audit records. |
| **Agentic Underwriting & Illustrations** | FastAPI backend with deterministic rules engine, GBDT underwriting classifier (`backend/app/underwriting/ml/`), TCS BaNCS associated policies, and real-time SSE event stream. |

---

## Architecture

| Service | Stack | Default Port | Purpose |
|---|---|---|---|
| **Frontend & Dev Middleware** | React 19, TypeScript, Vite 8, Tailwind CSS 4, Recharts | `http://localhost:5173` | Customer Portal, Product Studio, Deviation Dashboard, Document Onboarding & Local Script Middleware |
| **BaNCS Calculation Service** | Java 21, Spring Boot 3.4, Apache Groovy, H2/JPA | `http://127.0.0.1:8081/bancs-calc` | Sandboxed Groovy premium execution, statutory benefit calculators, and product registry SQL DB |
| **Illustrations & Underwriting API** | Python 3.11+, FastAPI, Uvicorn, scikit-learn / joblib | `http://127.0.0.1:8000` | Aadhaar eKYC, agentic underwriting pipeline, GBDT risk scoring, and SSE event streaming |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20+** (`npm`)
- **Python 3.11+**
- **Java 21 (JDK 21)** & **Apache Maven 3.9+** (optional for Docker)

### 1. Start the BaNCS Calculation Service (Spring Boot — `:8081`)
```bash
cd calculation-service
mvn package -DskipTests
java -jar target/calculation-service-1.0.0.jar
```

### 2. Start the Illustrations & Underwriting Backend (FastAPI — `:8000`)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 3. Start the Frontend Application (Vite — `:5173`)
```bash
npm install
npm run dev
```

Open **http://localhost:5173/** in your browser.

### Docker Compose (All Services)
```bash
docker compose up --build
```

---

## Running Tests & Production Build

```bash
# Frontend + Groovy evaluator + Deviation Model unit tests
npm test

# TypeScript check & Vite production bundle
npm run build

# Backend tests
cd backend && pytest
```

---

## Key Project Paths

- `src/pages/PremiumScriptPanel.tsx` — Groovy Logic Viewer, Interactive Simulator, Launch Confidence Suite & Deviation tab
- `src/components/DeviationModelDashboard.tsx` — Graphical Deviation & Launch Readiness Recharts dashboard
- `server/groovyPremiumEvaluator.ts` & `server/deviationModelEngine.ts` — Sandboxed Groovy evaluator & actuarial deviation engine
- `calculation-service/premium-scripts/` — Per-product Groovy premium calculation scripts (`<CODE>/premium.groovy`)
- `backend/app/underwriting/` — Agentic underwriting orchestration & GBDT risk scoring model
