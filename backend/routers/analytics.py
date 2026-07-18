from fastapi import APIRouter, Depends, HTTPException, Query, status
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate
from pydantic import BaseModel
from core import *  # noqa

router = APIRouter()


@router.get("/analytics")
async def analytics(period: str = "week", date: Optional[str] = None,
                    date_from: Optional[str] = None, date_to: Optional[str] = None,
                    u: dict = Depends(get_current_user)):
    anchor = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if period == "custom" and date_from and date_to:
        start = datetime.strptime(date_from, "%Y-%m-%d").date()
        end = datetime.strptime(date_to, "%Y-%m-%d").date()
        if end < start:
            start, end = end, start
    else:
        start, end = _range_for(period, anchor)
    sf, ef = start.isoformat(), end.isoformat()
    ents = await db.entries.find({"company_id": COMPANY, "date": {"$gte": sf, "$lte": ef},
                                  "status": {"$ne": "canceled"}}, {"_id": 0}).to_list(50000)
    amt = lambda arr: round(sum(float(e.get("amount") or 0) for e in arr), 2)
    total = amt(ents)
    totals = {
        "total_sales": total,
        "cash_total": amt([e for e in ents if e.get("payment_method") == "cash"]),
        "card_total": amt([e for e in ents if e.get("payment_method") == "card"]),
        "check_total": amt([e for e in ents if e.get("payment_method") == "check"]),
        "battery_total": amt([e for e in ents if e.get("entry_type") == "battery"]),
        "calls": len(ents),
        "avg_ticket": round(total / len(ents), 2) if ents else 0,
    }
    # tax + add-on fee breakdown (rolled into total_sales)
    s = await db.settings.find_one({"id": "settings"}, {"_id": 0}) or DEFAULT_SETTINGS
    card_fee_pct = float(s.get("card_fee_pct") or 0.04)
    totals["tax_collected"] = round(sum(float(e.get("tax_amount") or 0) for e in ents), 2)
    totals["addons_total"] = round(sum(
        float(e.get("extra_equipment") or 0) + float(e.get("second_truck") or 0)
        + float(e.get("tire_plug") or 0) + float(e.get("deadhead_amount") or 0) for e in ents), 2)
    totals["deadhead_total"] = round(sum(float(e.get("deadhead_amount") or 0) for e in ents), 2)
    card_fee_base = round(sum(float(e.get("amount") or 0) for e in ents
                              if e.get("payment_method") == "card" and e.get("card_fee", True) is not False), 2)
    totals["card_fee_total"] = round(card_fee_base * card_fee_pct, 2)
    # series buckets
    series = []
    total_days = (end - start).days + 1
    if period == "day":
        for sh, lbl in [("day", "Day"), ("evening", "Evening"), ("night", "Night")]:
            g = [e for e in ents if e.get("shift") == sh]
            series.append({"label": lbl, "sales": amt(g), "calls": len(g)})
    elif total_days > 92:  # long range (incl. year) -> monthly buckets
        cur = start.replace(day=1)
        while cur <= end:
            pre = cur.strftime("%Y-%m")
            g = [e for e in ents if (e.get("date") or "").startswith(pre)]
            series.append({"label": cur.strftime("%b %y"), "sales": amt(g), "calls": len(g)})
            cur = (cur + timedelta(days=32)).replace(day=1)
    else:  # week / month / short custom -> per day
        for i in range(total_days):
            dd = start + timedelta(days=i)
            g = [e for e in ents if e.get("date") == dd.isoformat()]
            lbl = dd.strftime("%-m/%-d") if total_days > 10 else dd.strftime("%a %-d")
            series.append({"label": lbl, "sales": amt(g), "calls": len(g)})
    provs: Dict[str, float] = {}
    for e in ents:
        p = e.get("provider") or ""
        if p:
            provs[p] = provs.get(p, 0) + float(e.get("amount") or 0)
    by_provider = sorted([{"provider": k, "total": round(v, 2)} for k, v in provs.items()],
                         key=lambda x: -x["total"])[:8]

    # revenue by driver
    drv: Dict[str, dict] = {}
    for e in ents:
        d = drv.setdefault(e.get("driver_name") or "—", {"driver_name": e.get("driver_name") or "—", "sales": 0.0, "calls": 0})
        d["sales"] += float(e.get("amount") or 0)
        d["calls"] += 1
    by_driver = sorted([{**v, "sales": round(v["sales"], 2)} for v in drv.values()],
                       key=lambda x: -x["sales"])[:12]

    # revenue by service / call type
    svc: Dict[str, float] = {}
    for e in ents:
        s = e.get("service") or ("Battery" if e.get("entry_type") == "battery" else "Other")
        svc[s] = svc.get(s, 0) + float(e.get("amount") or 0)
    by_service = sorted([{"service": k, "total": round(v, 2)} for k, v in svc.items()],
                        key=lambda x: -x["total"])[:10]

    # unpaid = cash collected by drivers but not yet turned in
    unpaid_total = round(sum(float(e.get("amount") or 0) for e in ents
                             if e.get("payment_method") == "cash" and not e.get("turned_in")), 2)
    totals["unpaid_total"] = unpaid_total

    # fleet attention count
    trucks = await db.trucks.find({"company_id": COMPANY}, {"_id": 0}).to_list(1000)
    attention = sum(1 for t in trucks if _truck_alerts(t))

    pnl = None
    if u["role"] == "owner":
        exp_rows = await db.expenses.find({"company_id": COMPANY, "date": {"$gte": sf, "$lte": ef}},
                                          {"_id": 0}).to_list(20000)
        exp_by_cat: Dict[str, float] = {}
        for x in exp_rows:
            c = x.get("category") or "other"
            exp_by_cat[c] = exp_by_cat.get(c, 0) + float(x.get("amount") or 0)
        payouts_rows = await db.payouts.find({"company_id": COMPANY, "date": {"$gte": sf, "$lte": ef}},
                                             {"_id": 0}).to_list(20000)
        payouts_total = round(sum(float(p.get("amount") or 0) for p in payouts_rows
                                  if p.get("payout_type") != "loan"), 2)
        payroll_rows = await _payroll(sf, ef)
        payroll_total = round(sum(r["gross_pay"] for r in payroll_rows), 2)
        expenses_total = round(sum(exp_by_cat.values()) + payouts_total + payroll_total, 2)
        calls = totals["calls"] or 0
        pnl = {
            "sales": total,
            "expenses_total": expenses_total,
            "expenses_by_category": [{"category": k, "total": round(v, 2)} for k, v in
                                     sorted(exp_by_cat.items(), key=lambda x: -x[1])],
            "payroll_total": payroll_total,
            "payouts_total": payouts_total,
            "net_profit": round(total - expenses_total, 2),
            "profit_margin": round((total - expenses_total) / total * 100, 1) if total else 0,
            "cost_per_call": round(expenses_total / calls, 2) if calls else 0,
            "profit_per_call": round((total - expenses_total) / calls, 2) if calls else 0,
        }

    # busy/slow insight for the anchor day vs same weekday over prior 8 weeks
    anchor_d = datetime.strptime(anchor, "%Y-%m-%d").date()
    hist_dates = [(anchor_d - timedelta(weeks=w)).isoformat() for w in range(1, 9)]
    hist = await db.entries.find({"company_id": COMPANY, "date": {"$in": hist_dates},
                                  "status": {"$ne": "canceled"}}, {"_id": 0, "date": 1}).to_list(50000)
    counts: Dict[str, int] = {}
    for e in hist:
        counts[e["date"]] = counts.get(e["date"], 0) + 1
    samples = [counts.get(hd, 0) for hd in hist_dates if hd in counts]
    avg = round(sum(samples) / len(samples), 1) if samples else 0
    today_ents = await db.entries.count_documents({"company_id": COMPANY, "date": anchor, "status": {"$ne": "canceled"}})
    if not samples:
        verdict, msg = "normal", f"Not enough history yet for {anchor_d.strftime('%A')}s."
    elif today_ents > avg * 1.2:
        verdict, msg = "busy", f"Busier than usual — {today_ents} calls vs ~{avg} avg for {anchor_d.strftime('%A')}s."
    elif today_ents < avg * 0.8:
        verdict, msg = "slow", f"Slower than usual — {today_ents} calls vs ~{avg} avg for {anchor_d.strftime('%A')}s."
    else:
        verdict, msg = "normal", f"About average — {today_ents} calls vs ~{avg} for {anchor_d.strftime('%A')}s."
    return {"period": period, "from": sf, "to": ef, "totals": totals, "series": series,
            "by_provider": by_provider, "by_driver": by_driver, "by_service": by_service,
            "fleet_attention": attention, "pnl": pnl,
            "busy": {"today_calls": today_ents, "avg_calls_same_weekday": avg, "verdict": verdict, "message": msg}}


@router.get("/dashboard/snapshot")
async def snapshot(u: dict = Depends(get_current_user)):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    ents = await db.entries.find({"company_id": COMPANY, "date": today, "status": {"$ne": "canceled"}},
                                 {"_id": 0}).to_list(5000)
    sales = round(sum(float(e.get("amount") or 0) for e in ents), 2)
    unturned = round(sum(float(e.get("amount") or 0) for e in ents
                         if e.get("payment_method") == "cash" and not e.get("turned_in")), 2)
    trucks = await db.trucks.find({"company_id": COMPANY}, {"_id": 0}).to_list(1000)
    attention = sum(1 for t in trucks if _truck_alerts(t))
    open_complaints = await db.complaints.count_documents({"company_id": COMPANY, "status": "open"})
    clocked_in = await db.punches.count_documents({"company_id": COMPANY, "clock_out": None})
    on_lot = await db.storage.count_documents({"company_id": COMPANY, "status": "stored"})
    return {"date": today, "sales": sales, "calls": len(ents), "unturned_cash": unturned,
            "fleet_attention": attention, "open_complaints": open_complaints,
            "clocked_in": clocked_in, "vehicles_on_lot": on_lot}
