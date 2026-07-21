from fastapi import APIRouter, Depends
from core import *  # noqa

router = APIRouter()


@router.get("/battery-groups")
async def get_battery_groups(u: dict = Depends(get_current_user)):
    return await db.battery_groups.find({"company_id": COMPANY}, {"_id": 0}).sort("order", 1).to_list(500)


@router.post("/battery-groups")
async def add_battery_group(body: BatteryGroupIn, u: dict = Depends(get_current_user)):
    n = await db.battery_groups.count_documents({"company_id": COMPANY})
    doc = {"id": new_id(), "company_id": COMPANY, "name": body.name.strip(), "order": n, "created_at": now_iso()}
    await db.battery_groups.insert_one(doc)
    return clean(doc)


@router.patch("/battery-groups/{bid}")
async def rename_battery_group(bid: str, body: BatteryGroupIn, u: dict = Depends(get_current_user)):
    await db.battery_groups.update_one(
        {"id": bid, "company_id": COMPANY}, {"$set": {"name": body.name.strip()}}
    )
    return {"ok": True}


@router.delete("/battery-groups/{bid}")
async def del_battery_group(bid: str, u: dict = Depends(get_current_user)):
    await db.battery_groups.delete_one({"id": bid, "company_id": COMPANY})
    return {"ok": True}
