from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.post("/scorecard")
async def save_score(body: ScoreIn, u: dict = Depends(require_owner)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY,
                "date": body.date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.driver_scores.insert_one(doc)
    return clean(doc)


@router.get("/scorecard")
async def scorecard(date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    ents = await db.entries.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
                                  "status": {"$ne": "canceled"}}, {"_id": 0}).to_list(50000)
    comps = await db.complaints.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
                                      "kind": "complaint"}, {"_id": 0}).to_list(5000)
    insp = await db.inspections.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to}},
                                     {"_id": 0}).to_list(5000)
    scores = await db.driver_scores.find({"company_id": COMPANY}, {"_id": 0}).sort("date", -1).to_list(5000)
    emps = await db.employees.find({"company_id": COMPANY}, {"_id": 0, "name": 1}).to_list(2000)

    names = set(e["name"] for e in emps) | set(e.get("driver_name") for e in ents if e.get("driver_name"))
    latest: Dict[str, dict] = {}
    for s in scores:  # sorted desc by date -> first seen is latest
        latest.setdefault(s["driver_name"], s)

    rows = []
    aaa_vals = []
    for n in names:
        de = [e for e in ents if e.get("driver_name") == n]
        revenue = round(sum(float(e.get("amount") or 0) for e in de), 2)
        complaints = len([c for c in comps if c.get("driver_name") == n])
        di = [i for i in insp if i.get("driver_name") == n]
        insp_done = len(di)
        insp_passed = len([i for i in di if i.get("passed")])
        m = latest.get(n, {})
        aaa = float(m.get("aaa_survey_score") or 0)
        if aaa > 0:
            aaa_vals.append(aaa)
        rows.append({
            "driver_name": n, "calls": len(de), "revenue": revenue, "complaints": complaints,
            "inspections_done": insp_done, "inspections_passed": insp_passed,
            "aaa_survey_score": aaa, "response_time_min": float(m.get("response_time_min") or 0),
            "on_time_pct": float(m.get("on_time_pct") or 0), "damage_claims": int(m.get("damage_claims") or 0),
            "cleanliness_score": float(m.get("cleanliness_score") or 0), "notes": m.get("notes", ""),
        })
    rows.sort(key=lambda x: -x["revenue"])
    company_aaa = round(sum(aaa_vals) / len(aaa_vals), 1) if aaa_vals else 0
    return {"from": date_from, "to": date_to, "rows": rows,
            "company_aaa": company_aaa, "aaa_goal": 90}
