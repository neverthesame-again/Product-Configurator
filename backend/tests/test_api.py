"""API-level tests for the acceptance cases in the brief (1-6 and 8) plus edge cases."""
import json

import pytest

from app.services.rules_engine import aadhaar_profiles, verhoeff_valid


def _sse_events(client, sid):
    """Replay the whole event history of a session (``once=true`` closes the stream after the replay)."""
    text = client.get(f"/api/agent/stream/{sid}?once=true").text
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith("data: ")]


# 1 ----------------------------------------------------------------------------------------------
def test_1_young_applicant_gets_term_product_and_stp_accept(start, quote):
    sid, fetched = start(24)
    assert fetched["profile"]["age"] == 24
    recommended = next(p for p in fetched["products"] if p["code"] == fetched["recommended_code"])
    assert recommended["category"] == "TERM"                      # a term product is recommended

    r = quote(sid, fetched, product_code="AVIVA-LSP", annual_income=1_200_000, sum_assured=10_000_000)
    assert r.status_code == 200, r.text
    q = r.json()
    assert q["underwriting"]["financial"]["hlv"]["max_hlv"] == 36_000_000   # HLV cap ₹3.6 Cr
    assert q["decision"] == "STP_ACCEPT" and q["can_proceed"]
    assert q["premium"]["total_instalment"] > 0
    assert "Form 16 for last 2 years" in q["documents"]           # ₹51L-1.5Cr document band


# 2 ----------------------------------------------------------------------------------------------
def test_2_age_47_disables_jeevan_raksha_with_reason(start, client):
    sid, fetched = start(47)
    jr = next(p for p in fetched["products"] if p["code"] == "LIC-894")
    assert jr["eligible"] is False
    assert "entry age 18–45" in jr["ineligible_reason"]
    assert fetched["recommended_code"] != "LIC-894"
    r = client.post("/api/product/select", json={"session_id": sid, "product_code": "LIC-894"})
    assert r.status_code == 422                                   # never selectable, even via the API


def test_products_endpoint_reports_eligibility(client):
    data = client.get("/api/products", params={"age": 47, "gender": "M"}).json()
    jr = next(p for p in data["products"] if p["code"] == "LIC-894")
    assert not jr["eligible"] and jr["score"] is None


# 3 ----------------------------------------------------------------------------------------------
def test_3_high_sa_gets_counter_offer_with_suggested_sa(start, quote):
    sid, fetched = start(38)
    r = quote(sid, fetched, annual_income=1_000_000, sum_assured=35_000_000)
    assert r.status_code == 200, r.text
    q = r.json()
    assert q["underwriting"]["financial"]["hlv_ratio"] == 1.4
    assert q["decision"] == "COUNTER_OFFER"
    assert q["suggested_sum_assured"] == 25_000_000
    assert q["can_proceed"]


# 4 ----------------------------------------------------------------------------------------------
def test_4_diabetes_plus_hypertension_is_rated_with_loading(start, quote):
    sid, fetched = start(24)
    r = quote(sid, fetched, diseases=["T2DM", "HTN_CTRL"], annual_income=1_500_000, sum_assured=5_000_000)
    q = r.json()
    assert q["underwriting"]["medical"]["emr_total"] == 75
    assert q["decision"] == "RATED"
    assert q["premium"]["medical_loading_pct"] > 0 and q["premium"]["medical_loading_amount"] > 0


# 5 ----------------------------------------------------------------------------------------------
def test_5_decline_condition_declines_and_blocks_proceed(start, quote):
    sid, fetched = start(24)
    q = quote(sid, fetched, diseases=["HIV"], sum_assured=5_000_000).json()
    assert q["decision"] == "DECLINE"
    assert q["can_proceed"] is False
    assert q["premium"] is None and q["documents"] == []


# 6 ----------------------------------------------------------------------------------------------
def test_6_income_below_floor_declines(start, quote):
    sid, fetched = start(24)
    q = quote(sid, fetched, annual_income=180_000, sum_assured=3_000_000).json()
    assert q["decision"] == "DECLINE"
    assert any("income floor" in r["message"].lower() for r in q["reasons"])


# 8 ----------------------------------------------------------------------------------------------
def test_8_agent_stream_starts_with_plan_and_ends_with_done(client, start, quote):
    sid, fetched = start(24)
    q = quote(sid, fetched).json()
    events = _sse_events(client, sid)

    for run in {e["run"] for e in events if e["run"].startswith("run-")}:       # every run, incl. identity
        run_events = [e for e in events if e["run"] == run]
        assert run_events[0]["type"] == "PLAN" and run_events[-1]["type"] == "DONE"

    quote_run = [e for e in events if e["run"] == q["run_id"]]
    assert quote_run[0]["type"] == "PLAN" and quote_run[-1]["type"] == "DONE"
    assert [s["id"] for s in quote_run[0]["data"]["steps"]] == ["medical", "financial", "pricing", "decision"]
    assert [e["id"] for e in events] == sorted(e["id"] for e in events)           # ids are monotonic


