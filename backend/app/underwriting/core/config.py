"""Runtime configuration for the Agentic Underwriting backend.

Reads environment variables at call time so tests and deployments can override
database URLs, OIDC settings, LLM providers, encryption keys, and demo speeds.
"""
from __future__ import annotations

import base64
import hashlib
import os
from pathlib import Path

_DEFAULT_SQLITE = Path(__file__).resolve().parents[2] / "data" / "runtime" / "underwriting.db"


def environment_mode() -> str:
    return os.getenv("UNDERWRITING_ENV", "DEMO")


def database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        return url
    _DEFAULT_SQLITE.parent.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{_DEFAULT_SQLITE.as_posix()}"


def encryption_key_bytes() -> bytes:
    """Return a 32-byte url-safe base64 Fernet key.

    In production set UNDERWRITING_ENCRYPTION_KEY to a generated Fernet key.
    In local DEMO mode a deterministic key derived from UNDERWRITING_ENCRYPTION_SECRET is used.
    """
    raw = os.getenv("UNDERWRITING_ENCRYPTION_KEY", "").strip()
    if raw:
        return raw.encode("utf-8")
    secret = os.getenv("UNDERWRITING_ENCRYPTION_SECRET", "demo-only-underwriting-fernet-secret-v1").encode("utf-8")
    return base64.urlsafe_b64encode(hashlib.sha256(secret).digest())


def oidc_issuer() -> str:
    return os.getenv("OIDC_ISSUER", "https://demo-idp.meridianlife.local")


def oidc_audience() -> str:
    return os.getenv("OIDC_AUDIENCE", "agentic-underwriting-api")


def oidc_jwks_url() -> str | None:
    val = os.getenv("OIDC_JWKS_URL", "").strip()
    return val or None


def jwt_secret() -> str:
    return os.getenv("JWT_SECRET", "demo-only-oidc-hs256-signing-key-change-in-prod-32bytes")


def allow_demo_auth() -> bool:
    return os.getenv("ALLOW_DEMO_AUTH", "true").strip().lower() == "true"


def llm_provider_name() -> str:
    return os.getenv("LLM_PROVIDER", "mock").strip().lower()


def llm_model_name() -> str:
    return os.getenv("LLM_MODEL", "deterministic-demo-v1").strip()


def llm_timeout_seconds() -> float:
    return float(os.getenv("LLM_TIMEOUT_SECONDS", "15.0"))


def llm_max_retries() -> int:
    return int(os.getenv("LLM_MAX_RETRIES", "2"))


def agent_node_timeout_seconds() -> float:
    return float(os.getenv("AGENT_NODE_TIMEOUT_SECONDS", "30.0"))


def agent_step_delay_base() -> float:
    if os.getenv("AGENT_LATENCY", "on").strip().lower() == "off":
        return 0.0
    return float(os.getenv("UW_STEP_DELAY_BASE", "1.2"))
