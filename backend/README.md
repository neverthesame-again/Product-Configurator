# Illustrations backend (demo)

FastAPI service behind the **Illustrations** screen of the AI-Powered Insurance Product Configurator.
Agentic underwriting on **mock data only**: *Illustrative quotation on mock data. Not an offer of insurance.*

## Run

Requires Python 3.11+.

```bat
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Then, in another terminal, from the project root:

```bat
npm install
npm run dev
```

Open http://localhost:5173/illustrations. Vite proxies `/api` to `http://127.0.0.1:8000`, including the SSE stream.

## Test

```bat
cd backend
pytest
```

`tests/test_api.py` covers the acceptance cases 1-6 and 8 from the brief; `tests/test_rules.py` unit-tests the rules engine.

## How it fits together

| Piece | Where |
|---|---|
| Rules (eligibility, HLV, PIR, medical EMR, pricing, decision merge) | `app/services/rules_engine.py`, pure functions driven by the JSON in `app/data/` |
| Config: products, diseases, UW thresholds, rate table, mock Aadhaar | `app/data/*.json` |
| Agents (Orchestrator, KYC, Recommender, Medical, Financial, Pricing, Decision) | `app/agents/` |
| Live trace (SSE) | `app/services/event_bus.py`, `GET /api/agent/stream/{session_id}` |
| Quote persistence (SQLite, stdlib) | `app/services/quote_store.py`, file `app/data/runtime/quotes.db` |

Agent reasoning is deterministic and rule-driven. No LLM is called unless `LLM_EXPLAIN=true` (see `.env.example`);
even then the model only writes a friendly narrative from the already-decided, de-identified result and can never
change a decision. Variables are read from the process environment (there is no `.env` loader), for example
`set LLM_EXPLAIN=true` before starting uvicorn.

### Endpoints

`POST /api/session` · `POST /api/aadhaar/otp/send` · `POST /api/aadhaar/fetch` (needs the OTP) ·
`GET /api/income-bands` · `GET /api/products?age=&gender=&annual_income=` ·
`POST /api/product/select` · `GET /api/diseases` · `POST /api/underwriting/suggest` · `POST /api/quote/generate` ·
`GET /api/quote/{id}` · `POST /api/agent/ask` · `GET /api/agent/stream/{session_id}` (SSE; `?after=N` or `Last-Event-ID` resumes, `?once=true` replays and closes)

Errors are `{"detail": {"code", "message", "field", "suggestion"}}` with HTTP 422 (validation / business rule), 404 or 403.

### SSE event schema

`{ id, ts, run, agent, type, message, data?, step?, step_status? }` where `type` is
`PLAN | THINKING | TOOL_CALL | TOOL_RESULT | DECISION | WARNING | DONE`.
`run`, `step` and `step_status` (`running | done | warning`) are additions to the brief's schema; the UI uses them to tick the plan
through pending, running and done. Every run starts with a `PLAN` and ends with a `DONE`.

## Manual UI checklist (http://localhost:5173/illustrations)

Enter any valid 12-digit Aadhaar number (the app shows no sample numbers). The six fixed profiles in `aadhaar_mock.json` still exist; any other valid number gets a deterministic generated profile.

