from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/entries")
async def get_entries(date: str, shift: str = "all", u: dict = Depends(get_current_user)):
    q = {"company_id": COMPANY, "date": date, "status": {"$ne": "void"}}
    if shift and shift != "all":
        q["shift"] = shift
    rows = await db.entries.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return [entry_public(e) for e in rows]


@router.post("/entries")
async def create_entry(body: EntryIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    s = await db.settings.find_one({"id": "settings"}, {"_id": 0}) or DEFAULT_SETTINGS
    tax_rate = float(s.get("sales_tax_pct") or 0.06)
    dh_rate = float(s.get("deadhead_rate") or 3.5)
    base = float(doc["base_amount"] if doc.get("base_amount") is not None else doc.get("amount") or 0)
    deadhead_amount = round(float(doc.get("deadhead_miles") or 0) * dh_rate, 2)
    addons = (float(doc.get("extra_equipment") or 0) + float(doc.get("second_truck") or 0)
              + float(doc.get("tire_plug") or 0) + deadhead_amount)
    subtotal = round(base + addons, 2)
    tax_amount = round(subtotal * tax_rate, 2) if doc.get("tax_applied") else 0.0
    doc["base_amount"] = round(base, 2)
    doc["deadhead_amount"] = deadhead_amount
    doc["tax_amount"] = tax_amount
    doc["amount"] = round(subtotal + tax_amount, 2)
    doc.update({
        "id": new_id(), "company_id": COMPANY, "payment_method": None, "status": "open",
        "turned_in": False, "created_by": u["name"], "created_at": now_iso(),
    })
    await db.entries.insert_one(doc)
    # Capture / update customer record for future marketing (name, phone, email, opt-ins).
    phone = (doc.get("customer_phone") or "").strip()
    if doc.get("entry_type") != "battery" and _digits(phone) and len(_digits(phone)) >= 7:
        d = _digits(phone)
        rows = await db.customers.find({"company_id": COMPANY}, {"_id": 0}).to_list(5000)
        match = next((r for r in rows if _digits(r.get("phone", "")) == d), None)
        cust_name = (doc.get("customer_name") or "").strip()
        cust_email = (doc.get("customer_email") or "").strip()
        sms = bool(doc.get("sms_opt_in"))
        eml = bool(doc.get("email_opt_in"))
        if match:
            upd = {}
            if cust_name and not match.get("name"):
                upd["name"] = cust_name
            if cust_email and not match.get("email"):
                upd["email"] = cust_email
            if sms:
                upd["sms_opt_in"] = True
            if eml:
                upd["email_opt_in"] = True
            if upd:
                await db.customers.update_one({"id": match["id"], "company_id": COMPANY}, {"$set": upd})
        else:
            await db.customers.insert_one({
                "id": new_id(), "company_id": COMPANY, "name": cust_name or "Customer",
                "ctype": "retail", "phone": phone, "email": cust_email, "address": "",
                "contact_person": "", "notes": "", "sms_opt_in": sms, "email_opt_in": eml,
                "vehicles": [], "created_by": u["name"], "created_at": now_iso(),
            })
    return entry_public(doc)


@router.patch("/entries/{eid}")
async def patch_entry(eid: str, body: EntryPatch, u: dict = Depends(get_current_user)):
    cur = await db.entries.find_one({"id": eid, "company_id": COMPANY}, {"_id": 0})
    if not cur:
        raise HTTPException(404, "Entry not found")
    upd: Dict[str, Any] = {}
    push = None
    if body.payment_method is not None:
        upd["payment_method"] = body.payment_method
        upd["status"] = "paid"
    if body.status is not None:
        upd["status"] = body.status
        if body.status == "open":
            upd["payment_method"] = None
    if body.turned_in is not None:
        upd["turned_in"] = body.turned_in
    if body.amount is not None:
        upd["amount"] = body.amount
    if body.card_fee is not None:
        upd["card_fee"] = body.card_fee
    if body.driver_name is not None and body.driver_name.strip():
        new_name = body.driver_name.strip()
        if new_name != cur.get("driver_name"):
            upd["driver_name"] = new_name
            push = {"reassignments": {
                "from": cur.get("driver_name") or "",
                "to": new_name,
                "reason": (body.reassign_reason or "").strip(),
                "at": now_iso(),
                "by": u["name"],
            }}
    if body.service is not None:
        upd["service"] = body.service.strip()
    upd["updated_at"] = now_iso()
    update: Dict[str, Any] = {"$set": upd}
    if push:
        update["$push"] = push
    await db.entries.update_one({"id": eid, "company_id": COMPANY}, update)
    e = await db.entries.find_one({"id": eid}, {"_id": 0})
    return entry_public(e)


@router.delete("/entries/{eid}")
async def delete_entry(eid: str, reason: str = "", u: dict = Depends(get_current_user)):
    cur = await db.entries.find_one({"id": eid, "company_id": COMPANY}, {"_id": 0})
    if not cur:
        return {"ok": True}
    # Soft-void: keep the record for the audit trail instead of erasing it.
    await db.entries.update_one(
        {"id": eid, "company_id": COMPANY},
        {"$set": {"status": "void", "voided_by": u["name"], "voided_at": now_iso(),
                  "void_reason": (reason or "").strip()}},
    )
    await flag_rapid_actions(u, "void_entry")
    await log_security_event(
        u.get("name"), u.get("id"), "call_voided",
        f"Voided {cur.get('entry_type','call')} · {cur.get('driver_name','')} · ${cur.get('amount',0)}"
        + (f" · reason: {reason.strip()}" if reason and reason.strip() else ""),
        "info",
    )
    return {"ok": True}


@router.get("/entries/voided")
async def voided_entries(u: dict = Depends(require_owner)):
    rows = await db.entries.find(
        {"company_id": COMPANY, "status": "void"}, {"_id": 0}
    ).sort("voided_at", -1).to_list(2000)
    return [entry_public(e) for e in rows]


@router.get("/summary")
async def summary(date: str, shift: str = "all", u: dict = Depends(get_current_user)):
    q = {"company_id": COMPANY, "date": date}
    if shift and shift != "all":
        q["shift"] = shift
    rows = await db.entries.find(q, {"_id": 0}).to_list(5000)
    active = [e for e in rows if e.get("status") not in ("canceled", "void")]
    cash = [e for e in active if e.get("payment_method") == "cash"]
    card = [e for e in active if e.get("payment_method") == "card"]
    check = [e for e in active if e.get("payment_method") == "check"]
    amt = lambda arr: round(sum(float(e.get("amount") or 0) for e in arr), 2)
    card_total = amt(card)
    card_fee_base = amt([e for e in card if e.get("card_fee", True) is not False])
    s = await db.settings.find_one({"id": "settings"}, {"_id": 0}) or DEFAULT_SETTINGS
    card_fee_pct = float(s.get("card_fee_pct") or 0.04)
    card_fee_total = round(card_fee_base * card_fee_pct, 2)
    totals = {
        "total_sales": amt(active),
        "cash_total": amt(cash),
        "card_total": card_total,
        "check_total": amt(check),
        "card_fee_total": card_fee_total,
        "card_charged_total": round(card_total + card_fee_total, 2),
        "battery_total": amt([e for e in active if e.get("entry_type") == "battery"]),
        "cash_call_total": amt([e for e in active if e.get("entry_type") == "cash_call"]),
        "unmarked_count": len([e for e in rows if e.get("status") == "open"]),
        "canceled_count": len([e for e in rows if e.get("status") == "canceled"]),
        "owed_total": amt([e for e in cash if not e.get("turned_in")]),
        "turned_in_total": amt([e for e in cash if e.get("turned_in")]),
        "tax_collected": round(sum(float(e.get("tax_amount") or 0) for e in active), 2),
        "addons_total": round(sum(
            float(e.get("extra_equipment") or 0) + float(e.get("second_truck") or 0)
            + float(e.get("tire_plug") or 0) + float(e.get("deadhead_amount") or 0) for e in active), 2),
    }
    drivers: Dict[str, dict] = {}
    for e in active:
        d = drivers.setdefault(e["driver_name"], {"driver_name": e["driver_name"], "sales": 0.0, "owes": 0.0})
        d["sales"] += float(e.get("amount") or 0)
        if e.get("payment_method") == "cash" and not e.get("turned_in"):
            d["owes"] += float(e.get("amount") or 0)
    provs: Dict[str, float] = {}
    for e in active:
        p = e.get("provider") or ""
        if p:
            provs[p] = provs.get(p, 0) + float(e.get("amount") or 0)
    return {
        "totals": totals,
        "drivers": [{"driver_name": k, "sales": round(v["sales"], 2), "owes": round(v["owes"], 2)}
                    for k, v in sorted(drivers.items())],
        "providers": [{"provider": k, "total": round(v, 2)} for k, v in sorted(provs.items(), key=lambda x: -x[1])],
    }


@router.get("/payouts")
async def get_payouts(date: str, shift: str = "all", u: dict = Depends(get_current_user)):
    q = {"company_id": COMPANY, "date": date}
    if shift and shift != "all":
        q["shift"] = shift
    rows = await db.payouts.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return rows


@router.post("/payouts")
async def create_payout(body: PayoutIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_at": now_iso()})
    await db.payouts.insert_one(doc)
    if body.payout_type == "loan" and body.recipient.strip():
        await db.charges.insert_one({
            "id": new_id(), "company_id": COMPANY, "driver_name": body.recipient.strip(),
            "charge_type": "loan", "description": body.description or "Cash loan",
            "amount": body.amount, "date": body.date, "created_at": now_iso(),
        })
    return clean(doc)


@router.delete("/payouts/{pid}")
async def delete_payout(pid: str, u: dict = Depends(get_current_user)):
    await db.payouts.delete_one({"id": pid, "company_id": COMPANY})
    return {"ok": True}
