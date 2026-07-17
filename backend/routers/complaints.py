from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/complaints")
async def get_complaints(status_f: Optional[str] = Query(None, alias="status"), u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if status_f:
        q["status"] = status_f
    return await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)


@router.post("/complaints")
async def add_complaint(body: ComplaintIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "status": "open",
                "date": body.date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.complaints.insert_one(doc)
    return clean(doc)


@router.patch("/complaints/{cid}")
async def patch_complaint(cid: str, body: ComplaintPatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.complaints.update_one({"id": cid, "company_id": COMPANY}, {"$set": upd})
    return await db.complaints.find_one({"id": cid}, {"_id": 0})


@router.delete("/complaints/{cid}")
async def del_complaint(cid: str, u: dict = Depends(get_current_user)):
    await db.complaints.delete_one({"id": cid, "company_id": COMPANY})
    return {"ok": True}
