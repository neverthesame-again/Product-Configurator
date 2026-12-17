"""In-memory, per-session event bus that backs the SSE agent trace.

Every event is appended to a history list (so a late or reconnecting subscriber can replay it)
and pushed to each live subscriber's asyncio.Queue.
"""
from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from typing import Any


class _Stream:
    def __init__(self) -> None:
        self.events: list[dict[str, Any]] = []
        self.subscribers: list[asyncio.Queue] = []
        self.next_id = 1


class EventBus:
    def __init__(self, max_events_per_session: int = 2000) -> None:
        self._streams: dict[str, _Stream] = {}
        self._max = max_events_per_session

    def _stream(self, session_id: str) -> _Stream:
        return self._streams.setdefault(session_id, _Stream())

    async def publish(self, session_id: str, event: dict[str, Any]) -> dict[str, Any]:
        stream = self._stream(session_id)
        event = {**event, "id": stream.next_id}
        stream.next_id += 1
        stream.events.append(event)
        if len(stream.events) > self._max:  # ids stay monotonic; only the oldest payloads are dropped
            del stream.events[: len(stream.events) - self._max]
        for q in list(stream.subscribers):
            q.put_nowait(event)
        return event

    def history(self, session_id: str, after: int = 0) -> list[dict[str, Any]]:
        return [e for e in self._stream(session_id).events if e["id"] > after]

    def forget(self, session_id: str) -> None:
        self._streams.pop(session_id, None)

    async def subscribe(self, session_id: str, after: int = 0, once: bool = False,
                        heartbeat: float = 15.0) -> AsyncIterator[dict[str, Any] | None]:
        """Yield replayed events, then live events. Yields None as a heartbeat tick.

        ``once=True`` replays the history and stops (used by tests and debugging).
        """
        stream = self._stream(session_id)
        queue: asyncio.Queue = asyncio.Queue()
        backlog = [e for e in stream.events if e["id"] > after]
        stream.subscribers.append(queue)  # no await between snapshot and registration: nothing is missed
        try:
            for ev in backlog:
                yield ev
            if once:
                return
            last = backlog[-1]["id"] if backlog else after
            while True:
                try:
                    ev = await asyncio.wait_for(queue.get(), timeout=heartbeat)
                except asyncio.TimeoutError:
                    yield None
                    continue
                if ev["id"] <= last:
                    continue
                last = ev["id"]
                yield ev
        finally:
            if queue in stream.subscribers:
                stream.subscribers.remove(queue)