1. **Stepper and locking:** only "Identity" is open at first; Product, Health, Financials and Quotation stay locked until the step before them is done.
2. **Aadhaar input:** typing groups digits as `XXXX XXXX XXXX`; an invalid number shows "Invalid Aadhaar number" (no further detail) and keeps "Send OTP" disabled.
3. **OTP:** "Send OTP" reveals a 6-digit OTP box (no OTP is shown or sent). Any 6 digits are accepted; "Resend OTP" is disabled for 30 seconds; after "Verify and fetch details" the field shows `XXXX XXXX 1234`.
4. **Profile card:** name, DOB, age (last birthday), gender, full address and the "Verified via eKYC (mock)" badge; all read-only.
5. **Age 24:** a term product carries the "★ AI Recommended" ribbon, a one-line reason and a confidence meter; "Why this?" opens the score table.
6. **Age 47:** Jeevan Raksha is greyed out, shows "Not eligible: entry age 18–45" (also as a tooltip on hover) and cannot be selected.
7. **Age 67:** no product is eligible and a warning explains why.
8. **Override:** choosing a non-recommended product adds a "User override" line to the Agent Activity panel.
9. **Conditions:** a single "Do you have any pre-existing medical conditions?" Yes / No. "No" completes the step; "Yes" reveals the searchable list and needs at least one pick; switching back to "No" clears the picks.
10. **Financials:** the annual salary is a dropdown of ranges such as `₹50,000 – ₹75,000` (lower end is assessed); Sum Assured pre-fills with the agent suggestion; term, payment term and mode follow the product; "Generate Quotation" stays disabled until every required field is valid.
11. **Nudges:** a Sum Assured above the HLV cap shows "Counter-offer likely" with an apply button; after income is entered, a better-ranked product shows "Switch product".
12. **Quotation:** premium breakdown (base, rebate, loading, modal loading, GST), both modes, decision badge, reasons, documents and the disclaimer; "Why this?" opens thresholds against actual values.
13. **Counter-offer:** the "Apply … and re-quote" button reruns the quote at the suggested Sum Assured.
14. **Decline** (e.g. HIV, or income under ₹2L): no premium is shown and "Proceed" is disabled.
15. **Proceed:** opens `/illustrations/<quoteId>/proposal` showing the quote summary; refreshing the page still works because the quote is fetched from the backend.
16. **Agent Activity panel:** the PLAN card appears first and ticks pending → running → done/warning; rows expand to show tool input and output; each run ends with DONE; the panel collapses and reopens; "Ask the underwriter agent" answers from the case.
17. **Backend down:** stop uvicorn and reload; a red "Illustrations service unavailable" notice with Retry appears.

## Assumptions and known limitations

- **Demo only.** Any valid Aadhaar number is accepted and gets a mock eKYC profile (fixed for the six known numbers, otherwise generated deterministically from the number, age 21-60). No UIDAI call is made.
  The raw number is never stored or logged: only the masked value and a salted hash (`aadhaar_ref`) are kept.
  Mock date of birth is derived at runtime from each profile's `age`, so the demo ages stay stable over time.
- **Product limits marked `_note` are assumptions** (see `products.json`) and are surfaced in the "Why this?" drawer: the policy-term
  ranges, the maturity ages and sum-assured limits of Bima Jyoti, Life Shield Premium and Dhan Suraksha, and the Jeevan Raksha term range.
- **Rates are illustrative**, generated from a simple formula and labelled "Illustrative rates – not actual tariff". They live in each product's premium script, `calculation-service/premium-scripts/<CODE>/premium.groovy`. The calculation service must be running for quotes (and built with `mvn package` before `pytest`).
  Limited-pay factors and the single-premium factor are demo assumptions.
- **Income-floor SA caps** (₹50L for ₹3L-4.9L income, ₹25L for ₹2L-2.9L) and the **document lists** are demo assumptions in `uw_rules.json`.
- **PIR above 20%** is a counter-offer (SA scaled to a 15% PIR) when that SA is at least the product minimum, otherwise a decline.
- **OTP is mocked.** `POST /api/aadhaar/otp/send` sends nothing and returns no code; `POST /api/aadhaar/fetch` accepts any non-empty OTP, provided one was requested for that number in the session and has not expired (5 minutes, single use, 30 second resend gap, all in `uw_rules.json`). The OTP value is never stored or put on the event stream.
- **Salary ranges** live in `uw_rules.json` (`income_bands`) and are served by `GET /api/income-bands`. Underwriting assesses the **lower end** of the chosen range (the lowest band at ₹25,000), which is the prudent choice but means results differ slightly from using an exact salary. The API still accepts a plain `annual_income` number.
- **Stroke / TIA** ("postpone 12 months") maps to Manual Review, since the decision set has no separate "postpone" outcome.
- The product recommendation is first made from age and gender; once salary is entered the Recommender Agent re-ranks and the UI
  offers a one-click switch (the ribbon does not move on its own).
- Sessions and the event history are in memory (single worker). Restarting the server clears them; saved quotes survive.
- Existing cover is not captured, so the protection gap equals the full HLV.
