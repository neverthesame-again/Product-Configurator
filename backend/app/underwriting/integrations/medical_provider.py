"""ABHA / ABDM medical-record provider abstraction and synthetic DEMO MockABHAProvider.

Enforces explicit ABHA_MEDICAL consent verification: possessing an ABHA ID alone never authorizes access.
"""
from __future__ import annotations

import asyncio
from abc import ABC, abstractmethod
from typing import Any

from .itd_provider import ProviderError


class MedicalRecordsProvider(ABC):
    provider_name: str = "abstract_abha"

    @abstractmethod
    async def fetch_medical_records(
        self,
        *,
        abha_address: str,
        customer_name: str,
        age: int,
        consent_valid: bool,
        consent_artifact_hash: str,
        fault_mode: str = "none",
        delay: float = 0.0,
    ) -> dict[str, Any]:
        """Retrieve consent-authorized clinical records via ABHA/ABDM gateway."""


class MockABHAProvider(MedicalRecordsProvider):
    provider_name = "MockABHAProvider"

    async def fetch_medical_records(
        self,
        *,
        abha_address: str,
        customer_name: str,
        age: int,
        consent_valid: bool,
        consent_artifact_hash: str,
        fault_mode: str = "none",
        delay: float = 0.0,
    ) -> dict[str, Any]:
        if delay > 0:
            await asyncio.sleep(delay)
        if not consent_valid or not consent_artifact_hash:
            raise ProviderError(
                code="ABHA_CONSENT_REQUIRED",
                message="ABHA/ABDM retrieval denied: an ABHA identifier alone does not authorize access; explicit active ABHA_MEDICAL consent is required.",
                retryable=False,
            )
        if fault_mode == "medical_error":
            raise ProviderError(
                code="ABDM_HIU_UNAVAILABLE",
                message="Simulated ABDM Health Information User gateway error (HTTP 503). Retryable.",
                retryable=True,
            )

        return {
            "environment": "DEMO_SYNTHETIC",
            "abha_address": abha_address,
            "consent_artifact_hash": consent_artifact_hash,
            "hip_sources": [
                "Apex Diagnostics Lab (Mock ABDM HIP)",
                "City Preventive Health Clinic (Mock ABDM HIP)",
            ],
            "record_date": "2026-10-15",
            "vitals": {
                "bmi": 24.6,
                "blood_pressure": "124/80 mmHg",
                "resting_heart_rate": "72 bpm",
            },
            "lab_panels": [
                {"test": "HbA1c", "value": "5.5%", "reference_range": "< 5.7%", "status": "NORMAL", "date": "2026-10-12"},
                {"test": "Fasting Lipid Profile (LDL)", "value": "118 mg/dL", "reference_range": "< 130 mg/dL", "status": "NORMAL", "date": "2026-10-12"},
                {"test": "Serum Creatinine", "value": "0.9 mg/dL", "reference_range": "0.7 - 1.3 mg/dL", "status": "NORMAL", "date": "2026-10-12"},
                {"test": "Resting ECG", "value": "Normal Sinus Rhythm", "reference_range": "Normal", "status": "NORMAL", "date": "2026-10-15"},
            ],
            "diagnoses": [
                {"condition": "Mild Seasonal Allergic Rhinitis", "icd10": "J30.2", "status": "Controlled", "severity": "LOW"},
            ],
            "medications": [
                {"name": "Cetirizine 10mg PRN", "purpose": "Seasonal allergy", "status": "As needed"},
            ],
            "hospitalizations": [],
            "missing_information": [],
            "conflicts": [],
            "risk_flags": [],
            "clinical_summary": (
                f"Consent-verified ABHA preventive health records for {customer_name} (Age {age}) show normal metabolic, "
                "renal, lipid, and cardiac ECG markers with no chronic high-risk diagnoses or hospitalizations in the past 5 years. "
                "(Synthetic DEMO clinical data; non-diagnostic summary.)"
            ),
        }
