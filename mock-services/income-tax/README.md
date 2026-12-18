# Mock Income Tax Department (ITD) Service — DEMO Synthetic Fixtures

This mock integration simulates consent-verified Income Tax Return retrieval without credential scraping, CAPTCHA bypassing, or unauthorized portal access.

- **Implementation:** `backend/app/underwriting/integrations/itd_provider.py` (`ITDProvider` / `MockITDProvider`)
- **Synthetic PDF Generator & Extractor:** `backend/app/underwriting/integrations/pdf_utils.py` (`build_synthetic_itr_pdf`, `extract_text_from_pdf`, `parse_itr_text`)
- **Supported Simulation Scenarios:**
  - `none`: Clean 3-year ITR retrieval (`AY 2025–26`, `AY 2024–25`, `AY 2023–24`) with SHA-256 checksums
  - `partial_download`: Simulates interrupted download on attempt 1 with automatic retry recovery on attempt 2
  - `itd_timeout`: Simulates gateway timeout (HTTP 504) to test retry policy & manual recovery
  - `missing_document`: Omits `AY 2023–24` to trigger missing-evidence handling
  - `expired_consent`: Rejects connection when `ITR_ACCESS` consent is expired or revoked

> **DEMO ONLY:** No real PAN, Aadhaar, or taxpayer credentials are used or accepted.
