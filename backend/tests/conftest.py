import os
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request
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


def _calculation_service():
    """Premiums are computed by Groovy scripts in calculation-service, so tests need it running."""
    service = Path(__file__).resolve().parents[2] / "calculation-service"
    jar = next(iter(service.glob("target/calculation-service-*.jar")), None)
    java_home = os.environ.get("JAVA_HOME")
    java = str(Path(java_home) / "bin" / "java") if java_home else shutil.which("java")
    if jar is None or java is None:
        pytest.exit("Build calculation-service first (mvn package) and make Java 21 available.", 1)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "PORT": str(port), "PREMIUM_SCRIPTS_DIR": str(work / "scripts"),
           "DB_URL": "jdbc:h2:mem:pytest;DB_CLOSE_DELAY=-1"}
    shutil.copytree(service / "premium-scripts", work / "scripts")
    log = open(work / "service.log", "w")
    proc = subprocess.Popen([java, "-jar", str(jar)], cwd=work, env=env, stdout=log, stderr=subprocess.STDOUT)
    url = f"http://127.0.0.1:{port}/bancs-calc"
    for _ in range(120):
        try:
            urllib.request.urlopen(f"{url}/api/v1/premium-scripts", timeout=1)
            break
        except OSError:
            time.sleep(0.5)
    else:
        proc.kill()
        pytest.exit(f"calculation-service did not start; see {work / 'service.log'}", 1)
    return proc, url


@pytest.fixture(scope="session", autouse=True)
def calculation_service():
    proc, url = _calculation_service()
    os.environ["CALCULATION_SERVICE_URL"] = url
    yield url
    proc.kill()
    proc.wait()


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
