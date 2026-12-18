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


def bancs_domain_services_url() -> str:
    return os.getenv(
        "BANCS_DOMAIN_SERVICES_URL",
        "https://192.168.65.1:27000/DomainServices/17.4",
    ).rstrip("/")


def bancs_verify_ssl() -> bool:
    return os.getenv("BANCS_VERIFY_SSL", "false").strip().lower() == "true"


def bancs_timeout_seconds() -> float:
    return float(os.getenv("BANCS_TIMEOUT_SECONDS", "6.0"))


def bancs_live_enabled() -> bool:
    return os.getenv("BANCS_DISABLE_LIVE", "false").strip().lower() != "true"


def bancs_demo_fallback_enabled() -> bool:
    return os.getenv("BANCS_DEMO_FALLBACK", "true").strip().lower() != "false"
