"""Agent base classes: context, result and the shared event / tool-call helpers."""
from __future__ import annotations

import asyncio
import inspect
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable

from ..config import step_delay
from ..services.event_bus import EventBus
from ..services.sessions import Session


def jsonable(obj: Any) -> Any:
    """Round-trip through JSON so event payloads are always serialisable."""
    return json.loads(json.dumps(obj, default=str))


@dataclass
class AgentResult:
    agent: str
    ok: bool
    summary: str
    output: dict[str, Any]
    warnings: list[str] = field(default_factory=list)


@dataclass
class AgentContext:
    session: Session
    bus: EventBus
    run_id: str
    inputs: dict[str, Any]
    results: dict[str, AgentResult] = field(default_factory=dict)

    async def emit(self, agent: str, type_: str, message: str, data: dict[str, Any] | None = None,
                   step: str | None = None, step_status: str | None = None) -> dict[str, Any]:
        event = {
            "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
            "run": self.run_id,
            "agent": agent,
            "type": type_,
            "message": message,
            "data": jsonable(data) if data is not None else None,
            "step": step,
            "step_status": step_status,
        }
        return await self.bus.publish(self.session.id, event)


async def pause() -> None:
    delay = step_delay()
    if delay > 0:
        await asyncio.sleep(delay)


class BaseAgent:
    name: str = "Agent"
    goal: str = ""
    label: str = ""
    step_id: str = ""
    tools: list[str] = []

    async def run(self, ctx: AgentContext) -> AgentResult:  # pragma: no cover - interface
        raise NotImplementedError

    async def think(self, ctx: AgentContext, message: str, data: dict[str, Any] | None = None) -> None:
        await ctx.emit(self.name, "THINKING", message, data, step=self.step_id)
        await pause()

    async def tool(self, ctx: AgentContext, tool_name: str, args: dict[str, Any], fn: Callable[[], Any],
                   summary: Callable[[Any], str] | None = None) -> Any:
        """Emit TOOL_CALL, run the (sync or async) tool, emit TOOL_RESULT, return the result."""
        await ctx.emit(self.name, "TOOL_CALL", f"Calling {tool_name}()", {"tool": tool_name, "input": args}, step=self.step_id)
        await pause()
        result = fn()
        if inspect.isawaitable(result):
            result = await result
        message = summary(result) if summary else f"{tool_name} returned"
        await ctx.emit(self.name, "TOOL_RESULT", message, {"tool": tool_name, "output": result}, step=self.step_id)
        return result

    async def finish(self, ctx: AgentContext, message: str, data: dict[str, Any] | None = None, warn: bool = False) -> None:
        """Final event of this agent's step: ticks the plan to done (or warning)."""
        await ctx.emit(self.name, "WARNING" if warn else "DECISION", message, data, step=self.step_id,
                       step_status="warning" if warn else "done")
