"""Shared Groq chat-completions client.

Centralises API-key rotation and the 401/429/tool_use_failed retry logic so
every route that talks to Groq (the chatbot, the document parser, …) shares one
battle-tested code path instead of copy-pasting it.
"""

from typing import Any
import asyncio
import os

import httpx
from fastapi import HTTPException

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"

_MAX_RETRIES = 6
_BACKOFF_SECONDS = [2, 5, 10, 20, 40, 60]
# If Groq asks us to wait longer than this (e.g. a daily-token-limit "try again
# in 8m"), don't silently sleep — fail fast so the caller gets a quick, clear
# error instead of a request that hangs for minutes.
_MAX_RETRY_WAIT_SECONDS = 12.0


def _parse_retry_after(value: str | None) -> float | None:
    """Groq sends retry-after as a number of seconds; ignore anything else."""
    if not value:
        return None
    try:
        return float(value)
    except ValueError:
        return None

# Load all keys at import time; cycle through them on 429s
_raw_keys = [
    k.strip()
    for k in os.getenv("GROQ_API_KEYS", os.getenv("GROQ_API_KEY", "")).split(",")
    if k.strip()
]
_current_key_index = 0  # tracks position for round-robin rotation
# Keys that Groq rejected with 401 — skipped on future requests until restart
_dead_keys: set[str] = set()


def keys_configured() -> bool:
    """True if at least one Groq API key was loaded from the environment."""
    return bool(_raw_keys)


def _live_keys() -> list[str]:
    """All configured keys that haven't been marked dead."""
    return [k for k in _raw_keys if k not in _dead_keys]


def _next_key() -> str:
    """Return the next live API key in the round-robin rotation."""
    global _current_key_index
    live = _live_keys()
    if not live:
        return ""
    key = live[_current_key_index % len(live)]
    _current_key_index = (_current_key_index + 1) % len(live)
    return key


async def groq_chat_completion(
    body: dict[str, Any],
    *,
    retry_tool_use_failed: bool = True,
    fallback_model: str | None = None,
) -> dict[str, Any]:
    """POST a chat-completions request to Groq with key rotation + retries.

    Returns the raw Groq JSON response on success. Raises HTTPException on
    unrecoverable errors (no keys, all keys invalid, or a non-retryable status).

    If ``fallback_model`` is given and the primary model is rate-limited (429),
    the request is retried once on that model. Useful on the free tier where a
    heavy model (e.g. llama-3.3-70b) hits its daily token cap but a lighter one
    (llama-3.1-8b-instant) still has budget.
    """
    if not _raw_keys:
        raise HTTPException(status_code=500, detail="GROQ_API_KEYS not set")

    try:
        return await _attempt_model(body, retry_tool_use_failed)
    except HTTPException as exc:
        if (
            exc.status_code == 429
            and fallback_model
            and body.get("model") != fallback_model
        ):
            return await _attempt_model({**body, "model": fallback_model}, retry_tool_use_failed)
        raise


async def _attempt_model(
    body: dict[str, Any],
    retry_tool_use_failed: bool,
) -> dict[str, Any]:
    """Run one model's request through the key-rotation + retry loop."""
    async with httpx.AsyncClient(timeout=120.0) as client:
        # Start with a fresh key for this request; rotate on each 429/401
        api_key = _next_key()
        for attempt in range(_MAX_RETRIES):
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }
            response = await client.post(GROQ_URL, headers=headers, json=body)

            if response.status_code == 200:
                data = response.json()
                # Groq returns 200 but flags a malformed tool-call syntax error in the
                # body. Retry immediately — the same request almost always succeeds next.
                error_code = (
                    data.get("error", {}).get("code")
                    if isinstance(data.get("error"), dict)
                    else None
                )
                if (
                    retry_tool_use_failed
                    and error_code == "tool_use_failed"
                    and attempt < _MAX_RETRIES - 1
                ):
                    await asyncio.sleep(1)
                    continue
                return data

            # Groq's newer validation returns HTTP 400 (not 200) when the model
            # hallucinates <function> tags instead of native tool_calls. The
            # original retry logic only covered the 200-with-error-body path;
            # this branch catches the 400 path and retries identically.
            if response.status_code == 400 and retry_tool_use_failed and attempt < _MAX_RETRIES - 1:
                try:
                    err_body = response.json()
                    if (
                        isinstance(err_body.get("error"), dict)
                        and err_body["error"].get("code") == "tool_use_failed"
                    ):
                        await asyncio.sleep(1)
                        continue
                except Exception:
                    pass  # not a tool_use_failed 400 — fall through to generic raise

            # Invalid/expired key — mark it dead so it's skipped, then try another key
            if response.status_code == 401 and attempt < _MAX_RETRIES - 1:
                _dead_keys.add(api_key)
                next_key = _next_key()
                if next_key and next_key != api_key:
                    api_key = next_key
                    continue  # retry immediately with a different key, no sleep
                # No other live key to fall back to — stop retrying
                raise HTTPException(
                    status_code=401,
                    detail="All configured GROQ_API_KEYS are invalid.",
                )

            if response.status_code == 429 and attempt < _MAX_RETRIES - 1:
                # Prefer the header's exact wait time; fall back to exponential backoff
                retry_after = _parse_retry_after(
                    response.headers.get("retry-after")
                    or response.headers.get("x-ratelimit-reset")
                )
                wait = retry_after if retry_after is not None else _BACKOFF_SECONDS[attempt]

                # A wait this long means a sustained limit (e.g. daily token cap);
                # rotating keys won't help if they share an org. Fail fast instead
                # of hanging the request for minutes.
                if wait > _MAX_RETRY_WAIT_SECONDS:
                    raise HTTPException(
                        status_code=429,
                        detail=f"Groq rate limit reached. Try again in ~{round(wait)}s.",
                    )

                # Rotate to next key, then wait out the (short) limit
                api_key = _next_key()
                await asyncio.sleep(wait)
                continue

            raise HTTPException(status_code=response.status_code, detail=response.text)

    # Exhausted retries without returning — should be unreachable in practice
    raise HTTPException(status_code=502, detail="Groq request failed after retries")
