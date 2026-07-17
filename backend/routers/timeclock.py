from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.post("/timeclock/punch")
async def punch_in(body: PunchIn, u: dict = Depends(get_current_user)):
    open_p = await db.punches.find_one({"company_id": COMPANY, "employee_id": body.employee_id, "clock_out": None})
    if open_p:
        raise HTTPException(400, "Already clocked in")
    ci = datetime.now(timezone.utc)
    doc = {"id": new_id(), "company_id": COMPANY, "employee_id": body.employee_id,
           "employee_name": body.employee_name, "clock_in": ci.isoformat(), "clock_out": None,
           "date": ci.strftime("%Y-%m-%d"), "created_by": u["name"], "created_at": now_iso()}
    await db.punches.insert_one(doc)
    return clean(doc)


@router.post("/timeclock/out")
async def punch_out(body: PunchIn, u: dict = Depends(get_current_user)):
    p = await db.punches.find_one({"company_id": COMPANY, "employee_id": body.employee_id, "clock_out": None})
    if not p:
        raise HTTPException(400, "Not clocked in")
    await db.punches.update_one({"id": p["id"]}, {"$set": {"clock_out": now_iso(), "edited_by": u["name"]}})
    p = await db.punches.find_one({"id": p["id"]}, {"_id": 0})
    p["hours"] = _hours(p)
    return p


@router.get("/timeclock")
async def timeclock(date: str, u: dict = Depends(get_current_user)):
    rows = await db.punches.find({"company_id": COMPANY, "date": date}, {"_id": 0}).sort("clock_in", -1).to_list(2000)
    for r in rows:
        r["hours"] = _hours(r)
    open_now = [r for r in rows if not r.get("clock_out")]
    return {"punches": rows, "clocked_in_count": len(open_now),
            "total_hours": round(sum(r["hours"] for r in rows), 2)}


@router.patch("/timeclock/{pid}")
async def edit_punch(pid: str, body: PunchPatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    upd["edited_by"] = u["name"]
    await db.punches.update_one({"id": pid, "company_id": COMPANY}, {"$set": upd})
    p = await db.punches.find_one({"id": pid}, {"_id": 0})
    if p:
        p["hours"] = _hours(p)
    return p


@router.delete("/timeclock/{pid}")
async def del_punch(pid: str, u: dict = Depends(get_current_user)):
    await db.punches.delete_one({"id": pid, "company_id": COMPANY})
    return {"ok": True}


@router.get("/timeclock/summary")
async def timeclock_summary(date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    rows = await db.punches.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to}},
                                 {"_id": 0}).to_list(20000)
    byemp: Dict[str, dict] = {}
    for r in rows:
        e = byemp.setdefault(r["employee_id"], {"employee_id": r["employee_id"],
                                                "employee_name": r.get("employee_name", ""), "hours": 0.0, "shifts": 0})
        e["hours"] += _hours(r)
        e["shifts"] += 1
    out = [{**v, "hours": round(v["hours"], 2)} for v in byemp.values()]
    out.sort(key=lambda x: -x["hours"])
    return {"from": date_from, "to": date_to, "rows": out, "total_hours": round(sum(o["hours"] for o in out), 2)}


@router.get("/schedule")
async def schedule(date: str, u: dict = Depends(get_current_user)):
    wd = WEEKDAYS[datetime.strptime(date, "%Y-%m-%d").weekday()]
    emps = await db.employees.find({"company_id": COMPANY, "active": True}, {"_id": 0}).to_list(2000)
    overrides = await db.schedule_overrides.find({"company_id": COMPANY, "date": date}, {"_id": 0}).to_list(2000)
    ov_map = {o["employee_id"]: o for o in overrides}
    roster = []
    for e in emps:
        shift = (e.get("schedule") or {}).get(wd, "")
        if e["id"] in ov_map:
            o = ov_map[e["id"]]
            if o.get("off"):
                continue
            shift = o.get("shift", shift)
        if shift and shift != "off":
            roster.append({"employee_id": e["id"], "name": e["name"], "shift": shift})
    roster.sort(key=lambda x: (x["shift"], x["name"]))
    return {"date": date, "weekday": wd, "roster": roster}


@router.get("/schedule/active-weekdays")
async def active_weekdays(u: dict = Depends(get_current_user)):
    emps = await db.employees.find({"company_id": COMPANY, "active": True}, {"_id": 0, "schedule": 1}).to_list(2000)
    active = [wd for wd in WEEKDAYS
              if any((e.get("schedule") or {}).get(wd, "") not in ("", "off") for e in emps)]
    return {"weekdays": active}


@router.post("/schedule")
async def set_override(body: OverrideIn, u: dict = Depends(get_current_user)):
    await db.schedule_overrides.update_one(
        {"company_id": COMPANY, "date": body.date, "employee_id": body.employee_id},
        {"$set": {"id": new_id(), "company_id": COMPANY, "date": body.date,
                  "employee_id": body.employee_id, "shift": body.shift, "off": body.off}},
        upsert=True)
    return {"ok": True}