def test_stream_resumes_after_last_event_id(client, start):
    sid, _ = start(24)
    events = _sse_events(client, sid)
    tail = client.get(f"/api/agent/stream/{sid}?once=true&after={events[-3]['id']}").text
    assert tail.count("data: ") == 2


# edge cases -------------------------------------------------------------------------------------
def test_aadhaar_invalid_number_shows_a_plain_warning_without_checksum_details(client):
    sid = client.post("/api/session").json()["session_id"]
    for bad in ("246813579025", "123456789012"):                      # bad check digit, leading 1
        r = client.post("/api/aadhaar/otp/send", json={"session_id": sid, "aadhaar": bad})
        assert r.status_code == 422, bad
        msg = r.json()["detail"]["message"]
        assert msg == "Invalid Aadhaar number." and "checksum" not in msg.lower() and "verhoeff" not in msg.lower()
    assert client.post("/api/aadhaar/otp/send", json={"session_id": sid, "aadhaar": "2468"}).status_code == 422


def test_any_valid_aadhaar_gets_a_stable_generated_profile(client):
    prefix = "29876543210"
    number = next(prefix + str(d) for d in range(10) if verhoeff_valid(prefix + str(d)))
    ages = []
    for _ in range(2):
        sid = client.post("/api/session").json()["session_id"]
        assert client.post("/api/aadhaar/otp/send", json={"session_id": sid, "aadhaar": number}).status_code == 200
        r = client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": "000000"})
        assert r.status_code == 200, r.text
        ages.append(r.json()["profile"])
    assert ages[0] == ages[1] and 21 <= ages[0]["age"] <= 60


def test_demo_numbers_endpoint_is_gone(client):
    assert client.get("/api/aadhaar/demo").status_code in (404, 405)


# OTP --------------------------------------------------------------------------------------------
def _send(client, number_age=24):
    from tests.conftest import number_for
    sid = client.post("/api/session").json()["session_id"]
    number = number_for(number_age)
    sent = client.post("/api/aadhaar/otp/send", json={"session_id": sid, "aadhaar": number})
    return sid, number, sent


def test_otp_response_does_not_leak_a_code_or_demo_note(client):
    _, _, sent = _send(client)
    assert sent.status_code == 200
    assert set(sent.json()) == {"masked", "length", "expires_in", "resend_after"}


def test_an_otp_must_be_requested_before_fetching(client):
    _, number, _ = _send(client)
    sid2 = client.post("/api/session").json()["session_id"]        # a session that never requested an OTP
    r = client.post("/api/aadhaar/fetch", json={"session_id": sid2, "aadhaar": number, "otp": "123456"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "OTP_NOT_SENT"


@pytest.mark.parametrize("otp", ["123456", "000000", "999999", "1", "abcdef"])
def test_any_otp_value_is_accepted(client, otp):
    sid, number, _ = _send(client)
    r = client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": otp})
    assert r.status_code == 200 and r.json()["profile"]["age"] == 24


def test_otp_is_single_use_and_tied_to_the_number(client):
    from tests.conftest import number_for
    sid, number, _ = _send(client, 24)
    other = client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number_for(38), "otp": "123456"})
    assert other.status_code == 422 and other.json()["detail"]["code"] == "OTP_NOT_SENT"
    assert client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": "123456"}).status_code == 200
    reuse = client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": "123456"})
    assert reuse.status_code == 422 and reuse.json()["detail"]["code"] == "OTP_NOT_SENT"


def test_expired_otp_is_rejected(client):
    from app.state import sessions
    sid, number, _ = _send(client)
    sessions.get(sid).otp["expires"] = 0                                # force expiry
    r = client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": "123456"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "OTP_EXPIRED"


def test_resend_is_rate_limited_but_allowed_after_the_wait(client):
    from app.state import sessions
    sid, number, _ = _send(client)
    again = client.post("/api/aadhaar/otp/send", json={"session_id": sid, "aadhaar": number})
    assert again.status_code == 429 and again.json()["detail"]["code"] == "OTP_TOO_SOON"
    sessions.get(sid).otp["sent_at"] -= 60                              # pretend the wait has passed
    assert client.post("/api/aadhaar/otp/send", json={"session_id": sid, "aadhaar": number}).status_code == 200
    assert client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": "654321"}).status_code == 200


def test_otp_value_never_appears_in_the_event_stream(client):
    sid, number, _ = _send(client)
    client.post("/api/aadhaar/fetch", json={"session_id": sid, "aadhaar": number, "otp": "482915"})
    stream = client.get(f"/api/agent/stream/{sid}?once=true").text
    assert "482915" not in stream and "OTP sent" in stream and "OTP verified" in stream

# salary ranges ----------------------------------------------------------------------------------
def test_income_bands_are_served_from_config(client):
    bands = client.get("/api/income-bands").json()
    assert any(b["label"] == "₹50,000 – ₹75,000" and b["min"] == 50000 and b["max"] == 75000 for b in bands)
    assert all(b["assessed_income"] == max(b["min"], 25000) or b["min"] == 0 for b in bands)   # lower bound, bottom band 25k


