from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


def _named_routes(router, path: str, coll):
    @router.get(f"/{path}", name=f"get_{path}")
    async def _get(u: dict = Depends(get_current_user)):
        return await coll.find({"company_id": COMPANY}, {"_id": 0}).sort("name", 1).to_list(1000)

    @router.post(f"/{path}", name=f"post_{path}")
    async def _post(body: NamedIn, u: dict = Depends(get_current_user)):
        doc = {"id": new_id(), "company_id": COMPANY, "name": body.name.strip()}
        if body.price is not None:
            doc["price"] = body.price
        await coll.insert_one(doc)
        return clean(doc)

    @router.patch(f"/{path}/{{iid}}", name=f"patch_{path}")
    async def _patch(iid: str, body: NamedIn, u: dict = Depends(get_current_user)):
        upd = {"name": body.name.strip()}
        if body.price is not None:
            upd["price"] = body.price
        await coll.update_one({"id": iid, "company_id": COMPANY}, {"$set": upd})
        return {"ok": True}

    @router.delete(f"/{path}/{{iid}}", name=f"del_{path}")
    async def _del(iid: str, u: dict = Depends(get_current_user)):
        await coll.delete_one({"id": iid, "company_id": COMPANY})
        return {"ok": True}


_named_routes(router, "providers", db.providers)


_named_routes(router, "services", db.services)


_named_routes(router, "equipment", db.equipment)


@router.get("/driver-names")
async def driver_names(u: dict = Depends(get_current_user)):
    emp = await db.employees.find({"company_id": COMPANY}, {"_id": 0, "name": 1}).to_list(2000)
    ent = await db.entries.distinct("driver_name", {"company_id": COMPANY})
    names = set(e["name"] for e in emp) | set(n for n in ent if n)
    return sorted(names)
