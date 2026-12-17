"""Pricing Agent: premium, loadings, rebates and GST from the illustrative rate table."""
from __future__ import annotations

from ..services.rules_engine import age_band, compute_premium, inr, rate_table
from .base import AgentContext, AgentResult, BaseAgent


class PricingAgent(BaseAgent):
    name = "Pricing Agent"
    goal = "Calculate premium, loadings, rebates and GST"
    label = "Calculate premium"
    step_id = "pricing"
    tools = ["rate_table", "apply_loadings"]

    async def run(self, ctx: AgentContext) -> AgentResult:
        i = ctx.inputs
        product, age = i["product"], i["age"]
        loading = ctx.results["medical"].output["loading_pct"]
        # A case already declined should come back as a Decline quote, not fail on the minimum-premium check.
        declined = "DECLINE" in (ctx.results["medical"].output["decision"], ctx.results["financial"].output["decision"])

        def _rate() -> dict:
            band = age_band(age)
            key = "Y" if (i["smoker"] and product.get("smoker_rates")) else "N"
            rt = rate_table()
            return {"age_band": band, "smoker_rate_applied": key == "Y", "label": rt["_label"],
                    "rate_per_1000_sa": rt["rates"][product["code"]][i["gender"]][key][band]}

        await self.think(ctx, "Looking up the illustrative rate for this age band, gender and smoker status")
        rate = await self.tool(ctx, "rate_table", {"product": product["code"], "gender": i["gender"], "age": age,
                                                   "smoker": i["smoker"]}, _rate,
                               lambda r: f"₹{r['rate_per_1000_sa']} per ₹1,000 SA ({r['label']})")
        premium = await self.tool(
            ctx, "apply_loadings",
            {"sum_assured": i["sum_assured"], "medical_loading_pct": loading, "mode": i["mode"], "ppt": i["ppt"]},
            lambda: compute_premium(product=product, gender=i["gender"], age=age, smoker=i["smoker"],
                                    sum_assured=i["sum_assured"], mode=i["mode"], ppt=i["ppt"], term=i["policy_term"],
                                    medical_loading_pct=loading, enforce_min=not declined),
            lambda r: f"Base {inr(r['base_premium'])} → rebate {r['rebate_pct']}% → medical {r['medical_loading_pct']}% → GST {r['gst_pct']:.0f}%",
        )
        await self.finish(ctx, f"Premium: {inr(premium['total_instalment'])} {premium['mode'].replace('_', ' ').lower()} (incl. GST)",
                          {"total_instalment": premium["total_instalment"], "rate": rate["rate_per_1000_sa"]})
        return AgentResult(self.name, True, "Premium calculated", {"premium": premium, "rate": rate})
