from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


class DriverOp(BaseModel):
    from_name: str
    to_name: str = ""


async def _rename_everywhere(old: str, new: str):
    for coll in (db.entries, db.charges, db.driver_scores):
        await coll.update_many(
            {"company_id": COMPANY, "driver_name": old}, {"$set": {"driver_name": new}}
        )
    await db.employees.update_many(
        {"company_id": COMPANY, "name": old}, {"$set": {"name": new}}
    )


@router.post("/drivers/rename")
async def rename_driver(body: DriverOp, u: dict = Depends(get_current_user)):
    old = body.from_name.strip()
    new = body.to_name.strip()
    if not old or not new:
        raise HTTPException(400, "Both names are required")
    await _rename_everywhere(old, new)
    return {"ok": True}


@router.post("/drivers/merge")
async def merge_driver(body: DriverOp, u: dict = Depends(get_current_user)):
    """Merge a duplicate driver 'from_name' into 'to_name' — reassigns all records."""
    src = body.from_name.strip()
    dst = body.to_name.strip()
    if not src or not dst:
        raise HTTPException(400, "Both names are required")
    if src == dst:
        raise HTTPException(400, "Names are the same")
    await _rename_everywhere(src, dst)
    # Remove any leftover duplicate employee profile for the merged-away name.
    dupes = await db.employees.find({"company_id": COMPANY, "name": dst}, {"_id": 0}).to_list(50)
    if len(dupes) > 1:
        keep = dupes[0]["id"]
        for d in dupes[1:]:
            await db.employees.delete_one({"id": d["id"], "company_id": COMPANY})
    return {"ok": True}


@router.delete("/drivers/{name}")
async def delete_driver(name: str, u: dict = Depends(get_current_user)):
    """Remove a driver's employee profile. Fails if they still have call records."""
    n = name.strip()
    calls = await db.entries.count_documents(
        {"company_id": COMPANY, "driver_name": n, "status": {"$ne": "void"}}
    )
    if calls > 0:
        raise HTTPException(400, f"{n} has {calls} call(s). Merge or reassign them first.")
    await db.employees.delete_many({"company_id": COMPANY, "name": n})
    return {"ok": True}
