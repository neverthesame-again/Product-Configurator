"""Base agent abstraction with DB execution tracking, timeouts, retries, pause support, and SSE progress events."""
from __future__ import annotations

import asyncio
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any

from ..core.config import agent_node_timeout_seconds, agent_step_delay_base
from ..events.broker import event_broker
from ..integrations.itd_provider import ProviderError
from ..models.database import db_session
from ..repositories.repo import UnderwritingRepository
from ..schemas.contracts import AgentExecutionResult


class WorkflowPausedSignal(Exception):
    """Raised cleanly when an operator pauses an in-flight workflow."""


class BaseUnderwritingAgent(ABC):
    agent_id: str = "agent-base"
    agent_name: str = "BaseUnderwritingAgent"
    step_key: str = "basic_details_consents"
    max_retries: int = 2

    def delay_for(self, simulation_speed: float, multiplier: float = 1.0) -> float:
        base = agent_step_delay_base()
        if base <= 0:
            return 0.0
        speed = max(0.25, float(simulation_speed or 1.0))
        return round((base * multiplier) / speed, 3)

    async def sleep_or_pause(self, application_id: str, simulation_speed: float, multiplier: float = 1.0) -> None:
        """Pause cleanly if user toggled Pause, otherwise apply simulation-speed delay."""
        delay = self.delay_for(simulation_speed, multiplier)
        if delay > 0:
            await asyncio.sleep(delay)
        with db_session() as db:
            app = UnderwritingRepository(db).get_application(application_id)
            if app and app.is_paused:
                raise WorkflowPausedSignal(f"Workflow paused during {self.agent_name}")

    def emit(
        self,
        *,
        application_id: str,
        execution_id: str,
        task: str,
        status: str,
        progress_percentage: int,
        message: str,
        event_type: str = "AGENT_PROGRESS",
        description: str = "",
        data: dict[str, Any] | None = None,
    ) -> None:
        event_broker.publish(
            application_id=application_id,
            execution_id=execution_id,
            event_type=event_type,
            agent_name=self.agent_name,
            task=task,
            description=description or message,
            status=status,
            progress_percentage=progress_percentage,
            message=message,
            data=data,
        )

    @abstractmethod
    async def execute_task(
        self,
        *,
        application_id: str,
        workflow_id: str,
        execution_id: str,
        state: dict[str, Any],
        attempt: int,
    ) -> tuple[dict[str, Any], list[str], str]:
        """Run agent work and return (output_dict, evidence_references, final_status)."""

    async def run(
        self,
        *,
        application_id: str,
        workflow_id: str,
        state: dict[str, Any],
        attempt_offset: int = 0,
    ) -> AgentExecutionResult:
        started_at = datetime.now(timezone.utc)
        with db_session() as db:
            repo = UnderwritingRepository(db)
            ex = repo.create_execution(
                application_id=application_id,
                workflow_id=workflow_id,
                agent_id=self.agent_id,
                agent_name=self.agent_name,
                step_key=self.step_key,
                input_data={"fault_mode": state.get("fault_mode", "none"), "step_key": self.step_key},
                attempt_number=1 + attempt_offset,
                max_retries=self.max_retries,
            )
            execution_id = ex.id

        errors: list[str] = []
        last_output: dict[str, Any] = {}
        evidence_refs: list[str] = []

        for attempt in range(1, self.max_retries + 2):
            try:
                output, evidence_refs, final_status = await asyncio.wait_for(
                    self.execute_task(
                        application_id=application_id,
                        workflow_id=workflow_id,
                        execution_id=execution_id,
                        state=state,
                        attempt=attempt + attempt_offset,
                    ),
                    timeout=agent_node_timeout_seconds(),
                )
                last_output = output
                completed_at = datetime.now(timezone.utc)
                pct = 100 if final_status == "COMPLETED" else (50 if final_status == "REQUIRES_USER_ACTION" else 0)
                with db_session() as db:
                    UnderwritingRepository(db).update_execution(
                        execution_id,
                        status=final_status,
                        progress_percentage=pct,
                        output=output,
                        errors=errors,
                        evidence_references=evidence_refs,
                        completed=True,
                    )
                return AgentExecutionResult(
                    agent_id=self.agent_id,
                    agent_name=self.agent_name,
                    execution_id=execution_id,
                    workflow_id=workflow_id,
                    status=final_status,  # type: ignore[arg-type]
                    progress_percentage=pct,
                    started_at=started_at,
                    completed_at=completed_at,
                    output=output,
                    errors=errors,
                    evidence_references=evidence_refs,
                )
            except WorkflowPausedSignal as paused:
                with db_session() as db:
                    UnderwritingRepository(db).update_execution(
                        execution_id,
                        status="PAUSED",
                        progress_percentage=50,
                        output={"paused_reason": str(paused)},
                        errors=errors,
                        completed=False,
                    )
                self.emit(
                    application_id=application_id,
                    execution_id=execution_id,
                    event_type="WORKFLOW_PAUSED",
                    task=f"{self.agent_name} paused",
                    status="PAUSED",
                    progress_percentage=50,
                    message=str(paused),
                )
                return AgentExecutionResult(
                    agent_id=self.agent_id,
                    agent_name=self.agent_name,
                    execution_id=execution_id,
                    workflow_id=workflow_id,
                    status="PAUSED",
                    progress_percentage=50,
                    started_at=started_at,
                    completed_at=None,
                    output={"paused_reason": str(paused)},
                    errors=errors,
                    evidence_references=evidence_refs,
                )
            except (ProviderError, asyncio.TimeoutError) as exc:
                is_timeout = isinstance(exc, asyncio.TimeoutError)
                retryable = True if is_timeout else exc.retryable
                err_msg = f"Execution timed out after {agent_node_timeout_seconds()}s" if is_timeout else f"[{exc.code}] {exc.message}"
                errors.append(err_msg)

                if retryable and attempt <= self.max_retries:
                    self.emit(
                        application_id=application_id,
                        execution_id=execution_id,
                        event_type="AGENT_RETRY",
                        task=f"Retrying {self.agent_name}",
                        status="IN_PROGRESS",
                        progress_percentage=25 * attempt,
                        message=f"{err_msg} — automatic retry {attempt}/{self.max_retries}",
                        data={"attempt": attempt, "max_retries": self.max_retries, "error": err_msg},
                    )
                    backoff = self.delay_for(float(state.get("simulation_speed", 1.0)), multiplier=0.7 * attempt)
                    if backoff > 0:
                        await asyncio.sleep(backoff)
                    continue

                completed_at = datetime.now(timezone.utc)
                with db_session() as db:
                    repo = UnderwritingRepository(db)
                    repo.update_execution(
                        execution_id,
                        status="FAILED",
                        progress_percentage=0,
                        output=last_output,
                        errors=errors,
                        evidence_references=evidence_refs,
                        completed=True,
                    )
                    repo.update_step(
                        application_id,
                        self.step_key,
                        status="FAILED",
                        error_message=err_msg,
                    )
                self.emit(
                    application_id=application_id,
                    execution_id=execution_id,
                    event_type="AGENT_ERROR",
                    task=f"{self.agent_name} failed",
                    status="FAILED",
                    progress_percentage=0,
                    message=err_msg,
                    data={"errors": errors, "retryable": retryable, "execution_id": execution_id},
                )
                return AgentExecutionResult(
                    agent_id=self.agent_id,
                    agent_name=self.agent_name,
                    execution_id=execution_id,
                    workflow_id=workflow_id,
                    status="FAILED",
                    progress_percentage=0,
                    started_at=started_at,
                    completed_at=completed_at,
                    output=last_output,
                    errors=errors,
                    evidence_references=evidence_refs,
                )
            except Exception as exc:
                err_msg = f"Unexpected agent error: {exc}"
                errors.append(err_msg)
                completed_at = datetime.now(timezone.utc)
                with db_session() as db:
                    repo = UnderwritingRepository(db)
                    repo.update_execution(
                        execution_id,
                        status="FAILED",
                        progress_percentage=0,
                        output=last_output,
                        errors=errors,
                        completed=True,
                    )
                    repo.update_step(application_id, self.step_key, status="FAILED", error_message=err_msg)
                self.emit(
                    application_id=application_id,
                    execution_id=execution_id,
                    event_type="AGENT_ERROR",
                    task=f"{self.agent_name} failed",
                    status="FAILED",
                    progress_percentage=0,
                    message=err_msg,
                    data={"errors": errors, "execution_id": execution_id},
                )
                return AgentExecutionResult(
                    agent_id=self.agent_id,
                    agent_name=self.agent_name,
                    execution_id=execution_id,
                    workflow_id=workflow_id,
                    status="FAILED",
                    progress_percentage=0,
                    started_at=started_at,
                    completed_at=completed_at,
                    output=last_output,
                    errors=errors,
                    evidence_references=evidence_refs,
                )
        raise RuntimeError("Unreachable retry loop exit")
