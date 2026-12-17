"""Tiny SQLite persistence for generated quotes (stdlib only)."""
from __future__ import annotations

import json
import sqlite3
from contextlib import closing
from typing import Any

from ..config import quote_db_path


def _connect() -> sqlite3.Connection:
    path = quote_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.execute("CREATE TABLE IF NOT EXISTS quotes (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, payload TEXT NOT NULL)")
    return conn


def save_quote(quote: dict[str, Any]) -> None:
    with closing(_connect()) as conn, conn:
        conn.execute(
            "INSERT OR REPLACE INTO quotes (id, created_at, payload) VALUES (?, ?, ?)",
            (quote["quote_id"], quote["created_at"], json.dumps(quote, default=str)),
        )


def load_quote(quote_id: str) -> dict[str, Any] | None:
    with closing(_connect()) as conn:
        row = conn.execute("SELECT payload FROM quotes WHERE id = ?", (quote_id,)).fetchone()
    return json.loads(row[0]) if row else None
