"""Financial UW Agent: HLV, premium-to-income and income-floor checks."""
from __future__ import annotations

from ..services.rules_engine import DECISION_LABELS, compute_premium, financial_assess, hlv_calc, inr
from .base import AgentContext, AgentResult, BaseAgent


class FinancialUWAgent(BaseAgent):
    name = "Financial UW Agent"
    goal = "Run the HLV, PIR and income floor checks"
    label = "Run financial underwriting"
    step_id = "financial"
    tools = ["hlv_calc", "pir_calc"]

    async def run(self, ctx: AgentContext) -> AgentResult:
        i = ctx.inputs
        product, age, income, sa = i["product"], i["age"], i["annual_income"], i["sum_assured"]
        loading = ctx.results["medical"].output["loading_pct"]

        await self.think(ctx, f"Checking {inr(sa)} cover against an income of {inr(income)}")
        hlv = await self.tool(
            ctx, "hlv_calc", {"annual_income": income, "age": age}, lambda: hlv_calc(income, age),
            lambda r: f"Max HLV = income × {r['multiplier']} = {inr(r['max_hlv'])}",
        )

        def _pir() -> dict:
            est = compute_premium(product=product, gender=i["gender"], age=age, smoker=i["smoker"], sum_assured=sa,
                                  mode=i["mode"], ppt=i["ppt"], term=i["policy_term"], medical_loading_pct=loading,
                                  enforce_min=False)
            prem = est["annual_premium_with_gst"]
            return {"estimated_annual_premium": prem, "existing_premiums": i["existing_premiums"],
                    "pir_pct": round((i["existing_premiums"] + prem) / income * 100, 2)}

        pir = await self.tool(
            ctx, "pir_calc", {"annual_income": income, "existing_premiums": i["existing_premiums"], "sum_assured": sa},
            _pir, lambda r: f"Premium-to-income ratio = {r['pir_pct']}%",
        )
        res = financial_assess(age=age, income=income, sa=sa, annual_premium=pir["estimated_annual_premium"],
                               existing_premiums=i["existing_premiums"], product=product)
        warn = res["decision"] != "STP_ACCEPT"
        await self.finish(ctx, f"Financial decision: {DECISION_LABELS[res['decision']]} (HLV ratio {res['hlv_ratio']})",
                          {"decision": res["decision"], "hlv_ratio": res["hlv_ratio"], "pir": res["pir"]}, warn=warn)
        return AgentResult(self.name, True, DECISION_LABELS[res["decision"]], res)
