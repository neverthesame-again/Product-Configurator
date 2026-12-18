"""Agent 5: Financial Extraction Agent.

Reads downloaded encrypted ITR PDFs, extracts text deterministically via pypdf,
sanitizes untrusted document content against prompt injection, validates with Pydantic,
and persists encrypted FinancialRecord entities across assessment years.
"""
from __future__ import annotations

from typing import Any

from ..integrations.llm_provider import sanitize_untrusted_text
from ..integrations.pdf_utils import extract_text_from_pdf, parse_itr_text
from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from ..schemas.contracts import ExtractedITRYear
from .base import BaseUnderwritingAgent


class FinancialExtractionAgent(BaseUnderwritingAgent):
    agent_id = "agent-financial-extraction"
    agent_name = "FinancialExtractionAgent"
    step_key = "income_tax_records"
    max_retries = 1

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

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Extracting financial information",
            status="IN_PROGRESS",
            progress_percentage=15,
            message="Parsing downloaded ITR PDFs via deterministic PDF extraction & schema validation",
            data={"stage": "extract", "stage_status": "IN_PROGRESS"},
        )
        await self.sleep_or_pause(application_id, speed, 0.6)

        with db_session() as db:
            repo = UnderwritingRepository(db)
            docs = [d for d in repo.list_documents(application_id) if d.document_type == "ITR_PDF" and d.status == "DOWNLOADED"]
            doc_payloads = [
                (d.id, d.file_name, d.assessment_year or "", d.sha256_checksum, repo.get_document_bytes(d))
                for d in docs
            ]

        extracted_years: list[dict[str, Any]] = []
        evidence_refs: list[str] = []
        injection_warnings: list[str] = []
        total = max(len(doc_payloads), 1)

        for idx, (doc_id, file_name, ay, checksum, raw_bytes) in enumerate(doc_payloads, start=1):
            await self.sleep_or_pause(application_id, speed, 0.5)
            raw_text = extract_text_from_pdf(raw_bytes) if raw_bytes else ""
            safe_text, flags = sanitize_untrusted_text(raw_text)
            injection_warnings.extend(flags)
            parsed = parse_itr_text(safe_text, fallback_ay=ay)

            validated = ExtractedITRYear(
                assessment_year=parsed["assessment_year"] or ay,
                gross_total_income=parsed["gross_total_income"],
                taxable_income=parsed["taxable_income"],
                total_deductions=parsed["total_deductions"],
                filing_status=parsed["filing_status"],
                income_sources=parsed["income_sources"],
                deductions_breakdown=parsed["deductions_breakdown"],
                financial_disclosures=parsed["financial_disclosures"],
                extraction_confidence=parsed["extraction_confidence"],
                source_reference=f"doc:{file_name}#sha256={checksum[:12]}",
                anomalies=parsed["anomalies"],
            )

            with db_session() as db:
                repo = UnderwritingRepository(db)
                repo.save_financial_record(
                    application_id=application_id,
                    document_id=doc_id,
                    assessment_year=validated.assessment_year,
                    gross_total_income=validated.gross_total_income,
                    taxable_income=validated.taxable_income,
                    total_deductions=validated.total_deductions,
                    filing_status=validated.filing_status,
                    extraction_confidence=validated.extraction_confidence,
                    full_payload=validated.model_dump(),
                )
                doc_row = next((d for d in repo.list_documents(application_id) if d.id == doc_id), None)
                if doc_row:
                    doc_row.extraction_status = "EXTRACTED"
                repo.update_step(
                    application_id,
                    self.step_key,
                    status="IN_PROGRESS",
                    progress_percentage=50 + int((idx / total) * 25),
                    summary={"itd_stage": "extract", "extracted_years": idx},
                )

            extracted_years.append(validated.model_dump())
            evidence_refs.append(validated.source_reference)

            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                task="Extracting financial information",
                status="IN_PROGRESS" if idx < total else "COMPLETED",
                progress_percentage=int((idx / total) * 100),
                message=f"Extracted & validated {validated.assessment_year}: Gross ₹{int(validated.gross_total_income):,}, Taxable ₹{int(validated.taxable_income):,}",
                data={
                    "stage": "extract",
                    "stage_status": "COMPLETED" if idx == total else "IN_PROGRESS",
                    "assessment_year": validated.assessment_year,
                    "confidence": validated.extraction_confidence,
                },
            )

        return (
            {
                "extracted_years": extracted_years,
                "records_count": len(extracted_years),
                "injection_warnings": injection_warnings,
            },
            evidence_refs,
            "COMPLETED",
        )
