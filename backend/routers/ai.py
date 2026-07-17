import os
from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.post("/ai/ask")
async def ai_ask(body: AiAskIn, u: dict = Depends(require_owner)):
    import json as _json
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    key = os.environ.get("EMERGENT_LLM_KEY", "")
    if not key:
        raise HTTPException(500, "AI key not configured")
    ctx = await _ai_context()
    system = (
        "You are the operations assistant for West Town Towing, a towing company. "
        "Answer the owner's question using ONLY the JSON business data provided. "
        "Be concise and practical. Use dollar amounts and driver/truck names. "
        "period_totals has ready sales/calls/expenses/net_profit for today, this_week, this_month, this_year and last_month — use them for time-based questions. "
        "The detailed breakdowns (revenue_by_driver, unpaid, trucks, etc.) are for THIS MONTH. "
        "If the data can't answer the question, say so briefly and suggest what to track. "
        "Do not invent numbers.\n\nBUSINESS DATA (JSON):\n" + _json.dumps(ctx, default=str)
    )
    sid = body.session_id or new_id()
    chat = LlmChat(api_key=key, session_id=sid, system_message=system).with_model("anthropic", "claude-sonnet-4-6")
    try:
        answer = await chat.send_message(UserMessage(text=body.question.strip()))
    except Exception as e:
        logger.exception("AI ask failed")
        raise HTTPException(502, f"AI request failed: {e}")
    await db.ai_chats.insert_one({"id": new_id(), "company_id": COMPANY, "session_id": sid,
                                  "question": body.question, "answer": str(answer),
                                  "by": u["name"], "created_at": now_iso()})
    return {"answer": str(answer), "session_id": sid}
