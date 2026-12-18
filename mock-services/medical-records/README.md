# Mock ABHA / ABDM Medical Records Service — DEMO Synthetic Fixtures

This mock integration simulates consent-based ABHA/ABDM health information exchange.

- **Implementation:** `backend/app/underwriting/integrations/medical_provider.py` (`MedicalRecordsProvider` / `MockABHAProvider`)
- **Consent Enforcement:** An ABHA address alone NEVER authorizes access; `MockABHAProvider.fetch_medical_records` strictly requires an active, unexpired `ABHA_MEDICAL` consent artifact hash.
- **Supported Simulation Scenarios:**
  - `none`: Returns synthetic preventive health vitals, lab panels (`HbA1c`, `Lipid`, `Creatinine`, `ECG`), controlled conditions, and non-diagnostic clinical summary
  - `medical_error`: Simulates ABDM HIU 503 unavailability for retry testing

> **DEMO ONLY:** All clinical records are synthetic fixtures and must not be used for real medical decisions.
