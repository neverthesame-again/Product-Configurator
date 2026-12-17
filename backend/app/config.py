"""Runtime settings, read from the environment at call time so tests can override them."""
from __future__ import annotations

import os
from pathlib import Path

_DEFAULT_DB = Path(__file__).resolve().parent / "data" / "runtime" / "quotes.db"


def latency_enabled() -> bool:
    """Simulated eKYC / agent latency. Set AGENT_LATENCY=off in tests."""
    return os.getenv("AGENT_LATENCY", "on").lower() != "off"


def step_delay() -> float:
    """Short pause between agent events so the live trace is readable in the UI."""
    return float(os.getenv("AGENT_STEP_DELAY", "0.2")) if latency_enabled() else 0.0


def llm_explain_enabled() -> bool:
    return os.getenv("LLM_EXPLAIN", "false").strip().lower() == "true"


def quote_db_path() -> Path:
    return Path(os.getenv("QUOTE_DB", str(_DEFAULT_DB)))


def aadhaar_hash_salt() -> str:
    return os.getenv("AADHAAR_HASH_SALT", "demo-only-salt")


def cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    return [o.strip() for o in raw.split(",") if o.strip()]
