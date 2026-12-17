"""Synthetic PDF generator and real pypdf deterministic text extractor for ITR documents."""
from __future__ import annotations

import hashlib
import io
import re
from typing import Any

from pypdf import PdfReader


def _pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_synthetic_itr_pdf(record: dict[str, Any]) -> bytes:
    """Create a minimal standards-compliant PDF 1.4 document containing structured synthetic ITR text."""
    lines = [
        "INCOME TAX DEPARTMENT - GOVERNMENT OF INDIA (DEMO SYNTHETIC DOCUMENT)",
        f"Form Type: ITR-1 SAHAJ | Assessment Year: {record['assessment_year']}",
        f"Acknowledgement No: {record['ack_number']} | Filing Status: {record['filing_status']}",
        f"Taxpayer Name: {record['taxpayer_name']} | Masked PAN: {record['masked_pan']}",
        f"Filing Date: {record['filing_date']} | Verification: e-Verified via Aadhaar OTP (Mock)",
        "--- INCOME DETAILS (INR) ---",
        f"Gross Total Income: {int(record['gross_total_income'])}",
        f"Taxable Income: {int(record['taxable_income'])}",
        f"Total Deductions: {int(record['total_deductions'])}",
        f"Salary Income: {int(record['income_sources'].get('Salary', 0))}",
        f"Income From Other Sources: {int(record['income_sources'].get('Other Sources', 0))}",
        f"Capital Gains: {int(record['income_sources'].get('Capital Gains', 0))}",
        "--- DEDUCTIONS BREAKDOWN (INR) ---",
        f"Section 80C: {int(record['deductions_breakdown'].get('80C', 0))}",
        f"Section 80D: {int(record['deductions_breakdown'].get('80D', 0))}",
        f"Section 80CCD_1B: {int(record['deductions_breakdown'].get('80CCD(1B)', 0))}",
        "--- FINANCIAL DISCLOSURES ---",
        f"Disclosures: {'; '.join(record.get('financial_disclosures', []))}",
        "Environment Notice: DEMO SYNTHETIC DATA ONLY. NOT AN OFFICIAL TAX RECORD.",
    ]

    stream_cmds = ["BT", "/F1 10 Tf", "40 760 Td", "16 TL"]
    for idx, line in enumerate(lines):
        esc = _pdf_escape(line)
        stream_cmds.append(f"({esc}) Tj" if idx == 0 else f"T* ({esc}) Tj")
    stream_cmds.append("ET")
    stream_bytes = ("\n".join(stream_cmds) + "\n").encode("latin-1", errors="replace")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii") + stream_bytes + b"endstream\nendobj\n",
    ]

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)

    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return buf.getvalue()


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_text_from_pdf(pdf_bytes: bytes) -> str:
    """Extract raw text from PDF bytes using pypdf."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    chunks: list[str] = []
    for page in reader.pages:
        chunks.append(page.extract_text() or "")
    return "\n".join(chunks)


def parse_itr_text(raw_text: str, fallback_ay: str = "") -> dict[str, Any]:
    """Deterministically parse structured ITR fields from extracted PDF text."""
    def _num(pattern: str, default: float = 0.0) -> float:
        m = re.search(pattern, raw_text, flags=re.IGNORECASE)
        if not m:
            return default
        cleaned = m.group(1).replace(",", "").strip()
        try:
            return float(cleaned)
        except ValueError:
            return default

    def _str(pattern: str, default: str = "") -> str:
        m = re.search(pattern, raw_text, flags=re.IGNORECASE)
        return m.group(1).strip() if m else default

    ay = _str(r"Assessment Year:\s*([^\n|]+)", fallback_ay)
    filing_status = _str(r"Filing Status:\s*([^\n|]+)", "Filed")
    ack_no = _str(r"Acknowledgement No:\s*([^\n|]+)", "")
    gross = _num(r"Gross Total Income:\s*([\d,]+(?:\.\d+)?)")
    taxable = _num(r"Taxable Income:\s*([\d,]+(?:\.\d+)?)")
    total_ded = _num(r"Total Deductions:\s*([\d,]+(?:\.\d+)?)")

    salary = _num(r"Salary Income:\s*([\d,]+(?:\.\d+)?)")
    other_sources = _num(r"Income From Other Sources:\s*([\d,]+(?:\.\d+)?)")
    cap_gains = _num(r"Capital Gains:\s*([\d,]+(?:\.\d+)?)")

    sec_80c = _num(r"Section 80C:\s*([\d,]+(?:\.\d+)?)")
    sec_80d = _num(r"Section 80D:\s*([\d,]+(?:\.\d+)?)")
    sec_nps = _num(r"Section 80CCD_1B:\s*([\d,]+(?:\.\d+)?)")

    disclosures_raw = _str(r"Disclosures:\s*([^\n]+)", "")
    disclosures = [d.strip() for d in disclosures_raw.split(";") if d.strip()]

    anomalies: list[str] = []
    if taxable > gross and gross > 0:
        anomalies.append("Taxable income exceeds gross total income.")
    if gross == 0:
        anomalies.append("Gross total income could not be extracted from document.")

    return {
        "assessment_year": ay,
        "ack_number": ack_no,
        "filing_status": filing_status,
        "gross_total_income": gross,
        "taxable_income": taxable,
        "total_deductions": total_ded,
        "income_sources": {
            "Salary": salary,
            "Other Sources": other_sources,
            "Capital Gains": cap_gains,
        },
        "deductions_breakdown": {
            "80C": sec_80c,
            "80D": sec_80d,
            "80CCD(1B)": sec_nps,
        },
        "financial_disclosures": disclosures,
        "anomalies": anomalies,
        "extraction_confidence": 0.98 if not anomalies else 0.72,
    }
