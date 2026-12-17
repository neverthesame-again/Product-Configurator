"""Decision Agent: final decision (most severe wins), reasons and required documents."""
from __future__ import annotations

from ..config import llm_explain_enabled
from ..services import llm_explain
from ..services.rules_engine import DECISION_LABELS, documents_for, inr, rules, worst_decision
from .base import AgentContext, AgentResult, BaseAgent


class DecisionAgent(BaseAgent):
    name = "Decision Agent"
    goal = "Choose the final decision, reasons and documents required"
    label = "Decide and list required documents"
    step_id = "decision"
    tools = ["decision_matrix", "doc_requirements"]

    async def run(self, ctx: AgentContext) -> AgentResult:
        i = ctx.inputs
        med = ctx.results["medical"].output
        fin = ctx.results["financial"].output
        premium = ctx.results["pricing"].output["premium"]
        product, sa = i["product"], i["sum_assured"]

        await self.think(ctx, "Merging medical, financial and product-eligibility outcomes: the most severe one wins")
        matrix = await self.tool(
            ctx, "decision_matrix", {"medical": med["decision"], "financial": fin["decision"], "eligibility": "STP_ACCEPT"},
            lambda: {"final": worst_decision(med["decision"], fin["decision"], "STP_ACCEPT"),
                     "severity_order": rules()["decision_severity"]},
            lambda r: f"Final decision = {DECISION_LABELS[r['final']]}",
        )
        decision = matrix["final"]

        flags = set(fin["flags"])
        if med["decision"] in ("RATED", "MANUAL_REVIEW"):
            flags.add("MEDICAL_MANUAL")
        docs: list[str] = []
        if decision != "DECLINE":
            docs = await self.tool(
                ctx, "doc_requirements", {"sum_assured": sa, "flags": sorted(flags), "conditions": len(med["items"])},
                lambda: documents_for(sa, flags, has_conditions=bool(med["items"])),
                lambda r: f"{len(r)} document(s) required",
            )

        reasons = [{"source": "Product eligibility", "decision": "STP_ACCEPT",
                    "message": f"Age {i['age']} is within the entry age {product['entry_age']['min']}–{product['entry_age']['max']} for {product['name']}"}]
        reasons += [{"source": "Medical risk", "decision": med["decision"], "message": m} for m in med["reasons"]]
        reasons += [{"source": "Financial underwriting", "decision": c["decision"], "message": c["message"]} for c in fin["checks"]]

        suggested = fin["suggested_sum_assured"] if decision == "COUNTER_OFFER" else None
        narrative = None
        if llm_explain_enabled():
            await self.think(ctx, "LLM_EXPLAIN is on: asking the model for a friendly narrative. It cannot change the decision.")
            narrative = await llm_explain.narrate({
                "decision": DECISION_LABELS[decision], "product": product["name"], "sum_assured": inr(sa),
                "reasons": [r["message"] for r in reasons], "suggested_sum_assured": inr(suggested) if suggested else None,
                "total_instalment": None if decision == "DECLINE" else inr(premium["total_instalment"]),
            })

        await self.finish(
            ctx, f"Decision: {DECISION_LABELS[decision]}" + (f". Suggested SA {inr(suggested)}" if suggested else ""),
            {"decision": decision, "documents": len(docs)}, warn=decision != "STP_ACCEPT",
        )
        return AgentResult(self.name, True, DECISION_LABELS[decision], {
            "decision": decision, "decision_label": DECISION_LABELS[decision], "reasons": reasons,
            "documents": docs, "suggested_sum_assured": suggested, "narrative": narrative,
        })
