"""Product Recommender Agent: hard-filter by eligibility, then rank by fit."""
from __future__ import annotations

from typing import Any

from ..services.rules_engine import eligibility_check, get_product, products, score_products
from .base import AgentContext, AgentResult, BaseAgent


def product_view(row: dict[str, Any]) -> dict[str, Any]:
    """Merge a scoring row with the full product config so the UI renders purely from the API."""
    p = get_product(row["code"])
    return {
        **p,
        "eligible": row["eligible"],
        "ineligible_reason": row["ineligible_reason"],
        "term_range": row["term_range"],
        "recommended": row["recommended"],
        "score": row["score"],
        "score_breakdown": row["score_breakdown"],
    }


def recommendation_view(scored: dict[str, Any]) -> dict[str, Any]:
    return {
        "products": [product_view(r) for r in scored["products"]],
        "recommended_code": scored["recommended_code"],
        "confidence": scored["confidence"],
        "reason": scored["reason"],
        "income_considered": scored["income_considered"],
    }


class ProductRecommenderAgent(BaseAgent):
    name = "Product Recommender Agent"
    goal = "Filter by eligibility, then rank by fit (age, income, protection gap)"
    label = "Recommend an eligible product"
    step_id = "recommend"
    tools = ["product_catalog", "eligibility_check"]

    async def run(self, ctx: AgentContext) -> AgentResult:
        profile = ctx.session.profile
        age, gender = profile["age"], profile["gender"]
        income = ctx.inputs.get("annual_income")

        await self.think(ctx, f"Looking for products that suit a {age}-year-old applicant")
        catalog = await self.tool(
            ctx, "product_catalog", {},
            lambda: [{"code": p["code"], "name": p["name"], "type": p["type"]} for p in products()],
            lambda r: f"{len(r)} products in the catalog",
        )
        elig = await self.tool(
            ctx, "eligibility_check", {"age": age, "products": [c["code"] for c in catalog]},
            lambda: {p["code"]: eligibility_check(p, age) for p in products()},
            lambda r: f"{sum(1 for v in r.values() if v['eligible'])} of {len(r)} products are eligible at age {age}",
        )
        await self.think(ctx, "Ranking eligible products: protection gap, age fit, affordability, savings preference")
        scored = score_products(age, gender, income)
        ctx.session.recommended_code = scored["recommended_code"]
        view = recommendation_view(scored)

        if scored["recommended_code"] is None:
            await self.finish(ctx, "No product is eligible for this applicant's age", {"eligibility": elig}, warn=True)
            return AgentResult(self.name, True, "No eligible product", view, ["No eligible product"])

        top = get_product(scored["recommended_code"])
        await self.finish(
            ctx,
            f"Recommending {top['name']} (confidence {scored['confidence']}%). {scored['reason']}",
            {"recommended": scored["recommended_code"], "confidence": scored["confidence"]},
        )
        return AgentResult(self.name, True, f"Recommended {top['name']}", view)
