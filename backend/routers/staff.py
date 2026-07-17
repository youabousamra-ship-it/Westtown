from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/staff")
async def get_staff(u: dict = Depends(require_owner)):
    rows = await db.users.find({"company_id": COMPANY}, {"_id": 0, "pin_hash": 0}).to_list(500)
    return rows


@router.post("/staff")
async def add_staff(body: StaffIn, u: dict = Depends(require_owner)):
    doc = {"id": new_id(), "company_id": COMPANY, "name": body.name.strip(), "phone": body.phone,
           "role": body.role, "status": "active", "pin_hash": hash_pin(body.pin), "created_at": now_iso()}
    await db.users.insert_one(doc)
    return {k: doc[k] for k in ("id", "name", "phone", "role", "status")}


@router.patch("/staff/{sid}")
async def patch_staff(sid: str, body: StaffPatch, u: dict = Depends(require_owner)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.users.update_one({"id": sid, "company_id": COMPANY}, {"$set": upd})
    return {"ok": True}


@router.delete("/staff/{sid}")
async def del_staff(sid: str, u: dict = Depends(require_owner)):
    await db.users.delete_one({"id": sid, "company_id": COMPANY})
    return {"ok": True}
