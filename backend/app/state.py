"""Process-wide singletons (demo scale: one worker, in-memory sessions and events)."""
from __future__ import annotations

from .agents.orchestrator import Orchestrator
from .services.event_bus import EventBus
from .services.sessions import SessionStore

bus = EventBus()
sessions = SessionStore()
orchestrator = Orchestrator(bus)
