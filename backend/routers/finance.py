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


@router.get("/aaa-revenue")
async def get_aaa_revenue(week: str, u: dict = Depends(require_owner)):
    doc = await db.aaa_revenue.find_one({"company_id": COMPANY, "week": week}, {"_id": 0})
    return {"week": week, "amount": float((doc or {}).get("amount") or 0)}


@router.post("/aaa-revenue")
async def set_aaa_revenue(body: AaaRevenueIn, u: dict = Depends(require_owner)):
    await db.aaa_revenue.update_one(
        {"company_id": COMPANY, "week": body.week},
        {"$set": {"amount": float(body.amount), "updated_at": now_iso(),
                  "id": new_id(), "company_id": COMPANY, "week": body.week}},
        upsert=True,
    )
    return {"week": body.week, "amount": float(body.amount)}


@router.get("/labor-cost")
async def labor_cost(date_from: str, date_to: str, u: dict = Depends(require_owner)):
    """Owner-only: weekly labor cost vs sales, per driver."""
    pay = await _payroll(date_from, date_to)
    ents = await db.entries.find(
        {"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
         "status": {"$nin": ["canceled", "void"]}}, {"_id": 0}
    ).to_list(50000)
    sales_by: Dict[str, float] = {}
    for e in ents:
        n = e.get("driver_name") or ""
        sales_by[n] = sales_by.get(n, 0) + float(e.get("amount") or 0)
    rows = []
    for r in pay:
        name = r.get("employee_name", "")
        sales = round(sales_by.get(name, 0), 2)
        labor = r.get("gross_pay", 0)
        rows.append({
            "driver_name": name, "hours": r.get("hours", 0),
            "wage_per_hour": r.get("wage_per_hour", 0), "labor_cost": labor,
            "sales": sales,
            "labor_pct": round((labor / sales) * 100, 1) if sales else 0,
        })
    rows.sort(key=lambda x: -x["sales"])
    total_labor = round(sum(r["labor_cost"] for r in rows), 2)
    total_sales = round(sum(float(e.get("amount") or 0) for e in ents), 2)
    aaa = await db.aaa_revenue.find_one({"company_id": COMPANY, "week": date_from}, {"_id": 0})
    return {
        "from": date_from, "to": date_to, "rows": rows,
        "total_labor": total_labor, "total_sales": total_sales,
        "total_hours": round(sum(r["hours"] for r in rows), 2),
        "labor_pct_of_sales": round((total_labor / total_sales) * 100, 1) if total_sales else 0,
        "aaa_revenue": float((aaa or {}).get("amount") or 0),
    }
