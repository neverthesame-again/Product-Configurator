"""Medical Risk Agent: map declared conditions to EMR points and a medical decision."""
from __future__ import annotations

from ..services.rules_engine import DECISION_LABELS, medical_assess
from .base import AgentContext, AgentResult, BaseAgent


class MedicalRiskAgent(BaseAgent):
    name = "Medical Risk Agent"
    goal = "Map pre-existing conditions to a rating (EMR points) and a decision"
    label = "Assess medical risk"
    step_id = "medical"
    tools = ["disease_rule_lookup"]

    async def run(self, ctx: AgentContext) -> AgentResult:
        codes: list[str] = ctx.inputs["diseases"]
        await self.think(
            ctx, f"Reviewing {len(codes)} declared condition(s)" if codes else "No pre-existing conditions declared"
        )
        res = await self.tool(
            ctx, "disease_rule_lookup", {"codes": codes}, lambda: medical_assess(codes),
            lambda r: f"Total EMR {r['emr_total']} across {len(r['items'])} condition(s)",
        )
        warn = res["decision"] != "STP_ACCEPT"
        extra = f", +{res['loading_pct']}% loading" if res["loading_pct"] else ""
        await self.finish(
            ctx, f"Medical decision: {DECISION_LABELS[res['decision']]} (EMR {res['emr_total']}{extra})",
            {"decision": res["decision"], "emr_total": res["emr_total"]}, warn=warn,
        )
        return AgentResult(self.name, True, DECISION_LABELS[res["decision"]], res)
