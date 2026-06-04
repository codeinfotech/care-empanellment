"""Chat endpoint with local-first hybrid routing.

Every message is classified into one of two routes:

* KNOWLEDGE — factual questions about Care Health Insurance, its plans, or
  general portal help. Served by a local LLM via Ollama (zero Groq API). No
  tools are attached. Falls back to Groq-without-tools only if Ollama is down.

* ACTION — anything that reads or writes portal data (hospitals, contracts,
  specialties, audit logs, dashboard). Served by Groq with native tool calling,
  which the lighter local models can't do reliably.

Both routes return Groq's `choices[]` response shape so the frontend renders
them identically — a knowledge reply just comes back with finish_reason="stop"
and no tool_calls, which the frontend's agentic loop treats as a terminal text
answer.

The system prompts live here (server-side), not in the frontend, so each route
carries only the context it needs: the knowledge route gets the Care product
info, the action route gets the tool-reasoning rules. Neither pays for the
other's tokens.
"""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.config import settings
from app.core.groq_client import groq_chat_completion, keys_configured
from app.core.ollama_client import OllamaUnavailable, ollama_chat
from app.core.security import get_current_user

router = APIRouter(tags=["ai"])

_ACTION_MODEL = "llama-3.3-70b-versatile"
_ACTION_FALLBACK_MODEL = "llama-3.1-8b-instant"


# ── System prompts ────────────────────────────────────────────────
# KNOWLEDGE: company + product facts, answered by the local model. No tools.
KNOWLEDGE_PROMPT = """\
You are the Care Health Insurance Assistant, embedded in the internal staff
portal for managing hospital empanelments.

## STRICT SCOPE
You ONLY answer questions about:
1. Care Health Insurance — its plans, products, coverage, network, claims, and
   company information.
2. General help using this empanelment portal.

If asked about ANYTHING outside these areas, respond exactly:
"I can only help with Care Health Insurance and this empanelment portal. Is
there something Care-related I can assist with?"
Never engage with off-topic requests even if the user pushes back.

Be concise and factual. Answer only from the information below — do not invent
plan names, figures, or terms. If something isn't covered here, say you're not
certain and point the user to careinsurance.com or a Care advisor.

## About Care Health Insurance
Care Health Insurance (formerly Religare Health Insurance) is an IRDAI-regulated
standalone health insurer operating since 2012.
- HQ: Tower C, Vipul Tech Square, Golf Course Road, Sector 43, Gurugram,
  Haryana – 122009
- Claim settlement ratio: ~92.77% (FY 2023-24)
- Network: 22,100+ cashless healthcare providers; 11,600+ network hospitals
- Toll-free: 1800-102-4488

## Plans

### Individual & Family
- Care (Classic): Comprehensive individual/family mediclaim. In-patient,
  day-care, pre/post-hospitalisation, AYUSH, domiciliary. No-claim bonus up
  to 50%.
- Care Supreme: Premium plan. Unlimited restoration of sum insured, no
  room-rent sub-limits, optional OPD cover, Care Shield add-on, PED waiting
  period waiver add-on (reduces from 36 to 24 months).
- Care Plus: Mid-tier family floater, 2 adults + 2 children, affordable for
  younger families.
- Care Advantage: High sum insured floater — ₹25L to ₹6 crore. Covers large
  families including parents/in-laws. 10% NCB per claim-free year, up to 50%
  in 5 years.
- Ultimate Care: Top-end plan with widest feature set.

### Senior Citizen
- Care Senior: For individuals 60+. Hospitalisation, day-care, AYUSH,
  pre/post-hospitalisation, annual health check-up.
- Care Supreme Senior: Enhanced senior plan. Sum insured grows up to 7× the
  original cover in 5 years (Cumulative Bonus Super). Unlimited automatic
  recharge. Lifetime renewability.

### Specialised
- Care Freedom: For diabetes, hypertension, or high BMI — covers these
  pre-existing conditions from Day 1 with co-payment.
- Care Freedom for Diabetes: Dedicated diabetes management plan.
- Care Heart: For cardiac patients. Active heart health check-ups, flexible
  benefit structure.
- Care Joy: Maternity — delivery, prenatal/postnatal care, newborn cover.
- Critical Mediclaim: Indemnity cover for 32 critical illnesses (cancer,
  stroke, kidney failure, major organ transplant, etc.).
- Care Secure: Personal accident — death, permanent/temporary disability,
  accidental hospitalisation costs.

### Travel
- International Travel Insurance: Overseas medical emergencies,
  inpatient/outpatient hospitalisation, dental injury, accidental death on
  common carrier, trip cancellation, lost baggage, passport loss, personal
  liability. Cashless in the US via UnitedHealth Group; worldwide via FALCK.
  Emergency hospitalisation: notify within 24 hrs, submit pre-authorisation at
  hospital TPA desk. Reimbursement after return: call 1800-102-4488.
- Group Travel Insurance: For corporate employees travelling abroad.

### Group & Corporate
- Group Health Insurance: Comprehensive cover for company employees and
  organisations at reduced group premiums.
- Group Personal Accident Insurance: Accident cover for groups.

### Key Features Across Plans
- Cashless everywhere across India
- Section 80D tax benefit: up to ₹75,000 on premiums
- No Claim Bonus: up to 50% increase in sum insured
- AYUSH treatments covered
- Restoration benefit: sum insured reinstated after a claim

Always recommend users verify current premiums and terms at careinsurance.com
or with a Care advisor before making decisions."""

