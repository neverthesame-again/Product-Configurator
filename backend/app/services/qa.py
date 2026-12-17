"""'Ask the underwriter agent': answers from the structured case context only (deterministic)."""
from __future__ import annotations

from typing import Any

from .rules_engine import DECISION_LABELS, inr


def answer(question: str, quote: dict[str, Any] | None, profile: dict[str, Any] | None,
           recommended: dict[str, Any] | None) -> dict[str, Any]:
    q = question.lower()

    if quote is None:
        if profile is None:
            return {"answer": "I don't have a case yet. Enter an Aadhaar number first and I can explain the product options.",
                    "sources": []}
        if recommended and any(w in q for w in ("recommend", "why", "product", "which", "best")):
            return {"answer": f"I recommended {recommended['name']}. {recommended.get('reason') or ''}".strip(),
                    "sources": ["Product Recommender Agent"]}
        return {"answer": "I can explain the product recommendation now. Generate a quotation and I can also explain the "
                          "decision, premium, documents and underwriting checks.", "sources": []}

    fin = quote["underwriting"]["financial"]
    med = quote["underwriting"]["medical"]
    prem = quote.get("premium")

    if any(w in q for w in ("document", "proof", "paper", "submit")):
        docs = quote["documents"]
        text = "Required documents: " + "; ".join(docs) + "." if docs else "No documents are required because the case is declined."
        return {"answer": text, "sources": ["Decision Agent: doc_requirements"]}
    if any(w in q for w in ("premium", "price", "cost", "gst", "pay", "instalment", "installment")):
        if not prem:
            return {"answer": "No premium is quoted because the case is declined.", "sources": ["Pricing Agent"]}
        return {"answer": (f"Base premium {inr(prem['base_premium'])}, rebate {prem['rebate_pct']}%, medical loading "
                           f"{prem['medical_loading_pct']}%, modal loading {prem['modal_loading_pct']}%, GST "
                           f"{prem['gst_pct']:.0f}%. You pay {inr(prem['total_instalment'])} per instalment "
                           f"({prem['mode'].replace('_', ' ').lower()})."), "sources": ["Pricing Agent: apply_loadings"]}
    if any(w in q for w in ("hlv", "human life", "cap", "sum assured", "cover")):
        text = (f"Maximum HLV is {inr(fin['hlv']['max_hlv'])} (income × {fin['hlv']['multiplier']}). "
                f"Your HLV ratio is {fin['hlv_ratio']}.")
        if quote.get("suggested_sum_assured"):
            text += f" A counter-offer of {inr(quote['suggested_sum_assured'])} keeps you within the cap."
        return {"answer": text, "sources": ["Financial UW Agent: hlv_calc"]}
    if any(w in q for w in ("pir", "income ratio", "afford")):
        return {"answer": f"Premium-to-income ratio is {fin['pir'] * 100:.1f}%.", "sources": ["Financial UW Agent: pir_calc"]}
    if any(w in q for w in ("medical", "disease", "condition", "emr", "loading", "health")):
        return {"answer": " ".join(med["reasons"]) + f" (EMR {med['emr_total']}).", "sources": ["Medical Risk Agent"]}

    label = DECISION_LABELS[quote["decision"]]
    reasons = " ".join(f"{r['message']}." for r in quote["reasons"] if r["decision"] != "STP_ACCEPT") or \
        "All checks passed within straight-through limits."
    return {"answer": f"The decision is {label}. {reasons}", "sources": ["Decision Agent: decision_matrix"]}
