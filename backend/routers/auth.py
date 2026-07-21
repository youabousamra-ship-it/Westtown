from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.post("/auth/login")
async def login(body: LoginIn):
    users = await db.users.find({"company_id": COMPANY, "status": "active"}, {"_id": 0}).to_list(500)
    for u in users:
        if verify_pin(body.pin, u["pin_hash"]):
            # After-hours access flag (dispatchers only, based on server local time).
            if u.get("role") != "owner":
                hr = datetime.now().hour
                if hr < BUSINESS_HOUR_START or hr >= BUSINESS_HOUR_END:
                    await log_security_event(
                        u.get("name"), u.get("id"), "after_hours_access",
                        f"Signed in at {datetime.now().strftime('%H:%M')} (outside {BUSINESS_HOUR_START}:00\u2013{BUSINESS_HOUR_END}:00)",
                        "warning",
                    )
            return {"access_token": make_token(u), "token_type": "bearer", "user": public_user(u)}
    # distinguish unknown pin (for register flow) vs inactive
    all_users = await db.users.find({"company_id": COMPANY}, {"_id": 0}).to_list(500)
    for u in all_users:
        if verify_pin(body.pin, u["pin_hash"]):
            raise HTTPException(403, "Your account is pending owner approval")
    # Track failed sign-in attempts and flag repeated failures.
    since = (datetime.now(timezone.utc) - timedelta(minutes=FAILED_LOGIN_WINDOW_MIN)).isoformat()
    await db.audit_actions.insert_one({
        "id": new_id(), "company_id": COMPANY, "actor_id": "", "actor_name": "Unknown",
        "action": "failed_login", "created_at": now_iso(),
    })
    fails = await db.audit_actions.count_documents(
        {"company_id": COMPANY, "action": "failed_login", "created_at": {"$gte": since}}
    )
    if fails >= FAILED_LOGIN_THRESHOLD:
        recent = await db.security_events.find_one({
            "company_id": COMPANY, "event_type": "repeated_failed_login",
            "created_at": {"$gte": since},
        })
        if not recent:
            await log_security_event(
                "Unknown", "", "repeated_failed_login",
                f"{fails} failed PIN attempts in {FAILED_LOGIN_WINDOW_MIN} min", "critical",
            )
    raise HTTPException(404, "PIN not found")


@router.post("/auth/register")
async def register(body: RegisterIn):
    if not body.agreed:
        raise HTTPException(400, "You must accept the confidentiality agreement to create an account.")
    all_users = await db.users.find({"company_id": COMPANY}, {"_id": 0}).to_list(500)
    for u in all_users:
        if verify_pin(body.pin, u["pin_hash"]):
            raise HTTPException(400, "That PIN is already taken")
    full_name = (body.name or f"{body.first_name} {body.last_name}").strip()
    doc = {
        "id": new_id(), "company_id": COMPANY, "name": full_name,
        "first_name": body.first_name.strip(), "last_name": body.last_name.strip(),
        "email": body.email.strip(), "phone": body.phone.strip(), "address": body.address.strip(),
        "pin_hash": hash_pin(body.pin), "role": "dispatcher", "status": "pending",
        "agreed_confidentiality": True, "agreed_at": now_iso(), "created_at": now_iso(),
    }
    await db.users.insert_one(doc)
    return {"pending": True, "message": "Account created — an owner must approve you."}


@router.get("/auth/me")
async def me(u: dict = Depends(get_current_user)):
    return public_user(u)


@router.post("/auth/logout")
async def logout(u: dict = Depends(get_current_user)):
    return {"ok": True}


@router.delete("/auth/me")
async def delete_my_account(u: dict = Depends(get_current_user)):
    if u.get("role") == "owner":
        owners = await db.users.count_documents(
            {"company_id": COMPANY, "role": "owner", "status": "active"}
        )
        if owners <= 1:
            raise HTTPException(
                400,
                "You are the only owner. Assign another owner before deleting your account.",
            )
    await db.users.delete_one({"id": u["id"], "company_id": COMPANY})
    return {"ok": True}
