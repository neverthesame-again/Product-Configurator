"""Field-level symmetric encryption (Fernet AES-128-CBC + HMAC-SHA256) for sensitive PII/financial/medical payloads."""
from __future__ import annotations

import base64
import json
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from .config import encryption_key_bytes


def _fernet() -> Fernet:
    return Fernet(encryption_key_bytes())


def encrypt_json(payload: Any) -> str:
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return _fernet().encrypt(raw).decode("utf-8")


def decrypt_json(token: str | None) -> Any:
    if not token:
        return None
    try:
        raw = _fernet().decrypt(token.encode("utf-8"))
        return json.loads(raw.decode("utf-8"))
    except (InvalidToken, ValueError):
        return None


def encrypt_bytes(data: bytes) -> str:
    return _fernet().encrypt(data).decode("utf-8")


def decrypt_bytes(token: str | None) -> bytes | None:
    if not token:
        return None
    try:
        return _fernet().decrypt(token.encode("utf-8"))
    except InvalidToken:
        return None


def safe_b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")
