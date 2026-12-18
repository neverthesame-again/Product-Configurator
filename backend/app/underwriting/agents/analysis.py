"""Agent 6: Financial Analysis Agent.

Executes deterministic Python underwriting calculations (CAGR over elapsed annual intervals,
HLV, HLV Utilisation, PIR, YoY fluctuation detection, affordability checks) and compiles
the 3-year financial summary.
"""
from __future__ import annotations

from typing import Any

from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from ..rules.financial_calculator import compute_financial_indicators
from .base import BaseUnderwritingAgent


class FinancialAnalysisAgent(BaseUnderwritingAgent):
    agent_id = "agent-financial-analysis"
    agent_name = "FinancialAnalysisAgent"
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
            task="Calculating underwriting metrics",
            status="IN_PROGRESS",
            progress_percentage=30,
            message="Computing deterministic 3-year CAGR, indicative HLV, HLV Utilisation, and PIR under rule set uw-fin-v1.0.0",
            data={"stage": "analyse", "stage_status": "IN_PROGRESS"},
        )
        await self.sleep_or_pause(application_id, speed, 0.7)

        with db_session() as db:
            repo = UnderwritingRepository(db)
            app = repo.get_application(application_id)
            if not app:
                raise ValueError(f"Application {application_id} not found")
            customer = repo.get_customer(app.customer_id)
            records = repo.list_financial_records(application_id)
            decoded = [repo.decode_financial_record(r) for r in records]

            analysis = compute_financial_indicators(
                yearly_records=decoded,
                age=customer.age if customer else 40,
                requested_sum_assured=app.requested_sum_assured,
                annual_premium=app.annual_premium,
                hlv_multiplier_override=app.hlv_multiplier,
                declared_annual_income=app.declared_annual_income,
            )

            # Attach computed indicators onto the latest financial record for fast retrieval
            if records:
                records[0].indicators_json = analysis
            repo.update_step(
                application_id,
                self.step_key,
                status="IN_PROGRESS",
                progress_percentage=88,
                summary={"itd_stage": "analyse", "indicators": analysis.get("summary", {})},
            )

        summary = analysis.get("summary") or {}
        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Calculated underwriting metrics",
            status="COMPLETED",
            progress_percentage=75,
            message=(
                f"CAGR {summary.get('income_cagr_pct', 0):+.2f}% · Indicative HLV ₹{int(summary.get('indicative_hlv', 0)):,} · "
                f"HLV Utilisation {summary.get('hlv_utilisation_pct', 0):.2f}% · PIR {summary.get('pir_pct', 0):.2f}%"
            ),
            data={"stage": "analyse", "stage_status": "COMPLETED", "summary": summary},
        )
        await self.sleep_or_pause(application_id, speed, 0.5)

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Compiling financial summary",
            status="IN_PROGRESS",
            progress_percentage=90,
            message="Assembling multi-year financial profile and rule-version provenance metadata",
            data={"stage": "compile", "stage_status": "IN_PROGRESS"},
        )
        await self.sleep_or_pause(application_id, speed, 0.4)

        with db_session() as db:
            UnderwritingRepository(db).update_step(
                application_id,
                self.step_key,
                status="COMPLETED",
                progress_percentage=100,
                summary={
                    "itd_stage": "compile",
                    "itd_authorized": True,
                    "indicators": summary,
                    "rule_version": analysis.get("rule_version"),
                },
            )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Compiled financial summary",
            status="COMPLETED",
            progress_percentage=100,
            message="Income Tax Records verification and deterministic financial analysis completed",
            data={"stage": "compile", "stage_status": "COMPLETED", "rule_version": analysis.get("rule_version")},
        )
        return analysis, [f"rules:{analysis.get('rule_version', 'uw-fin-v1.0.0')}"], "COMPLETED"
