"""Ephemeral in-memory sessions. Holds the verified (mock) profile; never a raw Aadhaar number."""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any

from .rules_engine import RulesError


@dataclass
class Session:
    id: str
    profile: dict[str, Any] | None = None
    recommended_code: str | None = None
    selected_code: str | None = None
    last_quote_id: str | None = None
    run_counter: int = 0
    otp: dict[str, Any] | None = None  # {"ref", "expires", "sent_at"}: which number the OTP was requested for (hashed) and when
    extra: dict[str, Any] = field(default_factory=dict)


class SessionStore:
    def __init__(self, limit: int = 500) -> None:
        self._items: dict[str, Session] = {}
        self._limit = limit

    def create(self) -> Session:
        if len(self._items) >= self._limit:  # evict the oldest
            self._items.pop(next(iter(self._items)))
        sid = uuid.uuid4().hex
        self._items[sid] = Session(id=sid)
        return self._items[sid]

    def get(self, session_id: str) -> Session:
        s = self._items.get(session_id)
        if s is None:
            raise RulesError("SESSION_NOT_FOUND", "Session expired or unknown. Please start again.", field="session_id",
                             status=404)
        return s
