"""Local Ollama chat client.

Knowledge questions (Care plans, policies, general company info) are answered by
a local LLM via the Ollama runtime instead of Groq — zero API usage, fully
offline. Action/CRUD queries still go to Groq, which does reliable tool calling.

The Ollama *runtime* is a separate native app — this pip package is only the
client. Install the runtime and pull the model once:
    brew install --cask ollama      # or download from ollama.com
    ollama pull llama3.2:3b
"""

from typing import Any

import httpx
from ollama import AsyncClient, ResponseError

from app.core.config import settings


class OllamaUnavailable(Exception):
    """The local Ollama runtime couldn't serve a request.

    Covers both 'server not running' (connection refused) and 'model not pulled'
    (404). The chat route catches this to optionally fall back to Groq.
    """


# The first call after a cold start loads the model into memory (10-30s); later
# calls are fast. Keep a generous timeout so that cold start doesn't error out.
_TIMEOUT = 120.0


async def ollama_chat(
    messages: list[dict[str, Any]],
    *,
    model: str | None = None,
    temperature: float = 0.3,
) -> str:
    """Send a chat to the local Ollama runtime and return the assistant's text.

    Raises OllamaUnavailable if the runtime is unreachable or the model is
    missing, so callers can fall back gracefully.
    """
    target_model = model or settings.OLLAMA_MODEL
    client = AsyncClient(host=settings.OLLAMA_BASE_URL, timeout=_TIMEOUT)
    try:
        resp = await client.chat(
            model=target_model,
            messages=messages,
            stream=False,
            options={"temperature": temperature},
        )
    except ResponseError as exc:
        # Most commonly the model hasn't been pulled yet.
        raise OllamaUnavailable(
            f"Ollama error: {exc}. Have you run `ollama pull {target_model}`?"
        ) from exc
    except (httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadError, ConnectionError) as exc:
        raise OllamaUnavailable(
            f"Can't reach Ollama at {settings.OLLAMA_BASE_URL} — is the Ollama app running?"
        ) from exc

    return resp["message"]["content"] or ""
