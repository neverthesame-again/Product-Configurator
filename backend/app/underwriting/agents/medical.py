"""Agent 3: Medical Records Agent (ABHA / ABDM 5-stage consent-gated workflow).

Stages:
  1. Verify ABHA Consent      (consent)
  2. Discover Linked HIPs     (discover)
  3. Fetch Health Records     (fetch) — per-bundle progress tracked in documents table
  4. Extract Clinical Data    (extract)
  5. Compile Medical Summary  (compile)
"""
from __future__ import annotations

import hashlib
import json
from typing import Any

from ..integrations.itd_provider import ProviderError
from ..integrations.medical_provider import MedicalRecordsProvider, MockABHAProvider
from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from .base import BaseUnderwritingAgent

ABHA_BUNDLES = [
    {
        "file_name": "ABDM_Diagnostic_Lab_Panels.fhir.json",
        "hip": "Apex Diagnostics Lab",
        "category": "Lab Panels",
        "size_bytes": 18420,
    },
    {
        "file_name": "ABDM_Preventive_Vitals_ECG.fhir.json",
        "hip": "City Preventive Health Clinic",
        "category": "Vitals & ECG",
        "size_bytes": 12960,
    },
    {
        "file_name": "ABDM_OPD_Clinical_Summary.fhir.json",
        "hip": "City Preventive Health Clinic",
        "category": "OPD & Prescriptions",
        "size_bytes": 15210,
    },
]


