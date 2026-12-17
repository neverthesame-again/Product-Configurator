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

        observations = [
            f"Deterministic risk tier evaluated as {tier} (score {context.get('risk_score', 0)}/100) under rule set {context.get('rule_version', 'uw-fin-v1.0.0')}.",
        ]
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
            "All figures are generated from synthetic DEMO integrations and are indicative only.",
            "Final policy issuance, counter-offer, or decline requires authorized human underwriter sign-off.",
        ]

        summary = (
            f"Evidence-backed assessment indicates risk tier {tier} with advisory recommendation "
            f"'{category.replace('_', ' ').title()}'. "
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


def get_llm_provider() -> LLMProvider:
    name = llm_provider_name()
    if name == "openai":
        return OpenAICompatibleLLMProvider()
    if name == "gemini":
        return GeminiLLMProvider()
    return MockLLMProvider()
