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


def _stars(good: int, bad: int) -> dict:
    total = good + bad
    stars = round((good / total) * 5, 1) if total else 0.0
    pct = round((good / total) * 100) if total else 0
    return {"good": good, "bad": bad, "total": total, "stars": stars, "pct": pct}


@router.get("/surveys")
async def get_surveys(u: dict = Depends(get_current_user)):
    tallies = await db.surveys.find({"company_id": COMPANY}, {"_id": 0}).to_list(2000)
    by_name = {t["driver_name"]: t for t in tallies}
    emps = await db.employees.find({"company_id": COMPANY}, {"_id": 0, "name": 1}).to_list(2000)
    ents = await db.entries.distinct("driver_name", {"company_id": COMPANY})
    names = set(e["name"] for e in emps) | set(n for n in ents if n) | set(by_name.keys())
    rows = []
    tg = tb = 0
    for n in sorted(names):
        t = by_name.get(n, {})
        good = int(t.get("good") or 0)
        bad = int(t.get("bad") or 0)
        tg += good
        tb += bad
        rows.append({"driver_name": n, **_stars(good, bad)})
    rows.sort(key=lambda r: (-r["stars"], -r["total"], r["driver_name"]))
    company = _stars(tg, tb)
    return {"rows": rows, "company": company, "goal": 5}


@router.post("/surveys")
async def record_survey(body: SurveyIn, u: dict = Depends(get_current_user)):
    name = body.driver_name.strip()
    if not name:
        raise HTTPException(400, "Driver name required")
    cur = await db.surveys.find_one({"company_id": COMPANY, "driver_name": name}, {"_id": 0})
    if body.mode == "set":
        good, bad = max(0, body.good), max(0, body.bad)
    else:
        good = max(0, int((cur or {}).get("good") or 0) + body.good)
        bad = max(0, int((cur or {}).get("bad") or 0) + body.bad)
    if cur:
        await db.surveys.update_one(
            {"company_id": COMPANY, "driver_name": name},
            {"$set": {"good": good, "bad": bad, "updated_at": now_iso()}},
        )
    else:
        await db.surveys.insert_one({
            "id": new_id(), "company_id": COMPANY, "driver_name": name,
            "good": good, "bad": bad, "updated_at": now_iso(),
        })
    return {"driver_name": name, **_stars(good, bad)}