def test_salary_range_is_assessed_at_its_lower_bound(start, quote):
    sid, fetched = start(38)
    q = quote(sid, fetched, annual_income=None, income_band="B10", sum_assured=35_000_000)       # ₹10L – ₹15L
    assert q.status_code == 200, q.text
    body = q.json()
    assert body["inputs"]["annual_income"] == 1_000_000 and body["inputs"]["income_band"]["code"] == "B10"
    assert body["underwriting"]["financial"]["hlv"]["max_hlv"] == 25_000_000
    assert body["decision"] == "COUNTER_OFFER" and body["suggested_sum_assured"] == 25_000_000    # same as the numeric case 3


def test_low_salary_range_declines(start, quote):
    sid, fetched = start(24)
    body = quote(sid, fetched, annual_income=None, income_band="B05", sum_assured=3_000_000).json()  # ₹1.5L – ₹2L
    assert body["decision"] == "DECLINE"


def test_unknown_or_missing_salary_range_is_rejected(start, quote):
    sid, fetched = start(24)
    assert quote(sid, fetched, annual_income=None, income_band="NOPE").json()["detail"]["code"] == "UNKNOWN_INCOME_BAND"
    missing = quote(sid, fetched, annual_income=None)
    assert missing.status_code == 422 and missing.json()["detail"]["code"] == "INCOME_REQUIRED"


def test_suggest_accepts_a_salary_range(start, client):
    sid, _ = start(24)
    body = client.post("/api/underwriting/suggest",
                       json={"session_id": sid, "product_code": "AVIVA-LSP", "income_band": "B10"}).json()
    assert body["hlv"]["annual_income"] == 1_000_000 and body["hlv"]["max_hlv"] == 30_000_000


def test_full_aadhaar_never_appears_in_responses_or_events(client, start):
    sid, fetched = start(24)
    number = next(p["number"] for p in aadhaar_profiles() if p["age"] == 24)
    blob = json.dumps(fetched) + client.get(f"/api/agent/stream/{sid}?once=true").text
    assert number not in blob and fetched["profile"]["aadhaar_masked"] == "XXXX XXXX 9026"


def test_age_67_has_no_eligible_product(start):
    _, fetched = start(67)
    assert fetched["recommended_code"] is None and not any(p["eligible"] for p in fetched["products"])


def test_override_is_logged_by_the_agent(client, start):
    sid, fetched = start(24)
    other = next(p["code"] for p in fetched["products"] if p["eligible"] and p["code"] != fetched["recommended_code"])
    body = client.post("/api/product/select", json={"session_id": sid, "product_code": other}).json()
    assert body["overridden"] is True
    assert any("override" in e["message"].lower() for e in _sse_events(client, sid))


def test_minimum_premium_error_has_a_fix(start, quote):
    sid, fetched = start(24)
    r = quote(sid, fetched, product_code="LIC-894", sum_assured=500_000, policy_term=20, annual_income=1_000_000)
    assert r.status_code == 422
    detail = r.json()["detail"]
    assert detail["code"] == "BELOW_MIN_PREMIUM" and detail["suggestion"]


def test_sa_above_product_maximum_is_rejected(start, quote):
    sid, fetched = start(24)
    r = quote(sid, fetched, product_code="LIC-894", sum_assured=10_000_000, policy_term=20)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "SA_TOO_HIGH"


def test_quote_is_persisted_and_retrievable(client, start, quote):
    sid, fetched = start(31, "F")
    q = quote(sid, fetched, annual_income=1_000_000, sum_assured=5_000_000).json()
    again = client.get(f"/api/quote/{q['quote_id']}")
    assert again.status_code == 200 and again.json()["quote_id"] == q["quote_id"]
    assert client.get("/api/quote/Q-DOESNOTEXIST").status_code == 404


def test_quote_rejects_a_different_applicant_reference(start, quote):
    sid, fetched = start(24)
    r = quote(sid, fetched, aadhaar_ref="not-the-verified-applicant")
    assert r.status_code == 403


def test_suggest_returns_hlv_cap_and_reranks(start, client):
    sid, fetched = start(24)
    body = client.post("/api/underwriting/suggest",
                       json={"session_id": sid, "product_code": "LIC-894", "annual_income": 1_200_000}).json()
    assert body["hlv"]["max_hlv"] == 36_000_000
    assert body["suggested_sum_assured"] == 2_400_000                      # capped by the product maximum
    assert body["recommendation"]["recommended_code"] == "AVIVA-LSP"      # can cover the full HLV need
    assert body["recommendation"]["differs_from_selected"] is True


def test_ask_the_underwriter_answers_from_the_case(start, quote, client):
    sid, fetched = start(38)
    q = quote(sid, fetched, annual_income=1_000_000, sum_assured=35_000_000).json()
    ans = client.post("/api/agent/ask", json={"session_id": sid, "quote_id": q["quote_id"],
                                              "question": "Why was this a counter-offer?"}).json()
    assert "Counter-Offer" in ans["answer"]
    docs = client.post("/api/agent/ask", json={"session_id": sid, "quote_id": q["quote_id"],
                                               "question": "Which documents do I need?"}).json()
    assert "Required documents" in docs["answer"]
