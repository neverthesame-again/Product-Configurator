# Functional Specification

## 1. Entry Point & Quote Handoff
1. User completes the **Illustrations** flow (`/illustrations`) and clicks **Proceed** on the generated Quotation card.
2. React Router navigates to `/illustrations/:quoteId/proposal` passing the quote object in router state (and falling back to `GET /api/quote/:quoteId` on refresh).
3. On mount, the frontend resolves or creates an Underwriting Application via `POST /api/v1/underwriting/applications` (idempotent per `quote_id`), carrying applicant age, name, product, requested sum assured, annual premium, and declared income.
4. Clicking **Load Master Demo** (or visiting `/illustrations/demo/proposal`) seeds the canonical synthetic customer (Age 40, SA ₹2,00,00,000, Annual Premium ₹42,000, AY 2025–26 ₹18,00,000 / AY 2024–25 ₹16,50,000 / AY 2023–24 ₹15,80,000, HLV Multiplier 25) in the exact initial state:
   - Step 1 (`Basic Details & Consents`): `COMPLETED`
   - Step 2 (`ABHA Medical Records`): `COMPLETED`
   - Step 3 (`Income Tax Records`): `IN_PROGRESS`
   - Step 4 (`Detailed Questionnaire`): `NOT_STARTED`
   - Step 5 (`Risk Assessment`): `NOT_STARTED`
   - Step 6 (`Underwriting Outcome`): `NOT_STARTED`

## 2. Three-Panel Layout Specification

### 2.1 Application Header
- Breadcrumb: `Home / Illustrations / Underwriting Journey`
- Environment badge: `DEMO · Synthetic Data`
- Application reference ID, applicant summary pill, SSE connection indicator (`Live` / `Reconnecting`)
- Demo control bar: **Start Demo**, **Pause / Resume**, **Reset Demo**, **Simulation Speed** (`0.5x`, `1x`, `2x`, `4x`), **Failure Injection** selector (Normal / ITD Timeout / Partial Download / Expired Consent), and **Role Switcher** (`Customer` / `Underwriter` / `Admin` for testing RBAC & Human Review).

### 2.2 Left Panel — Underwriting Journey Stepper
Vertical 6-step list with status icon, badge, timestamp, and step summary:
1. **Basic Details & Consents** — Identity verification & explicit consent ledger (`ITR_ACCESS`, `ABHA_MEDICAL`, `UNDERWRITING_PROCESSING`) with grant/revoke controls.
2. **ABHA Medical Records** — Consent-gated ABHA/ABDM retrieval, clinical observations, conditions, medications, conflicts/missing info summary.
3. **Income Tax Records** — ITD e-Verify header card, 5-stage process flow, per-document PDF download progress (AY 2025–26, AY 2024–25, AY 2023–24), and live agent activity timeline.
4. **Detailed Questionnaire** — Approved underwriting template questions (occupation, lifestyle/tobacco/alcohol, hazardous avocations, family history, existing life cover, medical follow-ups) with mandatory validation and optional AI follow-up prompts.
5. **Risk Assessment (Agentic)** — Multi-factor risk dashboard with Recharts visualisations (income trajectory, HLV utilisation gauge, risk dimension breakdown), rule evaluations, evidence citations, and inconsistencies.
6. **Underwriting Outcome** — Consolidated recommendation badge (`ELIGIBLE_FOR_CONSIDERATION`, `ADDITIONAL_INFO_REQUIRED`, `REFER_TO_HUMAN_UNDERWRITER`, `OUTSIDE_CONFIGURED_CRITERIA`), evidence report, unresolved items, and **Human Underwriter Review Panel** (Approve for Issue / Request Additional Docs / Counter-Offer / Decline — restricted to `underwriter` or `admin` role).

### 2.3 Center Panel — Agent Execution Workspace
Context-sensitive to the active/selected step. When on **Income Tax Records**:
- **ITD Header Card:** Government of India emblem icon, "Income Tax Department", "Government of India", verified badge "ITR Access Authorised" (or red "Consent Required / Revoked" warning if invalid), and current workflow status pill.
- **5-Stage Horizontal Process Flow:**
  1. Connect to ITD (e-Verify)
  2. Download ITR Returns
  3. Extract Financial Data
  4. Analyse Underwriting Metrics
  5. Compile Financial Summary
- **Document Download Progress Card:** Individual rows for `ITR_AY2025-26.pdf`, `ITR_AY2024-25.pdf`, `ITR_AY2023-24.pdf` showing progress bar, file size, SHA-256 verification status, retry button on failure.
- **Live Activity: Agent Progress Timeline:** Chronological real-time feed with agent badge, ISO/local timestamp, task title, description, completion status pill, percentage, error message + Retry button, and clickable "Inspect Execution" drawer.

### 2.4 Right Panel — Underwriting Intelligence
Always visible alongside the workspace (collapses gracefully on tablet):
1. **Download & Analysis Progress:** Overall progress bar, `X / Y steps completed`, numeric percentage derived from actual completed units.
2. **Information to be Extracted:** 6-item checklist (`Gross total income`, `Taxable income`, `Income sources`, `Deductions`, `Financial disclosures`, `Income trends`) ticking from pending → extracted as `FinancialExtractionAgent` completes.
3. **Extracted Financial Summary:** 3-year comparison table (`AY 2025–26`, `AY 2024–25`, `AY 2023–24`) showing Gross Total Income, Taxable Income, Deductions, and Filing Status, plus a small Recharts bar/trend sparkline.
4. **Underwriting Indicators:** Cards/rows for:
   - Verified Annual Income (`₹18,00,000`)
   - Income Trend (3-year CAGR): `((1800000 / 1580000) ^ (1 / 2)) - 1 = 6.74%` *(2 elapsed annual intervals)*
   - Indicative Human Life Value (HLV): `18,00,000 × 25 = ₹4,50,00,000`
   - Requested Sum Assured: `₹2,00,00,000`
   - HLV Utilisation: `(2,00,00,000 / 4,50,00,000) × 100 = 44.44%`
   - Premium-to-Income Ratio (PIR): `(Annual Premium / 18,00,000) × 100`
   - Each metric displays an expandable **Formula, Inputs, Calculation Date & Rule Version (`uw-fin-v1.0.0`)** detail block and an **"Indicative Only — Not a Final Decision"** footer.

## 3. Financial Formula Specification (Deterministic Rules Engine)
- `HLV = latest_gross_income * hlv_multiplier` (configured by age band in rule config; Age 40 → `25`)
- `HLV_Utilisation_% = (requested_sum_assured / HLV) * 100`
- `PIR_% = (annual_premium / latest_gross_income) * 100`
- `CAGR_% = (((latest_income / oldest_income) ** (1 / elapsed_years)) - 1) * 100`, where `elapsed_years = len(ordered_annual_observations) - 1` (for 3 assessment years AY 2023–24 → AY 2025–26, `elapsed_years = 2`).
