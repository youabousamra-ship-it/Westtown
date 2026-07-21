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
            return {"access_token": make_token(u), "token_type": "bearer", "user": public_user(u)}
    # distinguish unknown pin (for register flow) vs inactive
    all_users = await db.users.find({"company_id": COMPANY}, {"_id": 0}).to_list(500)
    for u in all_users:
        if verify_pin(body.pin, u["pin_hash"]):
            raise HTTPException(403, "Your account is pending owner approval")
    raise HTTPException(404, "PIN not found")


@router.post("/auth/register")
async def register(body: RegisterIn):
    all_users = await db.users.find({"company_id": COMPANY}, {"_id": 0}).to_list(500)
    for u in all_users:
        if verify_pin(body.pin, u["pin_hash"]):
            raise HTTPException(400, "That PIN is already taken")
    doc = {
        "id": new_id(), "company_id": COMPANY, "name": body.name.strip(),
        "pin_hash": hash_pin(body.pin), "role": "dispatcher", "status": "pending",
        "phone": "", "created_at": now_iso(),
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
