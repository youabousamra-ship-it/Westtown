from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/storage")
async def get_storage(status_f: Optional[str] = Query(None, alias="status"), u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if status_f:
        q["status"] = status_f
    rows = await db.storage.find(q, {"_id": 0}).sort("entry_date", -1).to_list(5000)
    rows = [_storage_enrich(s) for s in rows]
    stored = [s for s in rows if s.get("status", "stored") == "stored"]
    return {"rows": rows, "stored_count": len(stored),
            "accruing_total": round(sum(s["accrued_fee"] for s in stored), 2)}


@router.post("/storage")
async def add_storage(body: StorageIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "status": "stored",
                "release_date": "", "created_by": u["name"], "created_at": now_iso()})
    await db.storage.insert_one(doc)
    return _storage_enrich(clean(doc))


@router.patch("/storage/{sid}")
async def patch_storage(sid: str, body: StoragePatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    if upd.get("status") == "released" and not upd.get("release_date"):
        upd["release_date"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.storage.update_one({"id": sid, "company_id": COMPANY}, {"$set": upd})
    s = await db.storage.find_one({"id": sid}, {"_id": 0})
    return _storage_enrich(s) if s else {"ok": True}


@router.delete("/storage/{sid}")
async def del_storage(sid: str, u: dict = Depends(require_owner)):
    await db.storage.delete_one({"id": sid, "company_id": COMPANY})
    return {"ok": True}
