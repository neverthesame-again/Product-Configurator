# Integration Specification — LIC Jeevan Raksha (Plan 894 | UIN 512N368V01)

- **Document Version:** 1.0 (Prototype Integration Spec)
- **Effective Date:** 17 December 2026
- **Target Microservice:** `bancs-calculation-service` (Java 21 / Spring Boot 3.4, Context Path `/bancs-calc`)
- **Status:** *Indicative configuration for design, development and testing. Not an approved LIC rating basis.*

---

## 1. Integration Architecture

All portals (CoverNova Frontend, Illustrations FastAPI Backend, Agentic Underwriting Orchestrator) integrate with the standalone BaNCS Calculation Microservice over versioned REST JSON APIs under `/bancs-calc/api/v1`:

```
CoverNova Frontend / FastAPI Backend
        │  HTTPS JSON (X-Correlation-ID)
        ▼
BaNCS Calculation Microservice (:8081/bancs-calc)
  ├── Static JSON Catalog: config/product_rules.json · config/rate_tables.json · config/rebate_tables.json
  ├── POST /api/v1/quotes/calculate              (Generic quote + eligibility + benefits + QUOTE_AUDIT by productCode)
  ├── GET  /api/v1/quotes/audit/{quoteId}        (Retrieve immutable QUOTE_AUDIT trace by quoteId)
  ├── GET  /api/v1/products/{productCode}/rules  (Inspect PRODUCT_RULE, RATE_TABLE, REBATE_TABLE for any productCode/UIN)
  ├── POST /api/v1/benefits/calculate            (Generic benefit dispatcher routed by productCode/UIN)
  └── POST /api/v1/premium/calculate             (Generic premium & GST API routed by product_code/UIN)
```

### Mandatory Integration Principles
1. Every quotation response MUST carry `"illustrative": true`, `"ratingBasisStatus": "INDICATIVE_PROTOTYPE"`, and the mandatory disclaimer: *"Indicative configuration for design, development and testing. Not an approved LIC rating basis."*
2. Eligibility validation ALWAYS executes before rating.
3. Unsupported `(rateVersion, quoteDate, age, gender, smoker, policyTerm, ppt)` combinations MUST return HTTP `422` with error code `RATE_NOT_CONFIGURED`. Silent interpolation or reusing a 20-year rate for another term is strictly prohibited.
4. Riders, underwriting extras, modal loadings, and channel discounts are excluded by default (`0`) unless explicitly configured in `LOAD_DISCOUNT` and requested by the caller.
5. High-precision `BigDecimal` arithmetic is retained throughout intermediate stages; currency rounding (`HALF_EVEN` to nearest INR) applies only at defined output stages.

---

## 2. Eligibility Rules (`PRODUCT_RULE`)

| Rule | Constraint | Error Code on Failure |
|---|---|---|
| Entry Age | `18 <= age <= 45` (age last birthday) | `ELIGIBILITY_FAILED` |
| Maturity Age | `33 <= age + policyTerm <= 60` | `ELIGIBILITY_FAILED` |
| Basic Sum Assured | `500,000 <= sa <= 2,400,000` (INR) | `ELIGIBILITY_FAILED` |
| SA Increment (₹5L–₹7L) | Multiple of `50,000` for `500,000 <= sa <= 700,000` | `ELIGIBILITY_FAILED` |
| SA Increment (>₹7L–₹24L) | Multiple of `100,000` for `700,000 < sa <= 2,400,000` | `ELIGIBILITY_FAILED` |
| Policy Term | `policyTerm >= 15` and `policyTerm <= (60 - age)` | `ELIGIBILITY_FAILED` |
| Payment Options (`ppt`) | `REGULAR` (`PPT=term`, `term>=15`), `LIMITED_10` (`PPT=10`, `term>=15`), `LIMITED_15` (`PPT=15`, `term>=20`), `SINGLE` (`PPT=1`, `term>=15`) | `ELIGIBILITY_FAILED` |
| Payment Modes (`mode`) | `ANNUAL`/`YEARLY` or `HALF_YEARLY` for Regular/Limited; `SINGLE` for Single Pay | `ELIGIBILITY_FAILED` |
| Minimum Instalment | `>= INR 2,000` for Regular/Limited (flagged via `minimumInstalmentMet` and optional `enforceMinimumInstalment` strict mode) | `MINIMUM_INSTALMENT_BREACH` |
| Maturity Benefit | Strictly `0` | N/A |

---

## 3. Prototype Rate Matrix (`RATE_TABLE`)

