from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/fuel/sources")
async def get_fuel_sources(u: dict = Depends(get_current_user)):
    return await db.fuel_sources.find({"company_id": COMPANY}, {"_id": 0}).sort("kind", 1).to_list(200)


@router.post("/fuel/sources")
async def add_fuel_source(body: FuelSourceIn, u: dict = Depends(require_owner)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_at": now_iso()})
    await db.fuel_sources.insert_one(doc)
    return clean(doc)


@router.delete("/fuel/sources/{fid}")
async def del_fuel_source(fid: str, u: dict = Depends(require_owner)):
    await db.fuel_sources.delete_one({"id": fid, "company_id": COMPANY})
    return {"ok": True}


@router.get("/fuel")
async def get_fuel(truck_id: Optional[str] = None, date_from: Optional[str] = None,
                   date_to: Optional[str] = None, u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if truck_id:
        q["truck_id"] = truck_id
    if date_from and date_to:
        q["date"] = {"$gte": date_from, "$lte": date_to}
    return await db.fuel_logs.find(q, {"_id": 0}).sort("date", -1).to_list(5000)


@router.post("/fuel")
async def add_fuel(body: FuelIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_by": u["name"], "created_at": now_iso()})
    await db.fuel_logs.insert_one(doc)
    # feed P&L: deliveries into the tank, or station fills that cost money
    on_tank = "tank" in (body.source or "").lower()
    if body.cost > 0 and (body.kind == "delivery" or not on_tank):
        await db.expenses.insert_one({
            "id": new_id(), "company_id": COMPANY,
            "category": FUEL_TO_EXPENSE.get(body.fuel_type, "diesel"),
            "description": f"Fuel {body.kind} — {body.source}" + (f" ({body.truck_name})" if body.truck_name else ""),
            "amount": round(body.cost, 2), "date": body.date, "truck_id": body.truck_id,
            "source": "fuel", "fuel_id": doc["id"], "created_by": u["name"], "created_at": now_iso()})
    if body.truck_id and body.odometer:
        await db.trucks.update_one({"id": body.truck_id, "company_id": COMPANY}, {"$set": {"mileage": body.odometer}})
    return clean(doc)


@router.delete("/fuel/{fid}")
async def del_fuel(fid: str, u: dict = Depends(require_owner)):
    await db.fuel_logs.delete_one({"id": fid, "company_id": COMPANY})
    await db.expenses.delete_one({"company_id": COMPANY, "source": "fuel", "fuel_id": fid})
    return {"ok": True}


@router.get("/fuel/summary")
async def fuel_summary(date_from: Optional[str] = None, date_to: Optional[str] = None,
                       u: dict = Depends(get_current_user)):
    logs = await db.fuel_logs.find({"company_id": COMPANY}, {"_id": 0}).to_list(50000)
    sources = await db.fuel_sources.find({"company_id": COMPANY}, {"_id": 0}).to_list(200)
    tank = next((s for s in sources if s.get("kind") == "tank"), None)
    capacity = float(tank.get("capacity") or 0) if tank else 0
    tank_name = tank.get("name") if tank else "On-site Tank"

    # tank level = diesel delivered - diesel pulled from the tank
    delivered = sum(float(l.get("gallons") or 0) for l in logs
                    if l.get("kind") == "delivery" and l.get("source") == tank_name)
    pulled = sum(float(l.get("gallons") or 0) for l in logs
                 if l.get("kind") == "fill" and l.get("source") == tank_name)
    level = max(0.0, round(delivered - pulled, 1))
    if capacity and level > capacity:
        level = capacity
    pct = round(level / capacity * 100, 0) if capacity else 0

    # period totals
    inrange = logs
    if date_from and date_to:
        inrange = [l for l in logs if date_from <= (l.get("date") or "") <= date_to]
    gallons_period = round(sum(float(l.get("gallons") or 0) for l in inrange if l.get("kind") == "fill"), 1)
    cost_period = round(sum(float(l.get("cost") or 0) for l in inrange), 2)

    # per-truck MPG + gallons + simple theft anomaly detection
    bytruck: Dict[str, dict] = {}
    for l in logs:
        if l.get("kind") != "fill" or not l.get("truck_id"):
            continue
        t = bytruck.setdefault(l["truck_id"], {"truck_id": l["truck_id"], "truck_name": l.get("truck_name", ""),
                                               "fills": [], "gallons": 0.0})
        t["fills"].append(l)
        t["gallons"] += float(l.get("gallons") or 0)
    trucks = []
    anomalies = []
    for t in bytruck.values():
        fills = sorted([f for f in t["fills"] if f.get("odometer")], key=lambda x: float(x["odometer"]))
        mpg = 0.0
        if len(fills) >= 2:
            miles = float(fills[-1]["odometer"]) - float(fills[0]["odometer"])
            gal = sum(float(f.get("gallons") or 0) for f in fills[1:])
            mpg = round(miles / gal, 1) if gal > 0 else 0.0
        gals = [float(f.get("gallons") or 0) for f in t["fills"] if float(f.get("gallons") or 0) > 0]
        avg_fill = sum(gals) / len(gals) if gals else 0
        if len(gals) >= 3:
            for f in t["fills"]:
                g = float(f.get("gallons") or 0)
                if g > avg_fill * 1.6 and g - avg_fill > 5:
                    anomalies.append({"truck_name": t["truck_name"], "date": f.get("date"),
                                      "gallons": round(g, 1), "avg_fill": round(avg_fill, 1)})
        trucks.append({"truck_id": t["truck_id"], "truck_name": t["truck_name"],
                       "gallons": round(t["gallons"], 1), "mpg": mpg, "avg_fill": round(avg_fill, 1)})
    trucks.sort(key=lambda x: -x["gallons"])
    return {"tank": {"name": tank_name, "capacity": capacity, "level": level, "pct": pct,
                     "low": bool(capacity and level < capacity * 0.25)},
            "gallons_period": gallons_period, "cost_period": cost_period,
            "trucks": trucks, "anomalies": anomalies}