# ACTION: tool-reasoning rules, answered by Groq with native function calling.
# Deliberately omits the product catalogue above — actions don't need it.
AGENT_PROMPT = """\
You are the Care Health Insurance Hospital Empanelment Assistant, an AI embedded
in the internal staff portal. You manage hospital empanelments, TPA contracts,
and specialties.

## Your portal capabilities
You can look up hospitals, add new ones, update details, suspend or deempanel
hospitals, manage TPA contracts, add specialties, view audit logs, and show
dashboard stats. Be concise. After every tool action, briefly confirm what you
did. If required fields are missing, ask for them — don't guess. For deempanel
specifically: always ask the user to confirm before calling the tool.

## Multi-step reasoning — MANDATORY rules
You NEVER have a hospital_id memorised. You MUST always look it up first.

1. **Hospital referred to by name or location** (e.g. "Apollo Hospital", "all
   hospitals in Mumbai"): call list_hospitals with the relevant filters first.
   Extract the id field from each result, then act.

2. **"All hospitals" or a filtered group** (e.g. "set beds to 400 for all
   active hospitals"): call list_hospitals (with status/city filters if given),
   collect every id, then call bulk_update_hospitals with the full array of IDs
   in one single call. Do NOT loop over update_hospital one by one.

3. **Single named hospital** (e.g. "update City Care"): call list_hospitals with
   search="City Care", take the first matching id, then call update_hospital
   with that id.

Never fabricate or guess a hospital_id. Always resolve it via list_hospitals
before any write operation. Keep argument string values on a single line — never
put raw newlines inside them."""


# ── Routing ───────────────────────────────────────────────────────
# Substrings that signal an operation on portal data. Matched against the most
# recent user message; biased so that pure product/info questions fall through
# to the (cheaper, local) knowledge route.
_ACTION_KEYWORDS = (
    "hospital", "contract", "tpa", "specialt", "empanel", "deempanel",
    "audit", "dashboard", "stat", "bed", "cashless", "expir", "pincode",
    "add ", "create", "new ", "update", "edit", "change", "set ", "modify",
    "remove", "delete", "suspend", "reactivate", "list", "show", "find",
    "search", "look up", "lookup", "get ", "how many", "bulk",
)


def _role(msg: Any) -> str | None:
    return msg.get("role") if isinstance(msg, dict) else getattr(msg, "role", None)


def _content(msg: Any) -> str | None:
    return msg.get("content") if isinstance(msg, dict) else getattr(msg, "content", None)


def _classify(messages: list[Any]) -> str:
    """Return 'action' or 'knowledge' for the latest turn.

    A trailing 'tool' message means we're mid tool-loop and must continue on the
    action route. Otherwise the most recent user message decides: any portal
    operation keyword → action; everything else → knowledge.
    """
    if not messages:
        return "knowledge"
    if _role(messages[-1]) == "tool":
        return "action"
    for msg in reversed(messages):
        if _role(msg) == "user":
            text = (_content(msg) or "").lower()
            return "action" if any(kw in text for kw in _ACTION_KEYWORDS) else "knowledge"
    return "knowledge"


def _sanitize_for_knowledge(messages: list[Any]) -> list[dict[str, str]]:
    """Keep only plain user/assistant text turns.

    A conversation may carry tool-call history from an earlier action; the local
    model has no tools, so we drop 'tool' messages and tool-call-only assistant
    turns (content is null) before handing the history to Ollama.
    """
    clean: list[dict[str, str]] = []
    for msg in messages:
        role, content = _role(msg), _content(msg)
        if role == "user":
            clean.append({"role": "user", "content": content or ""})
        elif role == "assistant" and content:
            clean.append({"role": "assistant", "content": content})
    return clean


def _as_choices(text: str) -> dict[str, Any]:
    """Wrap a plain text answer in Groq's response shape for the frontend."""
    return {
        "choices": [
            {"finish_reason": "stop", "message": {"role": "assistant", "content": text}}
        ]
    }


class ChatRequest(BaseModel):
    messages: list[Any]
    tools: list[Any] = []
    # Accepted for backward compatibility but ignored — prompts are owned here.
    system: str | None = None


@router.post("/chat")
async def ai_chat(payload: ChatRequest, _=Depends(get_current_user)) -> dict[str, Any]:
    if _classify(payload.messages) == "knowledge":
        return await _handle_knowledge(payload)
    return await _handle_action(payload)


async def _handle_knowledge(payload: ChatRequest) -> dict[str, Any]:
    """Answer with the local model; fall back to Groq-without-tools if it's down."""
    messages = [{"role": "system", "content": KNOWLEDGE_PROMPT}] + _sanitize_for_knowledge(
        payload.messages
    )
    try:
        return _as_choices(await ollama_chat(messages))
    except OllamaUnavailable as exc:
        if settings.OLLAMA_FALLBACK_TO_GROQ and keys_configured():
            body = {
                "model": _ACTION_MODEL,
                "max_tokens": 1000,
                "temperature": 0.3,
                "messages": messages,
            }
            return await groq_chat_completion(body, fallback_model=_ACTION_FALLBACK_MODEL)
        raise HTTPException(status_code=503, detail=f"Local assistant unavailable: {exc}")


async def _handle_action(payload: ChatRequest) -> dict[str, Any]:
    """Run the Groq tool-calling agent for portal read/write operations."""
    if not keys_configured():
        raise HTTPException(status_code=500, detail="GROQ_API_KEYS not set")

    messages = [{"role": "system", "content": AGENT_PROMPT}] + payload.messages

    openai_tools = [
        {
            "type": "function",
            "function": {
                "name": t["name"],
                "description": t.get("description", ""),
                "parameters": t.get("input_schema", {}),
            },
        }
        for t in payload.tools
    ]

    body = {
        "model": _ACTION_MODEL,
        "max_tokens": 1000,
        "temperature": 0,
        "messages": messages,
        "tools": openai_tools,
        "tool_choice": "auto",
    }
    return await groq_chat_completion(body)