- **Rate Version:** `LIC-894-PROTO-V1` (`effectiveFrom: 2026-12-17`, `effectiveTo: 2099-12-31`)
- **Supported Scope:** `policyTerm = 20`, `ppt = REGULAR`, `age ∈ {20, 25, 30, 35, 40}`
- **Unrounded Synthetic Multipliers:** `MNS = 1.00`, `MS = 1.65`, `FNS = 0.85`, `FS = 1.40`
- **Provenance:** MNS ages 20/30/40 (`4.580`, `5.460`, `8.870`) derived from published LIC sample premiums; ages 25/35 (`5.020`, `7.165`) linearly interpolated; smoker/female multipliers are synthetic prototype assumptions.

| Age | MNS (`1.00`) | MS (`1.65`) | FNS (`0.85`) | FS (`1.40`) | Provenance |
|---|---|---|---|---|---|
| 20 | `4.580` | `7.557` (`7.5570`) | `3.893` (`3.8930`) | `6.412` (`6.4120`) | Published LIC Sample (MNS) |
| 25 | `5.020` | `8.283` (`8.2830`) | `4.267` (`4.2670`) | `7.028` (`7.0280`) | Linear Interpolation (MNS) |
| 30 | `5.460` | `9.009` (`9.0090`) | `4.641` (`4.6410`) | `7.644` (`7.6440`) | Published LIC Sample (MNS) |
| 35 | `7.165` | `11.822` (`11.82225`) | `6.090` (`6.09025`) | `10.031` (`10.0310`) | Linear Interpolation (MNS) |
| 40 | `8.870` | `14.635` (`14.6355`) | `7.539` (`7.5395`) | `12.418` (`12.4180`) | Published LIC Sample (MNS) |

> **Rounding Note on Acceptance Verification:** Calculating from exact unrounded factors (`baseMnsRate × multiplier × (SA / 1000) × (1 - rebate%)`) with `HALF_EVEN` rounding reproduces all 100 cells of Section 9's Reference Annual Premium Grid (including Age 30 MNS 10L = `4,914`, Age 35 FS 15L = `13,542`, and Age 40 MS 20L = `25,173.06 → 25,173`).

---

## 4. High Sum Assured Rebate Grids (`REBATE_TABLE`)

### Regular & Limited Pay (`REGULAR`, `LIMITED_10`, `LIMITED_15`)
| Sum Assured Band (INR) | Age 18–30 | Age 31–45 |
|---|---|---|
| `500,000` to `< 700,000` | `0%` | `0%` |
| `700,000` to `< 1,000,000` | `5%` | `3%` |
| `1,000,000` to `< 1,500,000` | `10%` | `6%` |
| `1,500,000` to `< 2,000,000` | `15%` | `10%` |
| `2,000,000` to `2,400,000` | `18%` | `14%` |

### Single Pay (`SINGLE` — stored separately)
| Sum Assured Band (INR) | Age 18–30 | Age 31–45 |
|---|---|---|
| `500,000` to `< 700,000` | `0%` | `0%` |
| `700,000` to `< 1,000,000` | `4%` | `2%` |
| `1,000,000` to `< 1,500,000` | `9%` | `5%` |
| `1,500,000` to `< 2,000,000` | `14%` | `8%` |
| `2,000,000` to `2,400,000` | `17%` | `11%` |

---

## 5. Calculation Sequence & Benefits

1. Validate eligibility (`age`, `maturityAge`, `sumAssured`, `SA increment`, `policyTerm`, `ppt`, `mode`).
2. Validate no overlapping effective-date rate records exist for `(productCode, rateVersion, age, gender, smoker, term, ppt)`.
3. Resolve exact unrounded rate (`rateKey`, `ratePer1000Display`, `ratePer1000Exact`, `sourceType`). Throw `RATE_NOT_CONFIGURED` if absent.
4. `grossTabularAnnualPremium = (SA / 1000) × ratePer1000Exact`.
5. `saRebateAmount = grossTabularAnnualPremium × (rebatePct / 100)`.
6. `netBaseAnnualPremium = grossTabularAnnualPremium − saRebateAmount`.
7. Apply explicitly configured `LOAD_DISCOUNT` entries in deterministic `calculationOrder` (`channelDiscount`, `underwritingExtra`, `riderPremium`, `modalLoading`); default `0` when unconfigured.
8. `annualizedPremium` = `netBaseAnnualPremium` (strictly excludes taxes, riders, underwriting extras, and modal loadings).
9. `instalmentPremium` = `(netAfterExtrasAndModal) / instalmentsPerYear`; `scheduledPremiumTotal = instalmentPremium × totalInstalments` (or `singlePremium` paid once).
10. **Death & Maturity Benefits:**
    - Regular / Limited Pay (in-force / within grace period): `deathBenefit = max(basicSA, 7 × annualizedPremium, 1.05 × eligibleBasePremiumsPaid)`.
    - Single Pay (in-force): `deathBenefit = max(basicSA, 1.25 × singlePremium)`.
    - Lapsed policy (outside grace period): `claimAdmissible = false`, `deathBenefit = 0`.
    - Maturity Benefit: always `0`.
