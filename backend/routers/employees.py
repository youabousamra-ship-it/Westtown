from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/employees")
async def get_employees(u: dict = Depends(get_current_user)):
    emps = await db.employees.find({"company_id": COMPANY}, {"_id": 0}).sort("name", 1).to_list(2000)
    out = []
    for e in emps:
        bal, _ = await _driver_balance(e["name"])
        stats, _ = await _employee_stats(e["name"])
        e["balance"] = bal
        e["calls"] = stats["calls"]
        e.setdefault("role", "driver")
        e.setdefault("status", "active")
        if u["role"] != "owner":
            e.pop("wage_per_hour", None)  # wages are owner-only
        out.append(e)
    return out


@router.post("/employees")
async def add_employee(body: EmployeeIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "role": "driver", "status": "active", "created_at": now_iso()})
    await db.employees.insert_one(doc)
    return clean(doc)


@router.patch("/employees/{eid}")
async def patch_employee(eid: str, body: EmployeeIn, u: dict = Depends(get_current_user)):
    data = body.dict()
    if u["role"] != "owner":
        existing = await db.employees.find_one({"id": eid}, {"_id": 0}) or {}
        data["wage_per_hour"] = existing.get("wage_per_hour", 0)  # only owners change wages
    await db.employees.update_one({"id": eid, "company_id": COMPANY}, {"$set": data})
    e = await db.employees.find_one({"id": eid}, {"_id": 0})
    return e


@router.delete("/employees/{eid}")
async def del_employee(eid: str, u: dict = Depends(require_owner)):
    await db.employees.delete_one({"id": eid, "company_id": COMPANY})
    return {"ok": True}


@router.get("/employees/profile")
async def employee_profile(name: str, u: dict = Depends(get_current_user)):
    emp = await db.employees.find_one({"company_id": COMPANY, "name": name}, {"_id": 0}) or {}
    if u["role"] != "owner":
        emp.pop("wage_per_hour", None)
    stats, ents = await _employee_stats(name)
    bal, ledger = await _driver_balance(name)
    ents_pub = sorted([entry_public(e) for e in ents], key=lambda x: x.get("date") or "", reverse=True)
    return {"name": name, "phone": emp.get("phone", ""), "role": emp.get("role", "driver"),
            "info": emp, "balance": bal, "ledger": ledger, "stats": stats, "entries": ents_pub}
