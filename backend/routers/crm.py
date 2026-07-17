from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/customers")
async def get_customers(ctype: Optional[str] = None, q: Optional[str] = None, u: dict = Depends(get_current_user)):
    query: Dict[str, Any] = {"company_id": COMPANY}
    if ctype and ctype != "all":
        query["ctype"] = ctype
    rows = await db.customers.find(query, {"_id": 0}).sort("name", 1).to_list(5000)
    if q:
        ql = q.lower()
        qd = _digits(q)
        rows = [r for r in rows if ql in (r.get("name", "").lower())
                or (qd and qd in _digits(r.get("phone", "")))]
    # attach lightweight stats
    for r in rows:
        _, stats = await _customer_history(r.get("phone", ""))
        r["calls"] = stats["calls"]
        r["total_spent"] = stats["total_spent"]
        r["last_call"] = stats["last_call"]
    return rows


@router.post("/customers")
async def add_customer(body: CustomerIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_by": u["name"], "created_at": now_iso()})
    await db.customers.insert_one(doc)
    return clean(doc)


@router.patch("/customers/{cid}")
async def patch_customer(cid: str, body: CustomerIn, u: dict = Depends(get_current_user)):
    await db.customers.update_one({"id": cid, "company_id": COMPANY}, {"$set": body.dict()})
    return await db.customers.find_one({"id": cid}, {"_id": 0})


@router.delete("/customers/{cid}")
async def del_customer(cid: str, u: dict = Depends(require_owner)):
    await db.customers.delete_one({"id": cid, "company_id": COMPANY})
    return {"ok": True}


@router.get("/customers/lookup")
async def customer_lookup(phone: str, u: dict = Depends(get_current_user)):
    d = _digits(phone)
    if not d or len(d) < 7:
        return {"customer": None, "stats": {"calls": 0, "total_spent": 0.0, "last_call": ""}, "recent": []}
    rows = await db.customers.find({"company_id": COMPANY}, {"_id": 0}).to_list(5000)
    match = next((r for r in rows if _digits(r.get("phone", "")) == d), None)
    history, stats = await _customer_history(phone)
    return {"customer": match, "stats": stats, "recent": history[:5]}


@router.get("/customers/{cid}")
async def customer_detail(cid: str, u: dict = Depends(get_current_user)):
    c = await db.customers.find_one({"id": cid, "company_id": COMPANY}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Customer not found")
    history, stats = await _customer_history(c.get("phone", ""))
    return {"customer": c, "history": history, "stats": stats}
