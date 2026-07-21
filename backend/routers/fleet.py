from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/trucks")
async def get_trucks(u: dict = Depends(get_current_user)):
    return await db.trucks.find({"company_id": COMPANY}, {"_id": 0}).sort("name", 1).to_list(1000)


@router.post("/trucks")
async def add_truck(body: TruckIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_at": now_iso()})
    await db.trucks.insert_one(doc)
    return clean(doc)


@router.patch("/trucks/{tid}")
async def patch_truck(tid: str, body: TruckIn, u: dict = Depends(get_current_user)):
    await db.trucks.update_one({"id": tid, "company_id": COMPANY}, {"$set": body.dict()})
    return await db.trucks.find_one({"id": tid}, {"_id": 0})


@router.delete("/trucks/{tid}")
async def del_truck(tid: str, u: dict = Depends(require_owner)):
    await db.trucks.delete_one({"id": tid, "company_id": COMPANY})
    return {"ok": True}


@router.get("/assignments")
async def get_assignments(date: str, u: dict = Depends(get_current_user)):
    return await db.assignments.find({"company_id": COMPANY, "date": date}, {"_id": 0}).to_list(500)


@router.post("/assignments")
async def set_assignment(body: AssignIn, u: dict = Depends(get_current_user)):
    await db.assignments.update_one(
        {"company_id": COMPANY, "date": body.date, "truck_id": body.truck_id},
        {"$set": {"id": new_id(), "company_id": COMPANY, "date": body.date,
                  "truck_id": body.truck_id, "driver_name": body.driver_name}},
        upsert=True)
    return {"ok": True}


@router.delete("/assignments/{aid}")
async def del_assignment(aid: str, u: dict = Depends(get_current_user)):
    await db.assignments.delete_one({"id": aid, "company_id": COMPANY})
    return {"ok": True}


@router.get("/fleet/alerts")
async def fleet_alerts(u: dict = Depends(get_current_user)):
    trucks = await db.trucks.find({"company_id": COMPANY}, {"_id": 0}).to_list(1000)
    out = []
    for t in trucks:
        a = _truck_alerts(t)
        if a:
            out.append({"truck_id": t["id"], "truck_name": t["name"], "alerts": a})
    return {"count": len(out), "trucks": out}


@router.get("/maintenance")
async def get_maintenance(truck_id: Optional[str] = None, u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if truck_id:
        q["truck_id"] = truck_id
    rows = await db.maintenance.find(q, {"_id": 0}).sort("date", -1).to_list(5000)
    owner = u["role"] == "owner"
    return [_maint_public(m, owner) for m in rows]


@router.post("/maintenance")
async def add_maintenance(body: MaintenanceIn, u: dict = Depends(get_current_user)):
    total = round(float(body.parts_cost or 0) + float(body.labor_cost or 0), 2)
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "total_cost": total,
                "created_by": u["name"], "created_at": now_iso()})
    await db.maintenance.insert_one(doc)
    # feed P&L: log an expense for the total cost
    if total > 0:
        await db.expenses.insert_one({
            "id": new_id(), "company_id": COMPANY,
            "category": MAINT_TO_EXPENSE.get(body.service_type, "repair"),
            "description": f"{body.service_type.title()} — {body.truck_name}" + (f" ({body.notes})" if body.notes else ""),
            "amount": total, "date": body.date, "truck_id": body.truck_id,
            "invoice_base64": body.photo_base64, "source": "maintenance", "maintenance_id": doc["id"],
            "created_by": u["name"], "created_at": now_iso()})
    # update truck service dates / mileage
    upd: Dict[str, Any] = {"last_service_date": body.date}
    if body.mileage:
        upd["mileage"] = body.mileage
    if body.next_service_date:
        upd["next_service_date"] = body.next_service_date
    # monthly maintenance tracking (clears the reminder for 30 days)
    _monthly = {"oil": "last_oil_date", "grease": "last_grease_date", "filters": "last_filter_date"}
    if body.service_type in _monthly:
        upd[_monthly[body.service_type]] = body.date
    await db.trucks.update_one({"id": body.truck_id, "company_id": COMPANY}, {"$set": upd})
    return _maint_public(doc, u["role"] == "owner")


@router.delete("/maintenance/{mid}")
async def del_maintenance(mid: str, u: dict = Depends(require_owner)):
    await db.maintenance.delete_one({"id": mid, "company_id": COMPANY})
    # remove the paired auto-created expense so P&L isn't double-counted
    await db.expenses.delete_one({"company_id": COMPANY, "source": "maintenance", "maintenance_id": mid})
    return {"ok": True}