11. Persist `QUOTE_AUDIT` snapshot (`quoteId`, `inputSnapshot`, `versionIds`, `calculationTrace`, `roundedResult`, `timestamp`).

---

## 6. Relational Data Model (PostgreSQL DDL)

```sql
CREATE TABLE product_rule (
  product_code     VARCHAR(32) NOT NULL,
  effective_from   DATE NOT NULL,
  effective_to     DATE NOT NULL,
  age_min          INT NOT NULL,
  age_max          INT NOT NULL,
  maturity_min     INT NOT NULL,
  maturity_max     INT NOT NULL,
  sa_min           NUMERIC(14,2) NOT NULL,
  sa_max           NUMERIC(14,2) NOT NULL,
  sa_step_lower    NUMERIC(14,2) NOT NULL,
  sa_step_upper    NUMERIC(14,2) NOT NULL,
  sa_step_pivot    NUMERIC(14,2) NOT NULL,
  term_min         INT NOT NULL,
  ppt_type         VARCHAR(32) NOT NULL,
  PRIMARY KEY (product_code, effective_from, ppt_type)
);

CREATE TABLE rate_table (
  rate_version     VARCHAR(64) NOT NULL,
  product_code     VARCHAR(32) NOT NULL,
  effective_from   DATE NOT NULL,
  effective_to     DATE NOT NULL,
  age              INT NOT NULL,
  gender           CHAR(1) NOT NULL,
  smoker           BOOLEAN NOT NULL,
  term             INT NOT NULL,
  ppt_type         VARCHAR(32) NOT NULL,
  rate_per_1000    NUMERIC(10,6) NOT NULL,
  source_type      VARCHAR(64) NOT NULL,
  PRIMARY KEY (rate_version, product_code, age, gender, smoker, term, ppt_type, effective_from)
);

CREATE TABLE rebate_table (
  product_code     VARCHAR(32) NOT NULL,
  effective_from   DATE NOT NULL,
  effective_to     DATE NOT NULL,
  ppt_type         VARCHAR(32) NOT NULL,
  age_from         INT NOT NULL,
  age_to           INT NOT NULL,
  sa_from          NUMERIC(14,2) NOT NULL,
  sa_to            NUMERIC(14,2) NOT NULL,
  percentage       NUMERIC(6,3) NOT NULL
);

CREATE TABLE load_discount (
  rule_id           UUID PRIMARY KEY,
  product_code      VARCHAR(32) NOT NULL,
  channel           VARCHAR(32),
  rider             VARCHAR(64),
  extra_class       VARCHAR(32),
  calculation_order INT NOT NULL,
  value_type        VARCHAR(16) NOT NULL, -- PERCENTAGE | FLAT
  amount_or_pct     NUMERIC(12,4) NOT NULL
);

CREATE TABLE quote_audit (
  quote_id          UUID PRIMARY KEY,
  product_code      VARCHAR(32) NOT NULL,
  input_snapshot    JSONB NOT NULL,
  version_ids       JSONB NOT NULL,
  calculation_trace JSONB NOT NULL,
  rounded_result    JSONB NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 7. Production Sign-Off Checklist (Open Actuarial Items)
- [ ] Replace synthetic prototype matrix with approved LIC Plan 894 annexure rates for all ages (`18–45`), terms (`15–42`), PPTs (`REGULAR`, `LIMITED_10`, `LIMITED_15`, `SINGLE`), genders, and smoker classes.
- [ ] Confirm exact online/channel discount percentages and compounding/application order.
- [ ] Confirm official half-yearly modal factor and minimum instalment handling for edge cells (e.g., Age 20 FNS SA ₹5L).
- [ ] Confirm underwriting extra premium classes (EMR % vs flat per ₹1,000 SA), GST rules by effective date, rider pricing, and policy servicing/lapse-revival rules.
- [ ] Separate production approved actuarial schema from prototype demo fixtures via environment-gated `rate_version`.
