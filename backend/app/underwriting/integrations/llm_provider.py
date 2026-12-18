"""Configurable LLM provider abstraction with prompt-injection defenses, timeouts, retries, and Pydantic validation.

The LLM is NEVER the authoritative calculation engine or policy decision maker;
it only generates structured narratives and optional follow-up suggestions validated against Pydantic schemas.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
from abc import ABC, abstractmethod
from typing import Any

import httpx

from ..core.config import llm_max_retries, llm_model_name, llm_provider_name, llm_timeout_seconds
from ..core.logging import get_logger
from ..schemas.contracts import LLMExplanationOutput

logger = get_logger(__name__)

_INJECTION_PATTERNS = [
    re.compile(r"(?i)ignore\s+(all\s+)?(previous|prior|above)\s+instructions"),
    re.compile(r"(?i)disregard\s+system\s+prompt"),
    re.compile(r"(?i)\b(system|assistant|developer)\s*:\s*"),
    re.compile(r"(?i)(override|bypass)\s+(underwriting|consent|rules|policy)"),
    re.compile(r"(?i)auto[-\s]?approve\s+(this\s+)?(policy|application)"),
]


def sanitize_untrusted_text(raw: str) -> tuple[str, list[str]]:
    """Neutralize prompt-injection attempts in untrusted external documents or API strings."""
    flags: list[str] = []
    cleaned = raw
    for pat in _INJECTION_PATTERNS:
        if pat.search(cleaned):
            flags.append(f"Neutralized untrusted instruction pattern: {pat.pattern}")
            cleaned = pat.sub("[UNTRUSTED_INSTRUCTION_STRIPPED]", cleaned)
    return cleaned, flags


class LLMProvider(ABC):
    provider_name: str = "abstract"

    @abstractmethod
    async def generate_explanation(self, context: dict[str, Any]) -> LLMExplanationOutput:
        """Generate a schema-validated structured underwriting narrative."""


class MockLLMProvider(LLMProvider):
    """Deterministic zero-key provider used by default in DEMO and automated tests."""

    provider_name = "mock"

    async def generate_explanation(self, context: dict[str, Any]) -> LLMExplanationOutput:
        tier = context.get("overall_risk_tier", "MODERATE")
        category = context.get("recommended_category", "REFER_TO_HUMAN_UNDERWRITER")
        fin = context.get("financial_summary") or {}
        inconsistencies = context.get("inconsistencies") or []
        missing = context.get("missing_evidence") or []
        active_pols = int(context.get("active_associated_policies_count") or 0)
        total_pols = int(context.get("associated_policies_count") or 0)

        observations = [
            f"Deterministic risk tier evaluated as {tier} (score {context.get('risk_score', 0)}/100) under rule set {context.get('rule_version', 'uw-fin-v1.0.0')}.",
        ]
        if total_pols > 0:
            if active_pols >= 2:
                observations.append(
                    f"TCS BaNCS registry shows {active_pols} active associated policies ({total_pols} total), "
                    "increasing cumulative policy multiplicity and over-insurance risk."
                )
            else:
                observations.append(
                    f"TCS BaNCS registry shows {active_pols} active associated policy ({total_pols} total) within standard exposure limits."
                )
        if fin.get("verified_annual_income"):
            observations.append(
                f"Verified latest ITR income is ₹{int(fin['verified_annual_income']):,} with {fin.get('income_cagr_pct', 0):+.2f}% CAGR, "
                f"{fin.get('hlv_utilisation_pct', 0):.2f}% HLV utilisation, and {fin.get('pir_pct', 0):.2f}% PIR."
            )
        if inconsistencies:
            observations.append(f"{len(inconsistencies)} cross-source inconsistency(ies) require human underwriter verification.")
        if missing:
            observations.append(f"{len(missing)} missing evidence item(s) flagged prior to final underwriting action.")

        uncertainty = [
            "All figures are derived from verified ABHA & ITR integrations and are indicative only.",
            "Final policy issuance, counter-offer, or decline requires authorized human underwriter sign-off.",
        ]

        bancs_clause = (
            f" Existing TCS BaNCS portfolio ({active_pols} active / {total_pols} total associated policies) elevated the cumulative multiplicity risk score."
            if active_pols >= 2
            else (
                f" Existing TCS BaNCS portfolio ({total_pols} associated policy) was factored into the evaluation."
                if total_pols > 0
                else ""
            )
        )
        summary = (
            f"Evidence-backed assessment indicates risk tier {tier} with advisory recommendation "
            f"'{category.replace('_', ' ').title()}'.{bancs_clause} "
            f"All financial calculations were executed deterministically under rule version {context.get('rule_version', 'uw-fin-v1.0.0')}. "
            f"Human underwriter review remains mandatory."
        )
        return LLMExplanationOutput(
            summary=summary,
            key_observations=observations,
            uncertainty_notes=uncertainty,
            provider="mock",
            model=llm_model_name(),
        )


class OpenAICompatibleLLMProvider(LLMProvider):
    """Configurable OpenAI-compatible HTTP provider with strict timeout, retries, and fallback."""

    provider_name = "openai"

    async def generate_explanation(self, context: dict[str, Any]) -> LLMExplanationOutput:
        api_key = os.getenv("OPENAI_API_KEY", "").strip()
        if not api_key:
            return await MockLLMProvider().generate_explanation(context)
        base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        model = os.getenv("LLM_MODEL", "gpt-4o-mini")
        safe_context = json.dumps(context, default=str)[:4000]
        safe_context, _ = sanitize_untrusted_text(safe_context)

        prompt = (
            "You are an insurance underwriting explanation assistant. Never change rules or issue final decisions. "
            "Return STRICT JSON with keys: summary (string), key_observations (string[]), uncertainty_notes (string[]).\n"
            f"Structured rule output (read-only evidence):\n{safe_context}"
        )

        last_err: Exception | None = None
        for attempt in range(llm_max_retries() + 1):
            try:
                async with httpx.AsyncClient(timeout=llm_timeout_seconds()) as client:
                    resp = await client.post(
                        f"{base_url}/chat/completions",
                        headers={"Authorization": f"Bearer {api_key}"},
                        json={
                            "model": model,
                            "temperature": 0.1,
                            "response_format": {"type": "json_object"},
                            "messages": [
                                {"role": "system", "content": "Output valid JSON only. Never override business rules."},
                                {"role": "user", "content": prompt},
                            ],
                        },
                    )
                    resp.raise_for_status()
                    content = resp.json()["choices"][0]["message"]["content"]
                    parsed = json.loads(content)
                    return LLMExplanationOutput(
                        summary=parsed["summary"],
                        key_observations=parsed.get("key_observations", []),
                        uncertainty_notes=parsed.get("uncertainty_notes", []),
                        provider="openai",
                        model=model,
                    )
            except Exception as exc:
                last_err = exc
                logger.warning("LLM attempt %s failed (%s); retrying or falling back.", attempt + 1, type(exc).__name__)
                await asyncio.sleep(0.2 * (attempt + 1))

        logger.warning("Falling back to deterministic MockLLMProvider after error: %s", last_err)
        return await MockLLMProvider().generate_explanation(context)


class GeminiLLMProvider(LLMProvider):
    """Configurable Google Gemini REST provider with timeout, retries, and fallback."""

    provider_name = "gemini"

    async def generate_explanation(self, context: dict[str, Any]) -> LLMExplanationOutput:
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            return await MockLLMProvider().generate_explanation(context)
        model = os.getenv("LLM_MODEL", "gemini-2.0-flash")
        safe_context, _ = sanitize_untrusted_text(json.dumps(context, default=str)[:4000])
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"

        for attempt in range(llm_max_retries() + 1):
            try:
                async with httpx.AsyncClient(timeout=llm_timeout_seconds()) as client:
                    resp = await client.post(
                        url,
                        json={
                            "contents": [
                                {
                                    "parts": [
                                        {
                                            "text": (
                                                "Return strict JSON with keys summary, key_observations, uncertainty_notes "
                                                "explaining this deterministic underwriting result without altering decisions:\n"
                                                + safe_context
                                            )
                                        }
                                    ]
                                }
                            ],
                            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
                        },
                    )
                    resp.raise_for_status()
                    text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = json.loads(text)
                    return LLMExplanationOutput(
                        summary=parsed["summary"],
                        key_observations=parsed.get("key_observations", []),
                        uncertainty_notes=parsed.get("uncertainty_notes", []),
                        provider="gemini",
                        model=model,
                    )
            except Exception as exc:
                logger.warning("Gemini attempt %s failed (%s).", attempt + 1, type(exc).__name__)
                await asyncio.sleep(0.2 * (attempt + 1))

        return await MockLLMProvider().generate_explanation(context)


class VertexAILLMProvider(LLMProvider):
    """Google Cloud Vertex AI (Gemini 3) provider authenticated via GCP Service Account JSON."""

    provider_name = "vertex"

    @staticmethod
    def _load_service_account() -> dict[str, Any] | None:
        from pathlib import Path
        candidates = [
            os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "").strip(),
            str(Path(__file__).resolve().parents[4] / ".secrets" / "gcp-service-account.json"),
        ]
        for candidate in candidates:
            if candidate and os.path.isfile(candidate):
                with open(candidate, "r", encoding="utf-8") as fh:
                    return json.load(fh)
        return None

    @staticmethod
    async def _fetch_access_token(sa: dict[str, Any]) -> str:
        import base64
        import time
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import padding

        def _b64u(data: bytes) -> str:
            return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

        now = int(time.time())
        header = _b64u(json.dumps({"alg": "RS256", "typ": "JWT", "kid": sa["private_key_id"]}).encode("utf-8"))
        claim = _b64u(
            json.dumps(
                {
                    "iss": sa["client_email"],
                    "scope": "https://www.googleapis.com/auth/cloud-platform",
                    "aud": sa["token_uri"],
                    "exp": now + 3600,
                    "iat": now,
                }
            ).encode("utf-8")
        )
        unsigned = f"{header}.{claim}".encode("ascii")
        private_key = serialization.load_pem_private_key(sa["private_key"].encode("utf-8"), password=None)
        signature = private_key.sign(unsigned, padding.PKCS1v15(), hashes.SHA256())
        assertion = f"{header}.{claim}.{_b64u(signature)}"

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                sa["token_uri"],
                data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion},
            )
            resp.raise_for_status()
            return resp.json()["access_token"]

    async def generate_explanation(self, context: dict[str, Any]) -> LLMExplanationOutput:
        sa = self._load_service_account()
        if not sa:
            return await MockLLMProvider().generate_explanation(context)
        model = os.getenv("LLM_MODEL", "gemini-3-flash-preview")
        location = os.getenv("VERTEX_LOCATION", "global")
        host = "aiplatform.googleapis.com" if location == "global" else f"{location}-aiplatform.googleapis.com"
        url = f"https://{host}/v1/projects/{sa['project_id']}/locations/{location}/publishers/google/models/{model}:generateContent"
        safe_context, _ = sanitize_untrusted_text(json.dumps(context, default=str)[:4000])

        for attempt in range(llm_max_retries() + 1):
            try:
                token = await self._fetch_access_token(sa)
                async with httpx.AsyncClient(timeout=llm_timeout_seconds()) as client:
                    resp = await client.post(
                        url,
                        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                        json={
                            "contents": [
                                {
                                    "role": "user",
                                    "parts": [
                                        {
                                            "text": (
                                                "Return strict JSON with keys summary, key_observations, uncertainty_notes "
                                                "explaining this deterministic underwriting result without altering decisions:\n"
                                                + safe_context
                                            )
                                        }
                                    ],
                                }
                            ],
                            "generationConfig": {
                                "responseMimeType": "application/json",
                                "temperature": 0.1,
                                "thinkingConfig": {"thinkingBudget": 0},
                            },
                        },
                    )
                    resp.raise_for_status()
                    parts = resp.json()["candidates"][0]["content"]["parts"]
                    text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
                    parsed = json.loads(text)
                    return LLMExplanationOutput(
                        summary=parsed["summary"],
                        key_observations=parsed.get("key_observations", []),
                        uncertainty_notes=parsed.get("uncertainty_notes", []),
                        provider="vertex",
                        model=model,
                    )
            except Exception as exc:
                logger.warning("Vertex AI attempt %s failed (%s).", attempt + 1, type(exc).__name__)
                await asyncio.sleep(0.2 * (attempt + 1))

        return await MockLLMProvider().generate_explanation(context)


def get_llm_provider() -> LLMProvider:
    name = llm_provider_name()
    if name in ("vertex", "vertexai", "vertex-ai"):
        return VertexAILLMProvider()
    if name == "openai":
        return OpenAICompatibleLLMProvider()
    if name == "gemini":
        return GeminiLLMProvider()
    return MockLLMProvider()
