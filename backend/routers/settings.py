from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/settings")
async def get_settings(u: dict = Depends(get_current_user)):
    s = await db.settings.find_one({"id": "settings"}, {"_id": 0})
    return s or DEFAULT_SETTINGS


@router.put("/settings")
async def put_settings(body: SettingsIn, u: dict = Depends(require_owner)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    upd["updated_at"] = now_iso()
    await db.settings.update_one({"id": "settings"}, {"$set": upd}, upsert=True)
    return await db.settings.find_one({"id": "settings"}, {"_id": 0})