class MedicalRecordsAgent(BaseUnderwritingAgent):
    agent_id = "agent-medical"
    agent_name = "MedicalRecordsAgent"
    step_key = "abha_medical_records"
    max_retries = 2

    def __init__(self, provider: MedicalRecordsProvider | None = None) -> None:
        self.provider = provider or MockABHAProvider()

    async def execute_task(
        self,
        *,
        application_id: str,
        workflow_id: str,
        execution_id: str,
        state: dict[str, Any],
        attempt: int,
    ) -> tuple[dict[str, Any], list[str], str]:
        speed = float(state.get("simulation_speed", 1.0))
        fault_mode = str(state.get("fault_mode", "none"))

        with db_session() as db:
            repo = UnderwritingRepository(db)
            app = repo.get_application(application_id)
            if not app:
                raise ValueError(f"Application {application_id} not found")
            customer = repo.get_customer(app.customer_id)
            active_consent = repo.get_active_consent(application_id, "ABHA_MEDICAL")
            if not active_consent:
                repo.update_step(
                    application_id,
                    self.step_key,
                    status="REQUIRES_USER_ACTION",
                    error_message="ABHA_MEDICAL consent is missing or revoked.",
                )
                raise ProviderError(
                    code="ABHA_CONSENT_REQUIRED",
                    message="Blocked medical retrieval: explicit ABHA_MEDICAL consent is missing or revoked.",
                    retryable=False,
                )
            abha_addr = customer.abha_address if customer else "applicant@abdm"
            cust_name = customer.full_name if customer else "Applicant"
            cust_age = customer.age if customer else 40
            consent_id = active_consent.id
            consent_hash = active_consent.artifact_hash
            app.current_step = self.step_key
            repo.update_step(
                application_id,
                self.step_key,
                status="IN_PROGRESS",
                progress_percentage=10,
                summary={"abha_stage": "consent"},
            )

        # Stage 1: Verify ABHA Consent Artefact
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Verify ABHA Consent",
            status="IN_PROGRESS",
            progress_percentage=12,
            message=f"Validating signed ABDM consent artefact for {abha_addr}",
            data={"step_key": self.step_key, "abha_stage": "consent", "stage_status": "IN_PROGRESS"},
        )
        await self.sleep_or_pause(application_id, speed, 0.9)
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="ABHA Consent Verified",
            status="COMPLETED",
            progress_percentage=20,
            message=f"ABDM consent artefact {consent_hash[:12]}… verified and active",
            data={"step_key": self.step_key, "abha_stage": "consent", "stage_status": "COMPLETED"},
        )

        # Stage 2: Discover Linked HIPs
        await self.sleep_or_pause(application_id, speed, 0.7)
        with db_session() as db:
            UnderwritingRepository(db).update_step(
                application_id, self.step_key, status="IN_PROGRESS", progress_percentage=30, summary={"abha_stage": "discover"}
            )
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Discover Linked HIPs",
            status="IN_PROGRESS",
            progress_percentage=30,
            message="Querying ABDM Health Information Exchange for linked hospitals and diagnostic labs",
            data={"step_key": self.step_key, "abha_stage": "discover", "stage_status": "IN_PROGRESS"},
        )
        await self.sleep_or_pause(application_id, speed, 1.0)
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Discovered 2 Linked HIPs",
            status="COMPLETED",
            progress_percentage=40,
            message="Located 3 FHIR clinical bundles across Apex Diagnostics Lab and City Preventive Health Clinic",
            data={"step_key": self.step_key, "abha_stage": "discover", "stage_status": "COMPLETED", "hip_count": 2},
        )

        # Pre-register FHIR bundles in documents table
        with db_session() as db:
            repo = UnderwritingRepository(db)
            for b in ABHA_BUNDLES:
                repo.upsert_document(
                    application_id=application_id,
                    document_type="ABHA_FHIR",
                    assessment_year=b["category"],
                    file_name=b["file_name"],
                    status="QUEUED",
                    download_progress=0,
                    size_bytes=b["size_bytes"],
                    extraction_status="PENDING",
                    source_provider=b["hip"],
                )

        # Stage 3: Fetch Health Records (per-bundle realistic progress)
        payload = await self.provider.fetch_medical_records(
            abha_address=abha_addr,
            customer_name=cust_name,
            age=cust_age,
            consent_valid=True,
            consent_artifact_hash=consent_hash,
            fault_mode=fault_mode,
            delay=self.delay_for(speed, 0.5),
        )

        total_bundles = len(ABHA_BUNDLES)
        evidence_refs: list[str] = [f"consent:ABHA_MEDICAL#{consent_hash[:12]}"]
        for idx, b in enumerate(ABHA_BUNDLES, start=1):
            await self.sleep_or_pause(application_id, speed, 0.5)
            with db_session() as db:
                UnderwritingRepository(db).upsert_document(
                    application_id=application_id,
                    document_type="ABHA_FHIR",
                    assessment_year=b["category"],
                    file_name=b["file_name"],
                    status="DOWNLOADING",
                    download_progress=48,
                    size_bytes=b["size_bytes"],
                    extraction_status="PENDING",
                    source_provider=b["hip"],
                )
            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                task="Fetch Health Records",
                status="IN_PROGRESS",
                progress_percentage=40 + int(((idx - 0.5) / total_bundles) * 30),
                message=f"Downloading {b['file_name']} from {b['hip']} ({idx} of {total_bundles})…",
                data={"step_key": self.step_key, "abha_stage": "fetch", "stage_status": "IN_PROGRESS", "file_name": b["file_name"]},
            )
            await self.sleep_or_pause(application_id, speed, 0.85)
            bundle_bytes = json.dumps({"bundle": b["file_name"], "hip": b["hip"], "abha": abha_addr}).encode("utf-8")
            checksum = hashlib.sha256(bundle_bytes).hexdigest()
            with db_session() as db:
                repo = UnderwritingRepository(db)
                repo.upsert_document(
                    application_id=application_id,
                    document_type="ABHA_FHIR",
                    assessment_year=b["category"],
                    file_name=b["file_name"],
                    status="DOWNLOADED",
                    download_progress=100,
                    size_bytes=b["size_bytes"],
                    sha256_checksum=checksum,
                    raw_bytes=bundle_bytes,
                    extraction_status="READY",
                    source_provider=b["hip"],
                )
                repo.update_step(
                    application_id,
                    self.step_key,
                    status="IN_PROGRESS",
                    progress_percentage=40 + int((idx / total_bundles) * 30),
                    summary={"abha_stage": "fetch", "downloaded_bundles": idx, "total_bundles": total_bundles},
                )
            evidence_refs.append(f"abha:{b['file_name']}#sha256={checksum[:12]}")
            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                task="Fetch Health Records",
                status="COMPLETED" if idx == total_bundles else "IN_PROGRESS",
                progress_percentage=40 + int((idx / total_bundles) * 30),
                message=f"Verified {b['file_name']} ({idx} of {total_bundles} clinical bundles received)",
                data={
                    "step_key": self.step_key,
                    "abha_stage": "fetch",
                    "stage_status": "COMPLETED" if idx == total_bundles else "IN_PROGRESS",
                    "file_name": b["file_name"],
                },
            )

        # Stage 4: Extract Clinical Data
        await self.sleep_or_pause(application_id, speed, 0.7)
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Extract Clinical Data",
            status="IN_PROGRESS",
            progress_percentage=80,
            message="Parsing FHIR observations: vitals, HbA1c, lipid profile, creatinine, ECG, diagnoses, and medications",
            data={"step_key": self.step_key, "abha_stage": "extract", "stage_status": "IN_PROGRESS"},
        )
        await self.sleep_or_pause(application_id, speed, 1.0)
        with db_session() as db:
            repo = UnderwritingRepository(db)
            for doc in repo.list_documents(application_id):
                if doc.document_type == "ABHA_FHIR":
                    doc.extraction_status = "EXTRACTED"
            repo.update_step(
                application_id, self.step_key, status="IN_PROGRESS", progress_percentage=88, summary={"abha_stage": "extract"}
            )
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Extracted Clinical Observations",
            status="COMPLETED",
            progress_percentage=88,
            message=f"Extracted {len(payload.get('lab_panels', []))} diagnostic lab panels, vitals, and {len(payload.get('diagnoses', []))} condition(s)",
            data={"step_key": self.step_key, "abha_stage": "extract", "stage_status": "COMPLETED"},
        )

        # Stage 5: Compile Medical Summary
        await self.sleep_or_pause(application_id, speed, 0.8)
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Compile Medical Summary",
            status="IN_PROGRESS",
            progress_percentage=95,
            message="Encrypting clinical payload and compiling non-diagnostic underwriting medical summary",
            data={"step_key": self.step_key, "abha_stage": "compile", "stage_status": "IN_PROGRESS"},
        )
        await self.sleep_or_pause(application_id, speed, 0.7)

        with db_session() as db:
            repo = UnderwritingRepository(db)
            rec = repo.save_medical_record(
                application_id=application_id,
                abha_consent_id=consent_id,
                provider_name=self.provider.provider_name,
                record_date=str(payload.get("record_date", "2026-10-15")),
                payload=payload,
                summary_text=str(payload.get("clinical_summary", "")),
                risk_flags=payload.get("risk_flags", []),
            )
            repo.update_step(
                application_id,
                self.step_key,
                status="COMPLETED",
                progress_percentage=100,
                summary={
                    "abha_stage": "compile",
                    "hip_count": len(payload.get("hip_sources", [])),
                    "lab_count": len(payload.get("lab_panels", [])),
                    "risk_flag_count": len(payload.get("risk_flags", [])),
                },
            )
            med_id = rec.id

        evidence_refs.append(f"abha:record:{med_id}")
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="ABHA Medical Summary Ready",
            status="COMPLETED",
            progress_percentage=100,
            message="ABHA / ABDM medical records verified, encrypted, and summarized — proceeding to Income Tax Records",
            data={"medical_record_id": med_id, "step_key": self.step_key, "abha_stage": "compile", "stage_status": "COMPLETED"},
        )
        return payload, evidence_refs, "COMPLETED"
