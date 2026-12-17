"""Pydantic v2 request / event models."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class SessionOut(BaseModel):
    session_id: str


class AadhaarOtpIn(BaseModel):
    session_id: str
    aadhaar: str = Field(min_length=1, max_length=20)


class AadhaarFetchIn(BaseModel):
    session_id: str
    aadhaar: str = Field(min_length=1, max_length=20)
    otp: str = Field(min_length=1, max_length=10)


class ProductSelectIn(BaseModel):
    session_id: str
    product_code: str


class SuggestIn(BaseModel):
    session_id: str
    product_code: str
    income_band: str | None = None  # preferred: the salary range chosen in the UI
    annual_income: int | None = Field(default=None, gt=0, le=10_000_000_000)  # plain number, for API clients


class QuoteIn(BaseModel):
    session_id: str
    aadhaar_ref: str
    product_code: str
    diseases: list[str] = Field(default_factory=list)
    income_band: str | None = None
    annual_income: int | None = Field(default=None, gt=0, le=10_000_000_000)
    smoker: bool
    sum_assured: int = Field(gt=0, le=100_000_000_000)
    policy_term: int = Field(gt=0, le=100)
    ppt: str
    mode: str
    existing_premiums: int = Field(default=0, ge=0)


class AskIn(BaseModel):
    session_id: str
    question: str = Field(min_length=1, max_length=500)
    quote_id: str | None = None


EventType = Literal["PLAN", "THINKING", "TOOL_CALL", "TOOL_RESULT", "DECISION", "WARNING", "DONE"]


class AgentEvent(BaseModel):
    """Shape of every SSE event. ``step`` / ``step_status`` / ``run`` are additive fields that let the
    UI tick the plan through pending -> running -> done / warning."""

    id: int
    ts: str
    run: str
    agent: str
    type: EventType
    message: str
    data: dict[str, Any] | None = None
    step: str | None = None
    step_status: Literal["running", "done", "warning"] | None = None
