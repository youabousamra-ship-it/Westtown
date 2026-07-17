from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/inspections")
async def get_inspections(date_from: Optional[str] = None, date_to: Optional[str] = None,
                          u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if date_from and date_to:
        q["date"] = {"$gte": date_from, "$lte": date_to}
    rows = await db.inspections.find(q, {"_id": 0}).sort("created_at", -1).to_list(3000)
    return {"items": INSPECTION_ITEMS, "rows": rows}


@router.post("/inspections")
async def add_inspection(body: InspectionIn, u: dict = Depends(get_current_user)):
    failed = [k for k, v in body.items.items() if not v]
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "passed": len(failed) == 0,
                "failed_items": failed,
                "date": body.date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.inspections.insert_one(doc)
    return clean(doc)


@router.delete("/inspections/{iid}")
async def del_inspection(iid: str, u: dict = Depends(get_current_user)):
    await db.inspections.delete_one({"id": iid, "company_id": COMPANY})
    return {"ok": True}
