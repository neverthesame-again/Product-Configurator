"""Unit tests for the deterministic rules engine."""
from datetime import date

import pytest

from app.services import rules_engine as R


def test_mock_aadhaar_numbers_are_well_formed():
    for p in R.aadhaar_profiles():
        assert R.validate_aadhaar(p["number"]) is None


@pytest.mark.parametrize("number,fragment", [
    ("12345", "12 digits"),
    ("123456789012", "Invalid Aadhaar number"),
    ("246813579025", "Invalid Aadhaar number"),   # valid number with the last digit changed
])
def test_aadhaar_validation_errors(number, fragment):
    assert fragment in R.validate_aadhaar(number)


def test_mask_never_shows_full_number():
    assert R.mask_aadhaar("246813579026") == "XXXX XXXX 9026"


def test_age_last_birthday():
    assert R.compute_age(date(2000, 6, 15), today=date(2026, 6, 14)) == 25
    assert R.compute_age(date(2000, 6, 15), today=date(2026, 6, 15)) == 26


def test_mock_dob_gives_stable_age():
    for p in R.aadhaar_profiles():
        dob = R.dob_for_age(p["age"], p["days_past_birthday"])
        assert R.compute_age(dob) == p["age"]


@pytest.mark.parametrize("age,mult", [(24, 30), (35, 30), (36, 25), (47, 18), (53, 12), (58, 8), (63, 5), (70, 3)])
def test_hlv_multiplier_bands(age, mult):
    assert R.hlv_multiple(age) == mult


def test_eligibility_comes_from_product_config():
    jeevan = R.get_product("LIC-894")
    assert R.eligibility_check(jeevan, 45)["eligible"]
    out = R.eligibility_check(jeevan, 46)
    assert not out["eligible"] and "entry age 18–45" in out["reason"]


@pytest.mark.parametrize("codes,decision,loading", [
    ([], "STP_ACCEPT", 0),
    (["T2DM"], "STP_ACCEPT", 0),                       # EMR 50 is still standard
    (["T2DM", "HTN_CTRL"], "RATED", None),             # EMR 75
    (["COPD"], "RATED", 50.0),                         # EMR 100: top of the rated band
    (["COPD", "HYPERLIPID"], "MANUAL_REVIEW", 0),      # EMR 115
    (["CAD", "GOUT"], "DECLINE", 0),                   # EMR 160
    (["HIV"], "DECLINE", 0),                           # decision hint overrides EMR
    (["STROKE_TIA"], "MANUAL_REVIEW", 0),
    (["BIPOLAR_SCZ", "HTN_CTRL"], "MANUAL_REVIEW", 0),
])
def test_medical_decisions(codes, decision, loading):
    res = R.medical_assess(codes)
    assert res["decision"] == decision
    if loading is None:
        assert 25 <= res["loading_pct"] <= 50
    else:
        assert res["loading_pct"] == loading


def test_decline_hint_beats_manual_hint():
    assert R.medical_assess(["STROKE_TIA", "HIV"])["decision"] == "DECLINE"


def test_unknown_disease_is_rejected():
    with pytest.raises(R.RulesError):
        R.medical_assess(["NOPE"])


def _fin(**kw):
    base = dict(age=38, income=1_000_000, sa=10_000_000, annual_premium=50_000, existing_premiums=0,
                product=R.get_product("AVIVA-LSP"))
    base.update(kw)
    return R.financial_assess(**base)


def test_hlv_bands_drive_the_decision():
    assert _fin(sa=25_000_000)["decision"] == "STP_ACCEPT"                       # ratio 1.00
    assert _fin(sa=30_000_000)["decision"] == "MANUAL_REVIEW"                    # ratio 1.20
    counter = _fin(sa=35_000_000)                                                # ratio 1.40
    assert counter["decision"] == "COUNTER_OFFER" and counter["suggested_sum_assured"] == 25_000_000
    assert _fin(sa=40_000_000)["decision"] == "DECLINE"                          # ratio 1.60


def test_pir_bands():
    assert _fin(annual_premium=140_000)["decision"] == "STP_ACCEPT"              # 14%
    assert _fin(annual_premium=180_000)["decision"] == "MANUAL_REVIEW"           # 18%
    over = _fin(annual_premium=300_000)                                          # 30%
    assert over["decision"] == "COUNTER_OFFER" and over["suggested_sum_assured"] < 10_000_000


