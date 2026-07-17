from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/training/checklist")
async def training_checklist(u: dict = Depends(get_current_user)):
    return [{"item_id": f"{i}", "category": c, "text": t} for i, (c, t) in enumerate(TRAINING_CHECKLIST)]


@router.get("/training")
async def get_trainees(u: dict = Depends(get_current_user)):
    trainees = await db.trainees.find({"company_id": COMPANY}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    total = len(TRAINING_CHECKLIST)
    for t in trainees:
        done = await db.training_progress.count_documents(
            {"company_id": COMPANY, "trainee_id": t["id"], "done": True})
        t["done"] = done
        t["total"] = total
        t["pct"] = round(done / total * 100) if total else 0
    return trainees


@router.post("/training")
async def add_trainee(body: TraineeIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "status": "in_training",
                "start_date": body.start_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.trainees.insert_one(doc)
    return clean(doc)


@router.patch("/training/{tid}")
async def patch_trainee(tid: str, body: TraineePatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.trainees.update_one({"id": tid, "company_id": COMPANY}, {"$set": upd})
    return await db.trainees.find_one({"id": tid}, {"_id": 0})


@router.delete("/training/{tid}")
async def del_trainee(tid: str, u: dict = Depends(require_owner)):
    await db.trainees.delete_one({"id": tid, "company_id": COMPANY})
    await db.training_progress.delete_many({"company_id": COMPANY, "trainee_id": tid})
    return {"ok": True}


@router.get("/training/{tid}")
async def trainee_detail(tid: str, u: dict = Depends(get_current_user)):
    t = await db.trainees.find_one({"id": tid, "company_id": COMPANY}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Trainee not found")
    prog = await db.training_progress.find({"company_id": COMPANY, "trainee_id": tid}, {"_id": 0}).to_list(500)
    pmap = {p["item_id"]: p for p in prog}
    items = []
    done = 0
    for i, (c, txt) in enumerate(TRAINING_CHECKLIST):
        p = pmap.get(str(i), {})
        d = bool(p.get("done"))
        if d:
            done += 1
        items.append({"item_id": str(i), "category": c, "text": txt, "done": d,
                      "trainer": p.get("trainer", ""), "date": p.get("date", ""), "notes": p.get("notes", "")})
    total = len(TRAINING_CHECKLIST)
    return {"trainee": t, "items": items, "done": done, "total": total,
            "pct": round(done / total * 100) if total else 0}


@router.post("/training/{tid}/mark")
async def mark_training(tid: str, body: TrainMarkIn, u: dict = Depends(get_current_user)):
    await db.training_progress.update_one(
        {"company_id": COMPANY, "trainee_id": tid, "item_id": body.item_id},
        {"$set": {"id": new_id(), "company_id": COMPANY, "trainee_id": tid, "item_id": body.item_id,
                  "category": body.category, "text": body.text, "done": body.done,
                  "trainer": body.trainer or u["name"],
                  "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "notes": body.notes}},
        upsert=True)
    return {"ok": True}
