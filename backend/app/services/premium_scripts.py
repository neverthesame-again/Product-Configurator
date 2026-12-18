"""Client for the per-product Groovy premium scripts run by the calculation service."""
from __future__ import annotations

import os
from typing import Any

import httpx

DEFAULT_URL = "http://127.0.0.1:8081/bancs-calc"
_client = httpx.Client(timeout=httpx.Timeout(10.0, connect=1.0), trust_env=False)


class ScriptError(Exception):
    def __init__(self, code: str, message: str, status: int = 422):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def _url(path: str = "") -> str:
    base = os.environ.get("CALCULATION_SERVICE_URL", DEFAULT_URL).rstrip("/")
    return f"{base}/api/v1/premium-scripts{path}"


def calculate(code: str, inputs: dict[str, Any]) -> dict[str, Any]:
    try:
        response = _client.post(_url(f"/{code}/calculate"), json=inputs)
        body = response.json()
    except (httpx.HTTPError, ValueError):
        raise ScriptError("CALCULATION_SERVICE_DOWN",
                          "The premium calculation service is not reachable. Start calculation-service and retry.",
                          503) from None
    if response.status_code == 200:
        return body
    detail = body.get("detail") or {}
    raise ScriptError(detail.get("code", "SCRIPT_ERROR"), detail.get("message", "Premium calculation failed."))


def onboarded_products() -> list[dict[str, Any]]:
    """Products saved with their own script. Built-ins still work if the service is down."""
    try:
        response = _client.get(_url(), timeout=2.0)
        response.raise_for_status()
        products = [row["product"] for row in response.json() if row.get("product")]
    except (httpx.HTTPError, ValueError):
        return []
    for product in products:
        product["sum_assured"].setdefault("max", None)  # the service omits null values: no upper cap
    return products
