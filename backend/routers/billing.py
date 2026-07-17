from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.post("/charges")
async def create_charge(body: ChargeIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_at": now_iso()})
    await db.charges.insert_one(doc)
    return clean(doc)


@router.post("/charges/settle")
async def settle(driver: str, date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    rows = await db.charges.find({
        "company_id": COMPANY, "driver_name": driver,
        "date": {"$gte": date_from, "$lte": date_to},
        "charge_type": {"$in": ["equipment", "damage"]},
    }, {"_id": 0}).to_list(1000)
    total = sum(float(r.get("amount") or 0) for r in rows)
    if total > 0:
        await db.charges.insert_one({
            "id": new_id(), "company_id": COMPANY, "driver_name": driver,
            "charge_type": "payment", "description": "Charges settled on payday",
            "amount": total, "date": date_to, "created_at": now_iso(),
        })
    return {"ok": True, "settled": round(total, 2)}


@router.get("/balances")
async def balances(u: dict = Depends(get_current_user)):
    rows = await _balances()
    return {"rows": rows, "total_outstanding": round(sum(r["balance"] for r in rows if r["balance"] > 0), 2)}


@router.get("/payday")
async def payday(date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    entries = await db.entries.find({
        "company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
        "status": {"$ne": "canceled"},
    }, {"_id": 0}).to_list(20000)
    charges = await db.charges.find({
        "company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
    }, {"_id": 0}).to_list(20000)
    byd: Dict[str, dict] = {}

    def row(name):
        return byd.setdefault(name, {"driver_name": name, "total_sales": 0.0, "cash_collected": 0.0,
                                     "card_total": 0.0, "check_total": 0.0, "owed": 0.0, "turned_in": 0.0,
                                     "battery_sales": 0.0, "equipment": 0.0, "damages": 0.0, "net_owed": 0.0})
    for e in entries:
        r = row(e["driver_name"])
        a = float(e.get("amount") or 0)
        r["total_sales"] += a
        pm = e.get("payment_method")
        if pm == "cash":
            r["cash_collected"] += a
            if e.get("turned_in"):
                r["turned_in"] += a
            else:
                r["owed"] += a
        elif pm == "card":
            r["card_total"] += a
        elif pm == "check":
            r["check_total"] += a
        if e.get("entry_type") == "battery":
            r["battery_sales"] += a
    for c in charges:
        r = row(c["driver_name"])
        a = float(c.get("amount") or 0)
        if c["charge_type"] == "equipment":
            r["equipment"] += a
        elif c["charge_type"] == "damage":
            r["damages"] += a
    rows = []
    for r in byd.values():
        r["net_owed"] = round(r["owed"] + r["equipment"] + r["damages"], 2)
        for k in list(r.keys()):
            if isinstance(r[k], float):
                r[k] = round(r[k], 2)
        rows.append(r)
    rows.sort(key=lambda x: -x["net_owed"])
    totals = {k: round(sum(r[k] for r in rows), 2) for k in
              ("total_sales", "owed", "turned_in", "equipment", "damages", "net_owed")}
    return {"from": date_from, "to": date_to, "rows": rows, "totals": totals}
