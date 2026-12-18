"""Agent 2: Consent Management Agent.

Verifies customer identity and explicit, unexpired, non-revoked consent records.
Never generates, assumes, or silently approves customer consent.
"""
from __future__ import annotations

from typing import Any

from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from .base import BaseUnderwritingAgent

REQUIRED_CONSENTS = ("UNDERWRITING_PROCESSING", "ABHA_MEDICAL", "ITR_ACCESS")


class ConsentManagementAgent(BaseUnderwritingAgent):
    agent_id = "agent-consent"
    agent_name = "ConsentManagementAgent"
    step_key = "basic_details_consents"
    max_retries = 0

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

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="Validating customer identity & consents",
            status="IN_PROGRESS",
            progress_percentage=30,
            message="Verifying consent scope, purpose, expiry, and revocation status against consent ledger",
        )
        await self.sleep_or_pause(application_id, speed, 0.5)

        consent_matrix: dict[str, bool] = {}
        consent_artifacts: dict[str, str] = {}
        missing: list[str] = []
        evidence: list[str] = []

        with db_session() as db:
            repo = UnderwritingRepository(db)
            app = repo.get_application(application_id)
            if not app:
                raise ValueError(f"Application {application_id} not found")
            customer = repo.get_customer(app.customer_id)
            customer_verified = bool(customer and customer.status == "VERIFIED")

            for ctype in REQUIRED_CONSENTS:
                active = repo.get_active_consent(application_id, ctype)
                if fault_mode == "expired_consent" and ctype == "ITR_ACCESS":
                    active = None
                if active:
                    consent_matrix[ctype] = True
                    consent_artifacts[ctype] = active.artifact_hash
                    evidence.append(f"consent:{ctype}#{active.artifact_hash[:12]}")
                else:
                    consent_matrix[ctype] = False
                    missing.append(ctype)

            repo.log_audit(
                actor_subject="agent-consent",
                actor_role="agent",
                action="CONSENT_VERIFICATION",
                resource_type="underwriting_application",
                resource_id=application_id,
                application_id=application_id,
                outcome="SUCCESS" if not missing else "BLOCKED",
                details={"consent_matrix": consent_matrix, "missing": missing},
            )

            if not customer_verified or missing:
                repo.update_step(
                    application_id,
                    self.step_key,
                    status="REQUIRES_USER_ACTION",
                    progress_percentage=60,
                    summary={"consent_matrix": consent_matrix, "missing_consents": missing},
                    error_message=f"Explicit customer consent required for: {', '.join(missing)}",
                )
            else:
                repo.update_step(
                    application_id,
                    self.step_key,
                    status="COMPLETED",
                    progress_percentage=100,
                    summary={"consent_matrix": consent_matrix, "customer_verified": True},
                )

        if missing:
            self.emit(
                application_id=application_id,
                execution_id=execution_id,
                event_type="AGENT_ACTION_REQUIRED",
                task="Consent verification blocked",
                status="REQUIRES_USER_ACTION",
                progress_percentage=60,
                message=f"Downstream retrieval blocked — missing active consent(s): {', '.join(missing)}",
                data={"consent_matrix": consent_matrix, "missing_consents": missing},
            )
            return (
                {
                    "customer_verified": customer_verified,
                    "consent_matrix": consent_matrix,
                    "consent_artifacts": consent_artifacts,
                    "missing_consents": missing,
                },
                evidence,
                "REQUIRES_USER_ACTION",
            )

        self.emit(
            application_id=application_id,
            execution_id=execution_id,
            task="All required consents verified",
            status="COMPLETED",
            progress_percentage=100,
            message="Verified active, unexpired consents for Underwriting, ABHA Medical Records, and ITR Access",
            data={"consent_matrix": consent_matrix},
        )
        return (
            {
                "customer_verified": True,
                "consent_matrix": consent_matrix,
                "consent_artifacts": consent_artifacts,
                "missing_consents": [],
            },
            evidence,
            "COMPLETED",
        )
