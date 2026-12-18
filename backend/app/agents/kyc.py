"""KYC Agent: fetch and normalise the (mock) Aadhaar eKYC record and compute age."""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import random
from datetime import date
from typing import Any

from ..config import aadhaar_hash_salt, latency_enabled
from ..services.bancs_service import fetch_customer_associated_policies, format_dob_for_bancs, split_full_name
from ..services.rules_engine import (
    RulesError, compute_age, dob_for_age, mask_aadhaar, mock_ekyc_record, rules, validate_aadhaar,
)
from .base import AgentContext, AgentResult, BaseAgent


def aadhaar_ref(number: str) -> str:
    """Opaque reference: a salted hash. The raw number is never stored."""
    return hmac.new(aadhaar_hash_salt().encode(), number.encode(), hashlib.sha256).hexdigest()[:20]


class KYCAgent(BaseAgent):
    name = "KYC Agent"
    goal = "Fetch and normalise the Aadhaar eKYC data, compute age, and retrieve associated BaNCS policies"
    label = "Verify identity (Aadhaar eKYC) & fetch BaNCS policies"
    step_id = "kyc"
    tools = ["aadhaar_lookup", "compute_age", "bancs_associated_policies"]

    @staticmethod
    async def _lookup(number: str) -> dict[str, Any]:
        if latency_enabled():
            lat = rules()["aadhaar"]["latency_ms"]
            await asyncio.sleep(random.uniform(lat["min"], lat["max"]) / 1000.0)
        return mock_ekyc_record(number)  # the raw number is never part of the record

    async def run(self, ctx: AgentContext) -> AgentResult:
        number: str = ctx.inputs["aadhaar"]
        masked = mask_aadhaar(number)

        await self.think(ctx, f"Validating the Aadhaar number {masked}")
        err = validate_aadhaar(number)
        if err:
            raise RulesError("BAD_AADHAAR", err, field="aadhaar")

        record = await self.tool(
            ctx, "aadhaar_lookup", {"aadhaar": masked}, lambda: self._lookup(number),
            lambda r: f"eKYC record located for {masked}",
        )

        dob = date.fromisoformat(record["dob"]) if record.get("dob") else dob_for_age(record["age"], record["days_past_birthday"])
        age = await self.tool(ctx, "compute_age", {"dob": dob.isoformat(), "as_of": date.today().isoformat()},
                              lambda: compute_age(dob), lambda a: f"Age last birthday = {a}")

        split_first, split_last = split_full_name(record["name"])
        first_name = record.get("first_name") or split_first
        last_name = record.get("last_name") or split_last
        dob_bancs = format_dob_for_bancs(dob.isoformat())
        bancs_result = await self.tool(
            ctx,
            "bancs_associated_policies",
            {"firstName": first_name, "lastName": last_name, "dob": dob_bancs},
            lambda: fetch_customer_associated_policies(
                full_name=record["name"],
                dob_iso=dob.isoformat(),
                first_name=first_name,
                last_name=last_name,
            ),
            lambda res: (
                f"Retrieved {len(res.get('associated_policies') or [])} associated policy(ies) from TCS BaNCS "
                f"({(res.get('bancs_customer') or {}).get('party_cust_no') or 'no customer match'}, {res.get('source', 'BANCS')})"
            ),
        )

        associated_policies = bancs_result.get("associated_policies") or []
        bancs_customer = bancs_result.get("bancs_customer")
        policy_multiplicity = bancs_result.get("multiplicity")

        profile = {
            "name": record["name"],
            "gender": record["gender"],
            "dob": dob.isoformat(),
            "age": age,
            "address": record["address"],
            "aadhaar_masked": masked,
            "aadhaar_ref": aadhaar_ref(number),
            "ekyc_verified": True,
            "ekyc_source": "Verified via Aadhaar eKYC",
            "bancs_customer": bancs_customer,
            "associated_policies": associated_policies,
            "policy_multiplicity": policy_multiplicity,
        }
        ctx.session.profile = profile
        await self.finish(
            ctx,
            f"Identity verified for {masked}; age {age}, {'female' if profile['gender'] == 'F' else 'male'}; "
            f"{len(associated_policies)} BaNCS associated policy(ies) found",
            {
                "age": age,
                "gender": profile["gender"],
                "associated_policies_count": len(associated_policies),
                "bancs_party_cust_no": (bancs_customer or {}).get("party_cust_no"),
            },
        )
        return AgentResult(self.name, True, "Identity verified", {"profile": profile})
