"""Agent 4: Income Tax Retrieval Agent.

Stages:
  1. Connect to ITD (e-Verify)
  2. Retrieve filing history & Download synthetic ITR PDFs (with individual file progress)
"""
from __future__ import annotations

from typing import Any

from ..integrations.itd_provider import ITDProvider, MockITDProvider, ProviderError
from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from .base import BaseUnderwritingAgent


class IncomeTaxRetrievalAgent(BaseUnderwritingAgent):
    agent_id = "agent-itr-retrieval"
    agent_name = "IncomeTaxRetrievalAgent"
    step_key = "income_tax_records"
    max_retries = 2

    def __init__(self, provider: ITDProvider | None = None) -> None:
        self.provider = provider or MockITDProvider()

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
            active_consent = repo.get_active_consent(application_id, "ITR_ACCESS")
            consent_ok = bool(active_consent) and fault_mode != "expired_consent"
            taxpayer_name = customer.full_name if customer else "Demo Applicant"
            masked_pan = customer.masked_pan if customer else "XXXXX4821K"
            declared_income = app.declared_annual_income
            consent_hash = active_consent.artifact_hash if active_consent else ""
            repo.update_step(
                application_id,
                self.step_key,
                status="IN_PROGRESS",
                progress_percentage=10,
                summary={"itd_stage": "connect", "itd_authorized": consent_ok},
            )

        # Stage 1: Connect to ITD (e-Verify)
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Connect to ITD (e-Verify)",
            status="IN_PROGRESS",
            progress_percentage=15,
            message="Establishing consent-authorized connection to Income Tax Department e-Verify gateway (Mock)",
            data={"stage": "connect", "stage_status": "IN_PROGRESS"},
        )
        conn = await self.provider.verify_connection(
            consent_valid=consent_ok,
            fault_mode=fault_mode,
            delay=self.delay_for(speed, 0.7),
        )
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="ITD authentication completed",
            status="COMPLETED",
            progress_percentage=25,
            message=f"ITD authentication completed — {conn['authorization_badge']}",
            data={"stage": "connect", "stage_status": "COMPLETED"},
        )
        await self.sleep_or_pause(application_id, speed, 0.4)

        # Stage 2a: Fetch ITR Filing History
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Accessing ITR filing history",
            status="IN_PROGRESS",
            progress_percentage=32,
            message="Querying Income Tax Return filing history for the last 3 assessment years",
            data={"stage": "download", "stage_status": "IN_PROGRESS"},
        )
        filings = await self.provider.fetch_filing_history(
            taxpayer_name=taxpayer_name,
            masked_pan=masked_pan,
            declared_income=declared_income,
            fault_mode=fault_mode,
            delay=self.delay_for(speed, 0.6),
        )
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Accessed ITR filing history",
            status="COMPLETED",
            progress_percentage=40,
            message=f"Located {len(filings)} filed ITR return(s): {', '.join(f['assessment_year'] for f in filings)}",
            data={"stage": "download", "stage_status": "IN_PROGRESS", "filings_count": len(filings)},
        )

        # Pre-register pending documents so UI displays individual file rows immediately
        with db_session() as db:
            repo = UnderwritingRepository(db)
            for f in filings:
                repo.upsert_document(
                    application_id=application_id,
                    document_type="ITR_PDF",
                    assessment_year=f["assessment_year"],
                    file_name=f["file_name"],
                    status="QUEUED",
                    download_progress=0,
                    extraction_status="PENDING",
                    source_provider=self.provider.provider_name,
                )

        # Stage 2b: Download each ITR PDF with real per-document progress updates
        downloaded_docs: list[dict[str, Any]] = []
        evidence_refs: list[str] = [f"consent:ITR_ACCESS#{consent_hash[:12]}"] if consent_hash else []
        total = max(len(filings), 1)

        for idx, filing in enumerate(filings, start=1):
            await self.sleep_or_pause(application_id, speed, 0.45)
            with db_session() as db:
                UnderwritingRepository(db).upsert_document(
                    application_id=application_id,
                    document_type="ITR_PDF",
                    assessment_year=filing["assessment_year"],
                    file_name=filing["file_name"],
                    status="DOWNLOADING",
                    download_progress=35,
                    extraction_status="PENDING",
                    source_provider=self.provider.provider_name,
                )
            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                task="Downloading ITR documents",
                status="IN_PROGRESS",
                progress_percentage=40 + int(((idx - 0.65) / total) * 45),
                message=f"Downloading {filing['file_name']} ({idx} of {total}) — 35%…",
                data={
                    "step_key": self.step_key,
                    "stage": "download",
                    "file_name": filing["file_name"],
                    "assessment_year": filing["assessment_year"],
                    "file_progress": 35,
                },
            )
            await self.sleep_or_pause(application_id, speed, 0.55)
            with db_session() as db:
                UnderwritingRepository(db).upsert_document(
                    application_id=application_id,
                    document_type="ITR_PDF",
                    assessment_year=filing["assessment_year"],
                    file_name=filing["file_name"],
                    status="DOWNLOADING",
                    download_progress=74,
                    extraction_status="PENDING",
                    source_provider=self.provider.provider_name,
                )
            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                task="Downloading ITR documents",
                status="IN_PROGRESS",
                progress_percentage=40 + int(((idx - 0.25) / total) * 45),
                message=f"Verifying PDF stream & checksum for {filing['file_name']} ({idx} of {total}) — 74%…",
                data={
                    "step_key": self.step_key,
                    "stage": "download",
                    "file_name": filing["file_name"],
                    "assessment_year": filing["assessment_year"],
                    "file_progress": 74,
                },
            )
            try:
                pdf_bytes, checksum = await self.provider.download_itr_document(
                    filing=filing,
                    fault_mode=fault_mode,
                    attempt=attempt,
                    delay=self.delay_for(speed, 0.75),
                )
            except ProviderError as err:
                with db_session() as db:
                    UnderwritingRepository(db).upsert_document(
                        application_id=application_id,
                        document_type="ITR_PDF",
                        assessment_year=filing["assessment_year"],
                        file_name=filing["file_name"],
                        status="FAILED",
                        download_progress=45,
                        error_message=err.message,
                        source_provider=self.provider.provider_name,
                    )
                raise

            with db_session() as db:
                doc = UnderwritingRepository(db).upsert_document(
                    application_id=application_id,
                    document_type="ITR_PDF",
                    assessment_year=filing["assessment_year"],
                    file_name=filing["file_name"],
                    status="DOWNLOADED",
                    download_progress=100,
                    size_bytes=len(pdf_bytes),
                    sha256_checksum=checksum,
                    raw_bytes=pdf_bytes,
                    extraction_status="READY",
                    source_provider=self.provider.provider_name,
                )
                doc_id = doc.id

            pct_done = int((idx / total) * 100)
            step_pct = 15 + int((idx / total) * 35)
            with db_session() as db:
                UnderwritingRepository(db).update_step(
                    application_id,
                    self.step_key,
                    status="IN_PROGRESS",
                    progress_percentage=step_pct,
                    summary={"itd_stage": "download", "downloaded_files": idx, "total_files": total},
                )
            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                task="Downloading ITR documents",
                status="IN_PROGRESS" if idx < total else "COMPLETED",
                progress_percentage=pct_done,
                message=f"Downloaded {idx} of {total} documents ({filing['file_name']}, SHA-256 verified)",
                data={
                    "stage": "download",
                    "stage_status": "COMPLETED" if idx == total else "IN_PROGRESS",
                    "document_id": doc_id,
                    "file_name": filing["file_name"],
                    "assessment_year": filing["assessment_year"],
                    "file_progress": 100,
                    "sha256": checksum[:16],
                },
            )
            downloaded_docs.append(
                {
                    "document_id": doc_id,
                    "file_name": filing["file_name"],
                    "assessment_year": filing["assessment_year"],
                    "size_bytes": len(pdf_bytes),
                    "sha256": checksum,
                }
            )
            evidence_refs.append(f"doc:{filing['file_name']}#sha256={checksum[:12]}")

        return (
            {"gateway": conn["gateway"], "documents": downloaded_docs, "documents_count": len(downloaded_docs)},
            evidence_refs,
            "COMPLETED",
        )
