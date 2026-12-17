"""Optional friendly narrative (LLM_EXPLAIN=true).

The model only ever sees the already-decided, structured result (no name, Aadhaar or address) and its
output is attached as ``narrative``. It can never change a decision, premium or document list.
Providers: Azure OpenAI (AZURE_OPENAI_*) or Anthropic (ANTHROPIC_API_KEY). Any failure returns None.
"""
from __future__ import annotations

import json
import os
from typing import Any

import httpx

_PROMPT = (
    "You are an insurance underwriting assistant. In 3 short sentences, explain this already-final "
    "decision to the agent in plain language. Do not change, question or add to the decision, and do "
    "not invent numbers. Structured result:\n"
)


async def narrate(structured: dict[str, Any]) -> str | None:
    prompt = _PROMPT + json.dumps(structured, ensure_ascii=False)
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            if os.getenv("AZURE_OPENAI_ENDPOINT") and os.getenv("AZURE_OPENAI_KEY"):
                deployment = os.getenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o-mini")
                url = (f"{os.environ['AZURE_OPENAI_ENDPOINT'].rstrip('/')}/openai/deployments/{deployment}"
                       f"/chat/completions?api-version={os.getenv('AZURE_OPENAI_API_VERSION', '2024-06-01')}")
                r = await client.post(url, headers={"api-key": os.environ["AZURE_OPENAI_KEY"]},
                                      json={"messages": [{"role": "user", "content": prompt}], "max_tokens": 250})
                r.raise_for_status()
                return r.json()["choices"][0]["message"]["content"].strip()
            if os.getenv("ANTHROPIC_API_KEY"):
                r = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01"},
                    json={"model": os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5-5"), "max_tokens": 250,
                          "messages": [{"role": "user", "content": prompt}]},
                )
                r.raise_for_status()
                return r.json()["content"][0]["text"].strip()
    except Exception:  # narrative is a nicety; never let it break a quote
        return None
    return None
