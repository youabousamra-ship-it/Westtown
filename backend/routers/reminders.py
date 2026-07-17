from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/reminders")
async def get_reminders(u: dict = Depends(get_current_user)):
    rows = await db.reminders.find({"company_id": COMPANY}, {"_id": 0}).sort("order", 1).to_list(2000)
    return rows


@router.post("/reminders")
async def add_reminder(body: ReminderIn, u: dict = Depends(require_owner)):
    last = await db.reminders.find({"company_id": COMPANY}, {"_id": 0, "order": 1}).sort("order", -1).to_list(1)
    order = (last[0]["order"] + 1) if last else 0
    doc = {"id": new_id(), "company_id": COMPANY, "category": body.category.strip() or "General",
           "text": body.text.strip(), "active": body.active, "order": order, "created_at": now_iso()}
    await db.reminders.insert_one(doc)
    return clean(doc)


@router.patch("/reminders/{rid}")
async def patch_reminder(rid: str, body: ReminderPatch, u: dict = Depends(require_owner)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.reminders.update_one({"id": rid, "company_id": COMPANY}, {"$set": upd})
    return await db.reminders.find_one({"id": rid}, {"_id": 0})


@router.delete("/reminders/{rid}")
async def del_reminder(rid: str, u: dict = Depends(require_owner)):
    await db.reminders.delete_one({"id": rid, "company_id": COMPANY})
    return {"ok": True}
