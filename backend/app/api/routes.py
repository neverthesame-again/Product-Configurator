"""HTTP endpoints. Business logic lives in the rules engine and the agents; routes only wire them up."""
from __future__ import annotations

import json
from typing import Any, Literal

from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse

from ..agents.recommender import recommendation_view
from ..models.schemas import (
    AadhaarFetchIn, AadhaarOtpIn, AskIn, ProductSelectIn, QuoteIn, SessionOut, SuggestIn,
)
from ..services import qa, quote_store
from ..services.bancs_service import fetch_customer_associated_policies
from ..services.rules_engine import RulesError, disease_master, income_bands, score_products
from ..state import bus, orchestrator, sessions

router = APIRouter()


@router.post("/session", response_model=SessionOut)
async def create_session() -> SessionOut:
    return SessionOut(session_id=sessions.create().id)


@router.post("/aadhaar/otp/send")
async def send_otp(body: AadhaarOtpIn) -> dict[str, Any]:
    session = sessions.get(body.session_id)
    number = "".join(body.aadhaar.split())
    return await orchestrator.send_otp(session, number)


@router.post("/aadhaar/fetch")
async def fetch_aadhaar(body: AadhaarFetchIn) -> dict[str, Any]:
    session = sessions.get(body.session_id)
    number = "".join(body.aadhaar.split())  # tolerate "1234 5678 9012"
    return await orchestrator.run_identity(session, number, "".join(body.otp.split()))


@router.get("/bancs/associated-policies")
async def get_bancs_associated_policies(
    first_name: str | None = Query(default=None),
    last_name: str | None = Query(default=None),
    dob: str | None = Query(default=None, description="ISO YYYY-MM-DD or DD/MM/YYYY"),
    full_name: str | None = Query(default=None),
    party_cust_no: str | None = Query(default=None),
) -> dict[str, Any]:
    """Direct TCS BaNCS party search -> associated policies lookup."""
    resolved_name = full_name or " ".join(p for p in (first_name, last_name) if p)
    return await fetch_customer_associated_policies(
        full_name=resolved_name,
        dob_iso=dob,
        first_name=first_name,
        last_name=last_name,
        party_cust_no=party_cust_no,
    )


@router.get("/income-bands")
async def list_income_bands() -> list[dict[str, Any]]:
    return income_bands()


@router.get("/products")
async def list_products(
    age: int = Query(ge=0, le=120),
    gender: Literal["M", "F"] = "M",
    annual_income: int | None = Query(default=None, gt=0),
) -> dict[str, Any]:
    return recommendation_view(score_products(age, gender, annual_income))


@router.post("/product/select")
async def select_product(body: ProductSelectIn) -> dict[str, Any]:
    return await orchestrator.select_product(sessions.get(body.session_id), body.product_code)


@router.get("/diseases")
async def list_diseases() -> dict[str, Any]:
    systems: dict[str, list[dict[str, str]]] = {}
    for d in disease_master()["diseases"]:
        systems.setdefault(d["system"], []).append({"code": d["code"], "name": d["name"]})
    return {"systems": [{"system": s, "items": items} for s, items in systems.items()]}


@router.post("/underwriting/suggest")
async def suggest(body: SuggestIn) -> dict[str, Any]:
    return await orchestrator.suggest(
        sessions.get(body.session_id), body.product_code, body.annual_income, body.income_band,
    )


@router.post("/quote/generate")
async def generate_quote(body: QuoteIn) -> dict[str, Any]:
    session = sessions.get(body.session_id)
    return await orchestrator.run_quote(session, body.model_dump())


@router.get("/quote/{quote_id}")
async def get_quote(quote_id: str) -> dict[str, Any]:
    quote = quote_store.load_quote(quote_id)
    if quote is None:
        raise RulesError("QUOTE_NOT_FOUND", "Quote not found.", field="quote_id", status=404)
    return quote


@router.post("/agent/ask")
async def ask(body: AskIn) -> dict[str, Any]:
    session = sessions.get(body.session_id)
    quote = quote_store.load_quote(body.quote_id) if body.quote_id else None
    recommended = None
    if session.profile and session.recommended_code:
        rec = score_products(session.profile["age"], session.profile["gender"])
        recommended = next((p for p in recommendation_view(rec)["products"] if p["code"] == session.recommended_code), None)
        if recommended:
            recommended = {**recommended, "reason": rec["reason"]}
    return qa.answer(body.question, quote, session.profile, recommended)


@router.get("/agent/stream/{session_id}")
async def agent_stream(session_id: str, request: Request, after: int = 0, once: bool = False) -> StreamingResponse:
    """Server-Sent Events. ``after`` / Last-Event-ID resume a stream; ``once=true`` replays history and closes."""
    sessions.get(session_id)
    last_id = request.headers.get("last-event-id", "")
    if last_id.isdigit():
        after = max(after, int(last_id))

    async def gen():
        yield "retry: 3000\n\n"
        async for ev in bus.subscribe(session_id, after=after, once=once):
            if ev is None:
                yield ": keep-alive\n\n"
                continue
            yield f"id: {ev['id']}\nevent: agent\ndata: {json.dumps(ev, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        gen(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )
