"""Income Tax Department (ITD) provider abstraction and synthetic DEMO MockITDProvider.

No credential scraping, no CAPTCHA bypassing, and no unauthorized government portal access.
All data and PDFs are synthetic fixtures clearly marked DEMO.
"""
from __future__ import annotations

import asyncio
from abc import ABC, abstractmethod
from typing import Any

from .pdf_utils import build_synthetic_itr_pdf, sha256_hex


class ProviderError(Exception):
    def __init__(self, code: str, message: str, retryable: bool = True) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable


class ITDProvider(ABC):
    provider_name: str = "abstract_itd"

    @abstractmethod
    async def verify_connection(self, *, consent_valid: bool, fault_mode: str = "none", delay: float = 0.0) -> dict[str, Any]:
        """Verify authorized consent-backed connection to ITD e-Verify gateway."""

    @abstractmethod
    async def fetch_filing_history(
        self,
        *,
        taxpayer_name: str,
        masked_pan: str,
        declared_income: float | None = None,
        fault_mode: str = "none",
        delay: float = 0.0,
    ) -> list[dict[str, Any]]:
        """Retrieve available ITR filing metadata across 3 assessment years."""

    @abstractmethod
    async def download_itr_document(
        self,
        *,
        filing: dict[str, Any],
        fault_mode: str = "none",
        attempt: int = 1,
        delay: float = 0.0,
    ) -> tuple[bytes, str]:
        """Download synthetic ITR PDF bytes and return (pdf_bytes, sha256_checksum)."""


