from fastapi import APIRouter, Depends, HTTPException
from typing import Optional
from core import *  # noqa

router = APIRouter()


@router.post("/security/events")
async def report_event(body: SecurityEventIn, u: dict = Depends(get_current_user)):
    """Client-reported security event (e.g. screenshot captured on iOS)."""
    ev = await log_security_event(u.get("name"), u.get("id"), body.event_type, body.detail, body.severity)
    return ev


@router.get("/security/events")
async def list_events(resolved: Optional[bool] = None, u: dict = Depends(require_owner)):
    q = {"company_id": COMPANY}
    if resolved is not None:
        q["resolved"] = resolved
    rows = await db.security_events.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return rows


@router.get("/security/summary")
async def summary(u: dict = Depends(require_owner)):
    unresolved = await db.security_events.count_documents({"company_id": COMPANY, "resolved": False})
    critical = await db.security_events.count_documents(
        {"company_id": COMPANY, "resolved": False, "severity": "critical"}
    )
    latest = await db.security_events.find_one(
        {"company_id": COMPANY, "resolved": False}, {"_id": 0}, sort=[("created_at", -1)]
    )
    return {"unresolved": unresolved, "critical": critical, "latest": latest}


@router.post("/security/events/{eid}/resolve")
async def resolve_event(eid: str, u: dict = Depends(require_owner)):
    await db.security_events.update_one(
        {"id": eid, "company_id": COMPANY},
        {"$set": {"resolved": True, "resolved_by": u.get("name"), "resolved_at": now_iso()}},
    )
    return {"ok": True}


@router.post("/security/resolve-all")
async def resolve_all(u: dict = Depends(require_owner)):
    await db.security_events.update_many(
        {"company_id": COMPANY, "resolved": False},
        {"$set": {"resolved": True, "resolved_by": u.get("name"), "resolved_at": now_iso()}},
    )
    return {"ok": True}
