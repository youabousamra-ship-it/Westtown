from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/expenses")
async def get_expenses(date_from: Optional[str] = None, date_to: Optional[str] = None,
                       truck_id: Optional[str] = None, u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if date_from and date_to:
        q["date"] = {"$gte": date_from, "$lte": date_to}
    if truck_id:
        q["truck_id"] = truck_id
    return await db.expenses.find(q, {"_id": 0}).sort("date", -1).to_list(5000)


@router.post("/expenses")
async def add_expense(body: ExpenseIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_by": u["name"], "created_at": now_iso()})
    await db.expenses.insert_one(doc)
    return clean(doc)


@router.delete("/expenses/{xid}")
async def del_expense(xid: str, u: dict = Depends(require_owner)):
    await db.expenses.delete_one({"id": xid, "company_id": COMPANY})
    return {"ok": True}


@router.get("/payroll")
async def payroll(date_from: str, date_to: str, u: dict = Depends(require_owner)):
    rows = await _payroll(date_from, date_to)
    return {"from": date_from, "to": date_to, "rows": rows,
            "total_hours": round(sum(r["hours"] for r in rows), 2),
            "total_gross": round(sum(r["gross_pay"] for r in rows), 2)}
