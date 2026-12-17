"""Agent 1: Underwriting Orchestrator Agent.

Coordinates the LangGraph workflow, tracks background tasks cleanly, prevents duplicate
concurrent runs on the same application, and supports targeted single-agent retries.
"""
from __future__ import annotations

import asyncio
from typing import Any

from ..core.correlation import get_correlation_id
from ..events.broker import event_broker
from ..models.database import db_session
from ..orchestration.graph import (
    _analysis_agent,
    _consent_agent,
    _extraction_agent,
    _itr_agent,
    _medical_agent,
    _questionnaire_agent,
    _recommendation_agent,
    _risk_agent,
    underwriting_graph,
)
from ..repositories.repo import UnderwritingRepository
from .base import BaseUnderwritingAgent

AGENT_REGISTRY: dict[str, BaseUnderwritingAgent] = {
    "ConsentManagementAgent": _consent_agent,
    "MedicalRecordsAgent": _medical_agent,
    "IncomeTaxRetrievalAgent": _itr_agent,
    "FinancialExtractionAgent": _extraction_agent,
    "FinancialAnalysisAgent": _analysis_agent,
    "QuestionnaireAgent": _questionnaire_agent,
    "RiskAssessmentAgent": _risk_agent,
    "UnderwritingRecommendationAgent": _recommendation_agent,
}


class UnderwritingOrchestratorAgent:
    agent_id = "agent-orchestrator"
    agent_name = "UnderwritingOrchestratorAgent"

    def __init__(self) -> None:
        self._active_tasks: dict[str, asyncio.Task[Any]] = {}

    def is_running(self, application_id: str) -> bool:
        t = self._active_tasks.get(application_id)
        return bool(t and not t.done())

    async def execute_workflow(
        self,
        application_id: str,
        *,
        simulation_speed: float = 1.0,
        fault_mode: str = "none",
    ) -> dict[str, Any]:
        with db_session() as db:
            repo = UnderwritingRepository(db)
            app = repo.get_application(application_id)
            if not app:
                raise ValueError(f"Application {application_id} not found")
            app.is_paused = False
            app.simulation_speed = simulation_speed
            app.fault_mode = fault_mode
            app.status = "IN_PROGRESS"
            wf_id = app.workflow_id

        event_broker.publish(
            application_id=application_id,
            event_type="WORKFLOW_STARTED",
            agent_name=self.agent_name,
            task="Orchestrating underwriting workflow",
            status="IN_PROGRESS",
            progress_percentage=5,
            message=f"LangGraph orchestrator started (speed={simulation_speed}x, fault_mode={fault_mode})",
            data={"workflow_id": wf_id, "simulation_speed": simulation_speed, "fault_mode": fault_mode},
        )

        initial_state = {
            "application_id": application_id,
            "workflow_id": wf_id,
            "correlation_id": get_correlation_id(),
            "simulation_speed": simulation_speed,
            "fault_mode": fault_mode,
            "halted": False,
            "halt_reason": "",
        }
        final_state = await underwriting_graph.ainvoke(initial_state)
        return dict(final_state)

    def launch_workflow_background(
        self,
        application_id: str,
        *,
        simulation_speed: float = 1.0,
        fault_mode: str = "none",
    ) -> None:
        if self.is_running(application_id):
            return
        task = asyncio.create_task(
            self.execute_workflow(application_id, simulation_speed=simulation_speed, fault_mode=fault_mode)
        )
        self._active_tasks[application_id] = task
        task.add_done_callback(lambda _t: self._active_tasks.pop(application_id, None))

    async def retry_execution(self, execution_id: str) -> dict[str, Any]:
        with db_session() as db:
            repo = UnderwritingRepository(db)
            ex = repo.get_execution(execution_id)
            if not ex:
                raise ValueError(f"Execution {execution_id} not found")
            app = repo.get_application(ex.application_id)
            if not app:
                raise ValueError(f"Application {ex.application_id} not found")
            app.fault_mode = "none"  # Clear injected fault on manual retry so recovery succeeds
            app.is_paused = False
            app_id = app.id
            wf_id = app.workflow_id
            agent_name = ex.agent_name
            attempt_offset = ex.attempt_number
            speed = app.simulation_speed

        agent = AGENT_REGISTRY.get(agent_name)
        if not agent:
            raise ValueError(f"Unsupported retry agent: {agent_name}")

        event_broker.publish(
            application_id=app_id,
            event_type="AGENT_RETRY",
            agent_name=self.agent_name,
            task=f"Manual retry triggered for {agent_name}",
            status="IN_PROGRESS",
            progress_percentage=10,
            message=f"Retrying {agent_name} (previous execution {execution_id[:8]})",
            data={"retried_execution_id": execution_id},
        )
        res = await agent.run(
            application_id=app_id,
            workflow_id=wf_id,
            state={"application_id": app_id, "workflow_id": wf_id, "simulation_speed": speed, "fault_mode": "none"},
            attempt_offset=attempt_offset,
        )
        # Continue downstream LangGraph nodes if the retried agent succeeded
        if res.status == "COMPLETED":
            await self.execute_workflow(app_id, simulation_speed=speed, fault_mode="none")
        return res.model_dump()


orchestrator_agent = UnderwritingOrchestratorAgent()
