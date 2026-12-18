"""Orchestrator: plans the order of the agents, runs them, merges the results."""
from __future__ import annotations

import hashlib
import hmac
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from ..config import aadhaar_hash_salt
from ..services import quote_store
from ..services.event_bus import EventBus
from ..services.rules_engine import (
    DISCLAIMER, RulesError, get_product, hlv_calc, mask_aadhaar, ppt_years, resolve_income, rules,
    score_products, suggested_sum_assured, validate_aadhaar, validate_quote_inputs,
)
from ..services.sessions import Session
from .base import AgentContext, BaseAgent, pause
from .decision import DecisionAgent
from .financial import FinancialUWAgent
from .kyc import KYCAgent
from .medical import MedicalRiskAgent
from .pricing import PricingAgent
from .recommender import ProductRecommenderAgent, recommendation_view


class Orchestrator:
    name = "Orchestrator"
    goal = "Build the plan, sequence the agents and merge their results"
    tools = ["plan", "emit_event"]

    def __init__(self, bus: EventBus) -> None:
        self.bus = bus

    # -- tools -----------------------------------------------------------------------------

    @staticmethod
    def plan(agents: list[BaseAgent]) -> list[dict[str, str]]:
        return [{"id": a.step_id, "agent": a.name, "label": a.label, "status": "pending"} for a in agents]

    async def emit_event(self, session: Session, agent: str, type_: str, message: str,
                         data: dict[str, Any] | None = None, run: str = "activity") -> None:
        await AgentContext(session, self.bus, run, {}).emit(agent, type_, message, data)

    # -- run lifecycle ------------------------------------------------------------------------

    async def _execute(self, session: Session, flow: str, agents: list[BaseAgent],
                       inputs: dict[str, Any]) -> AgentContext:
        session.run_counter += 1
        ctx = AgentContext(session, self.bus, f"run-{session.run_counter}", inputs)
        steps = self.plan(agents)
        ok, error = True, None
        await ctx.emit(self.name, "PLAN", "Plan: " + " → ".join(f"{n}. {s['label']}" for n, s in enumerate(steps, 1)),
                       {"flow": flow, "steps": steps}, step="plan")
        await pause()
        try:
            for agent in agents:
                await ctx.emit(agent.name, "THINKING", f"Starting: {agent.goal}", step=agent.step_id, step_status="running")
                try:
                    ctx.results[agent.step_id] = await agent.run(ctx)
                except Exception as exc:
                    await ctx.emit(agent.name, "WARNING", f"{agent.name} stopped: {exc}", {"error": str(exc)},
                                   step=agent.step_id, step_status="warning")
                    raise
        except Exception as exc:
            ok, error = False, str(exc)
            raise
        finally:
            await ctx.emit(self.name, "DONE", "All agents finished" if ok else "Run stopped",
                           {"ok": ok, "error": error, "flow": flow}, step="plan")
        return ctx

    # -- flows --------------------------------------------------------------------------------

    @staticmethod
    def _number_ref(number: str) -> str:
        """Salted hash that ties an OTP request to one Aadhaar number without keeping the number."""
        return hmac.new(aadhaar_hash_salt().encode(), number.encode(), hashlib.sha256).hexdigest()

    async def send_otp(self, session: Session, number: str) -> dict[str, Any]:
        """Mock OTP. No SMS is sent and no code is generated: verification accepts whatever the user types."""
        err = validate_aadhaar(number)
        if err:
            raise RulesError("BAD_AADHAAR", err, field="aadhaar")
        cfg = rules()["aadhaar"]["otp"]
        now = time.time()
        prev = session.otp
        if prev and prev["ref"] == self._number_ref(number) and now - prev["sent_at"] < cfg["resend_after_seconds"]:
            wait = int(cfg["resend_after_seconds"] - (now - prev["sent_at"])) + 1
            raise RulesError("OTP_TOO_SOON", f"Please wait {wait} seconds before requesting another OTP.", field="otp", status=429)
        session.otp = {"ref": self._number_ref(number), "expires": now + cfg["ttl_seconds"], "sent_at": now}
        masked = mask_aadhaar(number)
        await self.emit_event(session, KYCAgent.name, "TOOL_RESULT",
                              f"send_otp: OTP sent to the mobile number linked with {masked}",
                              {"tool": "send_otp", "input": {"aadhaar": masked}, "output": {"sent": True, "valid_for_seconds": cfg["ttl_seconds"]}})
        return {"masked": masked, "length": cfg["length"], "expires_in": cfg["ttl_seconds"],
                "resend_after": cfg["resend_after_seconds"]}

    async def verify_otp(self, session: Session, number: str, otp: str) -> None:
        """Any non-empty OTP is accepted, but one must have been requested for this number and not expired."""
        st = session.otp
        if not st or st["ref"] != self._number_ref(number):
            raise RulesError("OTP_NOT_SENT", "Request an OTP for this Aadhaar number first.", field="otp")
        if time.time() > st["expires"]:
            session.otp = None
            raise RulesError("OTP_EXPIRED", "The OTP has expired. Request a new one.", field="otp")
        if not otp.strip():
            raise RulesError("OTP_REQUIRED", "Enter the OTP.", field="otp")
        session.otp = None  # single use
        await self.emit_event(session, KYCAgent.name, "DECISION", "OTP verified")

    async def run_identity(self, session: Session, aadhaar: str, otp: str) -> dict[str, Any]:
        """Steps 2-4: verify the OTP, fetch the (mock) Aadhaar profile, then recommend a product."""
        await self.verify_otp(session, aadhaar, otp)
        session.profile = None
        session.recommended_code = None
        session.selected_code = None
        ctx = await self._execute(session, "identity", [KYCAgent(), ProductRecommenderAgent()], {"aadhaar": aadhaar})
        return {"profile": ctx.results["kyc"].output["profile"], **ctx.results["recommend"].output}

    async def run_quote(self, session: Session, req: dict[str, Any]) -> dict[str, Any]:
        profile = session.profile
        if not profile:
            raise RulesError("NO_PROFILE", "Fetch the Aadhaar profile first.", field="session_id", status=409)
        if req["aadhaar_ref"] != profile["aadhaar_ref"]:
            raise RulesError("AADHAAR_MISMATCH", "This request does not match the verified applicant.", field="aadhaar_ref",
                             status=403)
        product = get_product(req["product_code"])
        try:
            validate_quote_inputs(product=product, age=profile["age"], sum_assured=req["sum_assured"],
                                  term=req["policy_term"], ppt=req["ppt"], mode=req["mode"])
        except RulesError as exc:
            await self.emit_event(session, self.name, "WARNING", f"Request rejected: {exc.message}",
                                  {"code": exc.code, "field": exc.field})
            raise

        income, band = resolve_income(req.get("annual_income"), req.get("income_band"))
        inputs = {
            "product": product, "age": profile["age"], "gender": profile["gender"], "annual_income": income,
            "smoker": req["smoker"], "sum_assured": req["sum_assured"], "policy_term": req["policy_term"],
            "ppt": req["ppt"], "mode": req["mode"], "existing_premiums": req["existing_premiums"],
            "diseases": req["diseases"],
        }
        ctx = await self._execute(session, "quote", [MedicalRiskAgent(), FinancialUWAgent(), PricingAgent(), DecisionAgent()],
                                  inputs)
        decision = ctx.results["decision"].output
        med = ctx.results["medical"].output
        fin = ctx.results["financial"].output
        premium = ctx.results["pricing"].output["premium"]

        quote = {
            "quote_id": "Q-" + uuid.uuid4().hex[:10].upper(),
            "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "run_id": ctx.run_id,
            "session_id": session.id,
            "disclaimer": DISCLAIMER,
            "product": {k: product[k] for k in ("code", "name", "insurer", "uin", "type", "category")},
            "applicant": {
                "name": profile["name"], "age": profile["age"], "gender": profile["gender"],
                "dob": profile.get("dob"),
                "aadhaar_masked": profile["aadhaar_masked"], "state": profile["address"]["state"],
                "district": profile["address"]["district"],
                "bancs_customer": profile.get("bancs_customer"),
                "associated_policies": profile.get("associated_policies") or [],
                "policy_multiplicity": profile.get("policy_multiplicity"),
            },
            "inputs": {
                "annual_income": income,
                "income_band": {"code": band["code"], "label": band["label"]} if band else None,
                "smoker": req["smoker"], "sum_assured": req["sum_assured"],
                "policy_term": req["policy_term"], "ppt": req["ppt"], "ppt_years": ppt_years(req["ppt"], req["policy_term"]),
                "mode": req["mode"], "existing_premiums": req["existing_premiums"],
                "conditions": [{"code": d["code"], "name": d["name"], "system": d["system"]} for d in med["items"]],
            },
            "decision": decision["decision"],
            "decision_label": decision["decision_label"],
            "reasons": decision["reasons"],
            "documents": decision["documents"],
            "suggested_sum_assured": decision["suggested_sum_assured"],
            "premium": None if decision["decision"] == "DECLINE" else premium,
            "underwriting": {"medical": med, "financial": fin},
            "assumptions": [n for n in (product.get("_note"), premium["rate_label"]) if n],
            "narrative": decision["narrative"],
            "can_proceed": decision["decision"] != "DECLINE",
        }
        quote_store.save_quote(quote)
        session.last_quote_id = quote["quote_id"]
        return quote

    # -- lighter interactions (events outside a full run) ----------------------------------------------

    async def select_product(self, session: Session, product_code: str) -> dict[str, Any]:
        product = get_product(product_code)
        profile = session.profile
        if not profile:
            raise RulesError("NO_PROFILE", "Fetch the Aadhaar profile first.", field="session_id", status=409)
        row = next(r for r in score_products(profile["age"], profile["gender"])["products"] if r["code"] == product_code)
        if not row["eligible"]:
            raise RulesError("NOT_ELIGIBLE", f"{product['name']}: {row['ineligible_reason']}", field="product_code")
        session.selected_code = product_code
        overridden = bool(session.recommended_code) and product_code != session.recommended_code
        agent = ProductRecommenderAgent.name
        if overridden:
            rec = get_product(session.recommended_code)
            await self.emit_event(session, agent, "WARNING",
                                  f"User override: chose {product['name']} instead of the recommended {rec['name']}",
                                  {"recommended": session.recommended_code, "selected": product_code})
        else:
            await self.emit_event(session, agent, "DECISION", f"User confirmed the recommendation: {product['name']}",
                                  {"selected": product_code})
        return {"product_code": product_code, "overridden": overridden}

    async def suggest(self, session: Session, product_code: str, annual_income: int | None,
                      income_band: str | None = None) -> dict[str, Any]:
        """Agent-suggested sum assured (HLV based) and a re-ranked recommendation once income is known."""
        annual_income, _ = resolve_income(annual_income, income_band)
        profile = session.profile
        if not profile:
            raise RulesError("NO_PROFILE", "Fetch the Aadhaar profile first.", field="session_id", status=409)
        product = get_product(product_code)
        age, gender = profile["age"], profile["gender"]
        hlv = hlv_calc(annual_income, age)
        sa = suggested_sum_assured(product, hlv["max_hlv"])
        await self.emit_event(session, "Financial UW Agent", "TOOL_RESULT",
                              f"hlv_calc: max HLV = income × {hlv['multiplier']}; suggested SA {sa:,}",
                              {"tool": "hlv_calc", "input": {"annual_income": annual_income, "age": age}, "output": hlv})
        scored = score_products(age, gender, annual_income)
        view = recommendation_view(scored)
        differs = bool(scored["recommended_code"]) and scored["recommended_code"] != product_code
        if differs:
            top = get_product(scored["recommended_code"])
            await self.emit_event(session, ProductRecommenderAgent.name, "DECISION",
                                  f"Re-ranked with income: {top['name']} now fits best", {"recommended": top["code"]})
        session.recommended_code = scored["recommended_code"] or session.recommended_code
        return {
            "hlv": hlv,
            "suggested_sum_assured": sa,
            "product_limits": {"sum_assured": product["sum_assured"], "policy_term": next(
                r["term_range"] for r in scored["products"] if r["code"] == product_code)},
            "recommendation": {**view, "differs_from_selected": differs},
        }
