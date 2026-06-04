from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.groq_client import groq_chat_completion, keys_configured
from app.core.security import get_current_user

router = APIRouter(tags=["ai"])


class ChatRequest(BaseModel):
    messages: list[Any]
    tools: list[Any]
    system: str


@router.post("/chat")
async def ai_chat(payload: ChatRequest, _=Depends(get_current_user)):
    if not keys_configured():
        raise HTTPException(status_code=500, detail="GROQ_API_KEYS not set")

    messages = [{"role": "system", "content": payload.system}] + payload.messages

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
        "model": "llama-3.3-70b-versatile",
        "max_tokens": 1000,
        "temperature": 0,
        "messages": messages,
        "tools": openai_tools,
        "tool_choice": "auto",
    }

    return await groq_chat_completion(body)