def test_income_floor():
    assert _fin(income=180_000, sa=3_000_000, annual_premium=5_000)["decision"] == "DECLINE"
    capped = _fin(income=400_000, sa=8_000_000, annual_premium=10_000)
    assert capped["decision"] == "COUNTER_OFFER" and capped["suggested_sum_assured"] == 5_000_000


def test_counter_offer_below_product_minimum_becomes_decline():
    # PIR is 300%: scaling the SA down to a 15% PIR gives about ₹12L, below the ₹25L product minimum.
    res = _fin(sa=25_000_000, annual_premium=3_000_000)
    assert res["decision"] == "DECLINE" and res["suggested_sum_assured"] is None


def test_most_severe_decision_wins():
    assert R.worst_decision("STP_ACCEPT", "RATED", "MANUAL_REVIEW") == "MANUAL_REVIEW"
    assert R.worst_decision("COUNTER_OFFER", "MANUAL_REVIEW") == "COUNTER_OFFER"
    assert R.worst_decision("DECLINE", "COUNTER_OFFER") == "DECLINE"


def test_documents_by_sum_assured():
    assert "Last 3 salary slips" in R.documents_for(4_000_000)
    assert "Form 16 for last 2 years" in R.documents_for(10_000_000)
    assert "CA Net Worth certificate" in R.documents_for(30_000_000)
    assert "Full financial audit" in R.documents_for(60_000_000)


def test_recommendation_filters_by_age_then_ranks():
    out = R.score_products(47, "M")
    by_code = {r["code"]: r for r in out["products"]}
    assert not by_code["LIC-894"]["eligible"] and by_code["LIC-894"]["score"] is None
    assert out["recommended_code"] != "LIC-894"
    assert out["recommended_code"] in {r["code"] for r in out["products"] if r["eligible"]}


def test_no_eligible_product_at_67():
    out = R.score_products(67, "M")
    assert out["recommended_code"] is None and not any(r["eligible"] for r in out["products"])


def test_income_changes_the_recommendation_inputs():
    young = R.score_products(24, "M", 1_200_000)
    top = next(r for r in young["products"] if r["recommended"])
    assert R.get_product(top["code"])["category"] == "TERM"
    assert {b["rule"] for b in top["score_breakdown"]} >= {"Protection gap", "Age fit", "Affordability"}


def test_premium_chain_and_rebate():
    p = R.get_product("LIC-894")
    res = R.compute_premium(product=p, gender="M", age=24, smoker=False, sum_assured=2_400_000, mode="YEARLY",
                            ppt="REGULAR", term=20)
    assert res["rebate_pct"] == 18.0                       # age 18-30, SA >= 20L
    assert res["base_premium"] > res["net_annual_premium"]
    assert res["gst_amount"] == pytest.approx(res["instalment_pre_gst"] * 0.18, abs=0.02)


def test_loading_and_modal_loading_applied():
    p = R.get_product("AVIVA-LSP")
    plain = R.compute_premium(product=p, gender="M", age=30, smoker=False, sum_assured=5_000_000, mode="YEARLY",
                              ppt="REGULAR", term=30)
    rated = R.compute_premium(product=p, gender="M", age=30, smoker=False, sum_assured=5_000_000, mode="HALF_YEARLY",
                              ppt="REGULAR", term=30, medical_loading_pct=40)
    assert rated["medical_loading_amount"] == pytest.approx(plain["net_annual_premium"] * 0.4, abs=0.02)
    assert rated["modal_loading_pct"] == 2.0 and rated["instalments_per_year"] == 2


def test_smoker_pays_more():
    p = R.get_product("AVIVA-LSP")
    args = dict(product=p, gender="M", age=30, sum_assured=5_000_000, mode="YEARLY", ppt="REGULAR", term=30)
    assert R.compute_premium(smoker=True, **args)["base_premium"] > R.compute_premium(smoker=False, **args)["base_premium"]


