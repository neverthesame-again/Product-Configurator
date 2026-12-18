"""Persistent event publisher & async SSE broker supporting reconnection via Last-Event-ID."""
from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from collections.abc import AsyncIterator
from typing import Any

from ..models.database import db_session
from ..models.entities import AgentExecutionEvent
from ..repositories.repo import UnderwritingRepository


def serialize_event(ev: AgentExecutionEvent) -> dict[str, Any]:
    return {
        "id": str(ev.sequence_no),
        "sequence_no": ev.sequence_no,
        "event_type": ev.event_type,
        "application_id": ev.application_id,
        "execution_id": ev.execution_id,
        "agent_name": ev.agent_name,
        "task": ev.task,
        "description": ev.description,
        "status": ev.status,
        "progress_percentage": ev.progress_percentage,
        "message": ev.message,
        "timestamp": ev.created_at.isoformat() if ev.created_at else "",
        "data": ev.payload_json or {},
    }


class UnderwritingEventBroker:
    """Writes every agent event to DB and fans out live payloads to SSE subscribers."""

    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = defaultdict(set)

    def publish(
        self,
        *,
        application_id: str,
        agent_name: str,
        task: str,
        status: str,
        progress_percentage: int,
        message: str,
        event_type: str = "AGENT_PROGRESS",
        description: str = "",
        execution_id: str | None = None,
        data: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        with db_session() as db:
            repo = UnderwritingRepository(db)
            ev = repo.append_event(
                application_id=application_id,
                execution_id=execution_id,
                event_type=event_type,
                agent_name=agent_name,
                task=task,
                description=description or message,
                status=status,
                progress_percentage=progress_percentage,
                message=message,
                payload=data or {},
            )
            serialized = serialize_event(ev)

        for queue in list(self._subscribers.get(application_id, ())):
            try:
                queue.put_nowait(serialized)
            except asyncio.QueueFull:
                pass
        return serialized

    async def subscribe(
        self,
        application_id: str,
        *,
        after_seq: int = 0,
        once: bool = False,
        heartbeat_seconds: float = 15.0,
    ) -> AsyncIterator[str]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=256)
        self._subscribers[application_id].add(queue)
        last_sent = after_seq
        try:
            # 1. Replay persisted events after Last-Event-ID / ?after=
            with db_session() as db:
                repo = UnderwritingRepository(db)
                backlog = [serialize_event(ev) for ev in repo.list_events(application_id, after_seq=after_seq)]
            for item in backlog:
                last_sent = max(last_sent, int(item["sequence_no"]))
                yield self._format_sse(item)

            if once:
                return

            # 2. Stream live events with periodic keepalive comments
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=heartbeat_seconds)
                    if int(item["sequence_no"]) <= last_sent:
                        continue
                    last_sent = int(item["sequence_no"])
                    yield self._format_sse(item)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            self._subscribers[application_id].discard(queue)
            if not self._subscribers[application_id]:
                self._subscribers.pop(application_id, None)

    @staticmethod
    def _format_sse(event: dict[str, Any]) -> str:
        payload = json.dumps(event, ensure_ascii=False)
        return f"id: {event['sequence_no']}\nevent: {event['event_type']}\ndata: {payload}\n\n"


event_broker = UnderwritingEventBroker()
