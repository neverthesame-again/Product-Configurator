"""Correlation ID propagation across API requests, LangGraph agents, DB records, and audit logs."""
from __future__ import annotations

import contextvars
import uuid

_correlation_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("correlation_id", default="")


def get_correlation_id() -> str:
    cid = _correlation_id_var.get()
    if not cid:
        cid = str(uuid.uuid4())
        _correlation_id_var.set(cid)
    return cid


def set_correlation_id(correlation_id: str | None) -> str:
    cid = (correlation_id or "").strip() or str(uuid.uuid4())
    _correlation_id_var.set(cid)
    return cid