def test_minimum_instalment_premium_is_enforced_with_a_suggestion():
    p = R.get_product("LIC-894")
    with pytest.raises(R.RulesError) as exc:
        R.compute_premium(product=p, gender="M", age=24, smoker=False, sum_assured=500_000, mode="YEARLY",
                          ppt="REGULAR", term=20)
    assert exc.value.code == "BELOW_MIN_PREMIUM" and exc.value.suggestion


def test_quote_input_validation():
    p = R.get_product("LIC-894")
    with pytest.raises(R.RulesError) as e:
        R.validate_quote_inputs(product=p, age=30, sum_assured=3_000_000, term=20, ppt="REGULAR", mode="YEARLY")
    assert e.value.code == "SA_TOO_HIGH"
    with pytest.raises(R.RulesError) as e:
        R.validate_quote_inputs(product=p, age=30, sum_assured=2_000_000, term=10, ppt="REGULAR", mode="YEARLY")
    assert e.value.code == "TERM_OUT_OF_RANGE"
    with pytest.raises(R.RulesError) as e:
        R.validate_quote_inputs(product=p, age=30, sum_assured=2_000_000, term=15, ppt="LIMITED_15", mode="YEARLY")
    assert e.value.code == "PPT_TOO_LONG"
    with pytest.raises(R.RulesError) as e:
        R.validate_quote_inputs(product=p, age=47, sum_assured=2_000_000, term=15, ppt="REGULAR", mode="YEARLY")
    assert e.value.code == "NOT_ELIGIBLE"


def test_inr_formatting():
    assert R.inr(1_250_000) == "₹12,50,000"
    assert R.inr(25_000_000) == "₹2,50,00,000"
    assert R.inr(999) == "₹999"


def test_validation_message_hides_checksum_details():
    for bad in ('123456789012', '246813579025'):
        assert 'checksum' not in R.validate_aadhaar(bad).lower()


def test_mock_ekyc_record_is_deterministic_and_covers_unknown_numbers():
    assert R.mock_ekyc_record('246813579026')['age'] == 24
    n = '298765432105'
    a = R.mock_ekyc_record(n)
    assert a == R.mock_ekyc_record(n) and 21 <= a['age'] <= 60


def test_onboarded_product_is_listed_and_priced_by_its_script(calculation_service):
    import httpx

    product = dict(code="custom-pytest", name="Pytest Term", insurer="Test", uin="999N999V01", type="Term",
                   category="TERM", entry_age={"min": 18, "max": 60}, maturity_age={"min": 28, "max": 75},
                   sum_assured={"min": 100000, "max": None}, policy_term={"min": 10, "max": 30},
                   premium_modes=["YEARLY"], ppt_options=["REGULAR"], smoker_rates=False,
                   min_instalment_premium=1000, highlights=[])
    script = """
    def net = 2 * sumAssured / 1000
    def mode = [modal_loading_pct: 0, modal_loading_amount: 0, instalments_per_year: 1, instalment_pre_gst: net,
                gst_amount: 0, total_instalment: net, annual_premium_with_gst: net]
    return [rate_label: 'Test', age_band: 'all', rate_per_1000_sa: 2, base_premium: net, rebate_pct: 0,
            rebate_amount: 0, ppt_factor: 1, ppt_adjustment: 0, medical_loading_pct: medicalLoadingPct,
            medical_loading_amount: 0, net_annual_premium: net, gst_pct: 0, modes: [YEARLY: mode]]
    """
    saved = httpx.put(f"{calculation_service}/api/v1/premium-scripts/custom-pytest",
                      json={"script": script, "product": product}, trust_env=False)
    assert saved.status_code == 200, saved.text
    assert R.get_product("custom-pytest")["sum_assured"]["max"] is None
    res = R.compute_premium(product=R.get_product("custom-pytest"), gender="M", age=30, smoker=False,
                            sum_assured=1_000_000, mode="YEARLY", ppt="REGULAR", term=20)
    assert res["total_instalment"] == 2000


def test_unsafe_script_is_refused(calculation_service):
    import httpx

    response = httpx.put(f"{calculation_service}/api/v1/premium-scripts/custom-unsafe",
                         json={"script": "Runtime.getRuntime()", "product": {}}, trust_env=False)
    assert response.status_code == 422