class MockITDProvider(ITDProvider):
    """Realistic synthetic ITD provider supporting demo scenario & fault simulation."""

    provider_name = "MockITDProvider"

    def _build_synthetic_years(
        self, taxpayer_name: str, masked_pan: str, declared_income: float | None
    ) -> list[dict[str, Any]]:
        # Canonical Master Demo Scenario incomes: ₹18,00,000 / ₹16,50,000 / ₹15,80,000
        # If a non-demo quote passes a custom declared income, scale cleanly around it while preserving 3 AYs.
        if declared_income is None or abs(declared_income - 1_800_000.0) < 1.0:
            y1_gross, y2_gross, y3_gross = 1_800_000.0, 1_650_000.0, 1_580_000.0
            y1_tax, y2_tax, y3_tax = 1_620_000.0, 1_480_000.0, 1_420_000.0
        else:
            y1_gross = round(float(declared_income), 2)
            y2_gross = round(y1_gross * 0.9167, 2)
            y3_gross = round(y1_gross * 0.8778, 2)
            y1_tax = round(y1_gross * 0.90, 2)
            y2_tax = round(y2_gross * 0.897, 2)
            y3_tax = round(y3_gross * 0.899, 2)

        return [
            {
                "assessment_year": "AY 2025–26",
                "file_name": "ITR_AY2025-26_DEMO.pdf",
                "ack_number": "DEMO-ITR-2025-884120",
                "filing_status": "Filed",
                "filing_date": "2025-07-24",
                "taxpayer_name": taxpayer_name,
                "masked_pan": masked_pan,
                "gross_total_income": y1_gross,
                "taxable_income": y1_tax,
                "total_deductions": round(y1_gross - y1_tax, 2),
                "income_sources": {
                    "Salary": round(y1_gross * 0.92, 2),
                    "Other Sources": round(y1_gross * 0.055, 2),
                    "Capital Gains": round(y1_gross * 0.025, 2),
                },
                "deductions_breakdown": {
                    "80C": min(150_000.0, round((y1_gross - y1_tax) * 0.83, 2)),
                    "80D": min(25_000.0, round((y1_gross - y1_tax) * 0.14, 2)),
                    "80CCD(1B)": max(0.0, round((y1_gross - y1_tax) - 175_000.0, 2)),
                },
                "financial_disclosures": [
                    "No foreign assets declared",
                    "No pending tax demand",
                    "Salaried Form-16 reconciled with AIS/26AS (Mock)",
                ],
            },
            {
                "assessment_year": "AY 2024–25",
                "file_name": "ITR_AY2024-25_DEMO.pdf",
                "ack_number": "DEMO-ITR-2024-771904",
                "filing_status": "Filed",
                "filing_date": "2024-07-21",
                "taxpayer_name": taxpayer_name,
                "masked_pan": masked_pan,
                "gross_total_income": y2_gross,
                "taxable_income": y2_tax,
                "total_deductions": round(y2_gross - y2_tax, 2),
                "income_sources": {
                    "Salary": round(y2_gross * 0.93, 2),
                    "Other Sources": round(y2_gross * 0.05, 2),
                    "Capital Gains": round(y2_gross * 0.02, 2),
                },
                "deductions_breakdown": {
                    "80C": min(150_000.0, round((y2_gross - y2_tax) * 0.85, 2)),
                    "80D": min(20_000.0, round((y2_gross - y2_tax) * 0.15, 2)),
                    "80CCD(1B)": 0.0,
                },
                "financial_disclosures": [
                    "No foreign assets declared",
                    "Timely original return under Sec 139(1)",
                ],
            },
            {
                "assessment_year": "AY 2023–24",
                "file_name": "ITR_AY2023-24_DEMO.pdf",
                "ack_number": "DEMO-ITR-2023-652318",
                "filing_status": "Filed",
                "filing_date": "2023-07-28",
                "taxpayer_name": taxpayer_name,
                "masked_pan": masked_pan,
                "gross_total_income": y3_gross,
                "taxable_income": y3_tax,
                "total_deductions": round(y3_gross - y3_tax, 2),
                "income_sources": {
                    "Salary": round(y3_gross * 0.94, 2),
                    "Other Sources": round(y3_gross * 0.06, 2),
                    "Capital Gains": 0.0,
                },
                "deductions_breakdown": {
                    "80C": min(140_000.0, round((y3_gross - y3_tax) * 0.87, 2)),
                    "80D": min(20_000.0, round((y3_gross - y3_tax) * 0.13, 2)),
                    "80CCD(1B)": 0.0,
                },
                "financial_disclosures": [
                    "No pending tax demand",
                    "Timely original return under Sec 139(1)",
                ],
            },
        ]

    async def verify_connection(self, *, consent_valid: bool, fault_mode: str = "none", delay: float = 0.0) -> dict[str, Any]:
        if delay > 0:
            await asyncio.sleep(delay)
        if not consent_valid or fault_mode == "expired_consent":
            raise ProviderError(
                code="CONSENT_INVALID",
                message="ITD e-Verify blocked: active, unexpired ITR_ACCESS customer consent is required.",
                retryable=False,
            )
        if fault_mode == "itd_timeout":
            raise ProviderError(
                code="ITD_GATEWAY_TIMEOUT",
                message="Simulated ITD e-Verify gateway timeout (HTTP 504). Retryable.",
                retryable=True,
            )
        return {
            "gateway": "ITD e-Verify Mock Gateway (DEMO)",
            "authenticated": True,
            "authorization_badge": "ITR Access Authorised",
            "protocol": "Consent-Verified API Token (Mock)",
        }

    async def fetch_filing_history(
        self,
        *,
        taxpayer_name: str,
        masked_pan: str,
        declared_income: float | None = None,
        fault_mode: str = "none",
        delay: float = 0.0,
    ) -> list[dict[str, Any]]:
        if delay > 0:
            await asyncio.sleep(delay)
        years = self._build_synthetic_years(taxpayer_name, masked_pan, declared_income)
        if fault_mode == "missing_document":
            return years[:2]  # Simulate missing AY 2023-24 document
        return years

    async def download_itr_document(
        self,
        *,
        filing: dict[str, Any],
        fault_mode: str = "none",
        attempt: int = 1,
        delay: float = 0.0,
    ) -> tuple[bytes, str]:
        if delay > 0:
            await asyncio.sleep(delay)
        if fault_mode == "partial_download" and "2023" in filing["assessment_year"] and attempt == 1:
            raise ProviderError(
                code="PARTIAL_DOWNLOAD_ERROR",
                message=f"Simulated interrupted stream while downloading {filing['file_name']} (checksum mismatch). Retryable.",
                retryable=True,
            )
        pdf_bytes = build_synthetic_itr_pdf(filing)
        return pdf_bytes, sha256_hex(pdf_bytes)
