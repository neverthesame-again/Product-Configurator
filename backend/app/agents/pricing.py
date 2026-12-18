"""Pricing Agent: runs the product's Groovy premium script."""
from __future__ import annotations

from ..services.rules_engine import compute_premium, inr
from .base import AgentContext, AgentResult, BaseAgent


class PricingAgent(BaseAgent):
    name = "Pricing Agent"
    goal = "Calculate premium, loadings, rebates and GST"
    label = "Calculate premium"
    step_id = "pricing"
    tools = ["premium_script"]

    async def run(self, ctx: AgentContext) -> AgentResult:
        i = ctx.inputs
        product, age = i["product"], i["age"]
        loading = ctx.results["medical"].output["loading_pct"]
        # A case already declined should come back as a Decline quote, not fail on the minimum-premium check.
        declined = "DECLINE" in (ctx.results["medical"].output["decision"], ctx.results["financial"].output["decision"])

        await self.think(ctx, f"Running the premium script configured for {product['code']}")
        premium = await self.tool(
            ctx, "premium_script",
            {"product": product["code"], "gender": i["gender"], "age": age, "smoker": i["smoker"],
             "sum_assured": i["sum_assured"], "medical_loading_pct": loading, "mode": i["mode"], "ppt": i["ppt"]},
            lambda: compute_premium(product=product, gender=i["gender"], age=age, smoker=i["smoker"],
                                    sum_assured=i["sum_assured"], mode=i["mode"], ppt=i["ppt"], term=i["policy_term"],
                                    medical_loading_pct=loading, enforce_min=not declined),
            lambda r: f"₹{r['rate_per_1000_sa']} per ₹1,000 SA → base {inr(r['base_premium'])} → rebate {r['rebate_pct']}% → medical {r['medical_loading_pct']}% → GST {r['gst_pct']:.0f}%",
        )
        await self.finish(ctx, f"Premium: {inr(premium['total_instalment'])} {premium['mode'].replace('_', ' ').lower()} (incl. GST)",
                          {"total_instalment": premium["total_instalment"], "rate": premium["rate_per_1000_sa"]})
        return AgentResult(self.name, True, "Premium calculated", {"premium": premium})
