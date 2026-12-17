import os
import tempfile
from pathlib import Path

# Configure the app BEFORE it is imported: no simulated latency, throw-away quote database.
os.environ["AGENT_LATENCY"] = "off"
os.environ["QUOTE_DB"] = str(Path(tempfile.mkdtemp()) / "quotes.db")

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.rules_engine import aadhaar_profiles


def number_for(age: int, gender: str | None = None) -> str:
    for p in aadhaar_profiles():
        if p["age"] == age and (gender is None or p["gender"] == gender):
            return p["number"]
    raise LookupError(f"no demo profile aged {age}")


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def start(client):
    """start(age) -> (session_id, fetch_response_json)"""

    def _start(age: int, gender: str | None = None):
        sid = client.post("/api/session").json()["session_id"]
        number = number_for(age, gender)
        sent = client.post("/api/aadhaar/otp/send", json={"session_id": sid, "aadhaar": number})
        assert sent.status_code == 200, sent.text
        r = client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": "123456"})
        assert r.status_code == 200, r.text
        return sid, r.json()

    return _start


@pytest.fixture()
def quote(client):
    """quote(sid, fetched, **overrides) -> response"""

    def _quote(sid: str, fetched: dict, **over):
        body = {
            "session_id": sid,
            "aadhaar_ref": fetched["profile"]["aadhaar_ref"],
            "product_code": "AVIVA-LSP",
            "diseases": [],
            "annual_income": 1_200_000,
            "smoker": False,
            "sum_assured": 10_000_000,
            "policy_term": 30,
            "ppt": "REGULAR",
            "mode": "YEARLY",
            "existing_premiums": 0,
        }
        body.update(over)
        return client.post("/api/quote/generate", json=body)

    return _quote
