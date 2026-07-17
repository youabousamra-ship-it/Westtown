from fastapi import FastAPI, APIRouter, Depends, HTTPException, status, Query
from fastapi.security import OAuth2PasswordBearer
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os, logging, uuid, jwt, bcrypt
from pathlib import Path
from pydantic import BaseModel
from typing import Optional, List, Any, Dict
from datetime import datetime, timezone, timedelta, date as ddate

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ['JWT_SECRET']
JWT_ALG = "HS256"
COMPANY = "westtown"

app = FastAPI()
api = APIRouter(prefix="/api")
oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("westtown")


# ----------------------------- helpers -----------------------------
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


def hash_pin(pin: str) -> str:
    return bcrypt.hashpw(pin.encode(), bcrypt.gensalt()).decode()


def verify_pin(pin: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(pin.encode(), h.encode())
    except Exception:
        return False


def make_token(user: dict) -> str:
    payload = {
        "sub": user["id"],
        "role": user["role"],
        "company_id": COMPANY,
        "exp": datetime.now(timezone.utc) + timedelta(days=30),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


def public_user(u: dict) -> dict:
    return {"id": u["id"], "name": u["name"], "role": u["role"], "status": u.get("status", "active")}


async def get_current_user(token: str = Depends(oauth2)) -> dict:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Session expired")
    except Exception:
        raise HTTPException(401, "Invalid token")
    u = await db.users.find_one({"id": payload.get("sub")}, {"_id": 0})
    if not u or u.get("status") != "active":
        raise HTTPException(401, "User not found or inactive")
    return u


async def require_owner(u: dict = Depends(get_current_user)) -> dict:
    if u["role"] != "owner":
        raise HTTPException(403, "Owner access required")
    return u


def clean(d: dict) -> dict:
    d.pop("_id", None)
    return d


# ----------------------------- models -----------------------------
class LoginIn(BaseModel):
    pin: str

class RegisterIn(BaseModel):
    name: str
    pin: str

class EntryIn(BaseModel):
    driver_name: str
    amount: float = 0
    service: str = ""
    provider: str = ""
    customer_phone: str = ""
    ticket: str = ""
    entry_type: str = "cash_call"
    date: str
    shift: str = "day"

class EntryPatch(BaseModel):
    payment_method: Optional[str] = None
    status: Optional[str] = None
    turned_in: Optional[bool] = None
    amount: Optional[float] = None

class PayoutIn(BaseModel):
    payout_type: str = "other"
    recipient: str = ""
    description: str = ""
    amount: float = 0
    date: str
    shift: str = "day"

class ChargeIn(BaseModel):
    driver_name: str
    charge_type: str = "adjustment"
    description: str = ""
    amount: float = 0
    date: str

class NamedIn(BaseModel):
    name: str
    price: Optional[float] = None

class StaffIn(BaseModel):
    name: str
    phone: str = ""
    pin: str
    role: str = "dispatcher"

class StaffPatch(BaseModel):
    status: Optional[str] = None

class EmployeeIn(BaseModel):
    name: str
    phone: str = ""
    address: str = ""
    drivers_license: str = ""
    license_expiry: str = ""
    dot_card: str = ""
    dot_expiry: str = ""
    hire_date: str = ""
    skill_level: str = ""
    wage_per_hour: float = 0
    emergency_contact: str = ""
    notes: str = ""
    schedule: Dict[str, str] = {}
    active: bool = True

class PunchIn(BaseModel):
    employee_id: str
    employee_name: str = ""

class PunchPatch(BaseModel):
    clock_in: Optional[str] = None
    clock_out: Optional[str] = None

class TruckIn(BaseModel):
    name: str
    vin: str = ""
    plate: str = ""
    year: str = ""
    make: str = ""
    model: str = ""
    mileage: float = 0
    engine_hours: float = 0
    assigned_driver: str = ""
    oil_change_due_mileage: float = 0
    oil_change_due_date: str = ""
    insurance_expiry: str = ""
    registration_expiry: str = ""
    dot_expiry: str = ""
    last_service_date: str = ""
    next_service_date: str = ""
    tires: List[Dict[str, Any]] = []
    maintenance: List[Dict[str, Any]] = []
    paid_off: bool = True
    lender: str = ""
    monthly_payment: float = 0
    payoff_balance: float = 0
    active: bool = True

class AssignIn(BaseModel):
    date: str
    truck_id: str
    driver_name: str

class SettingsIn(BaseModel):
    company_name: Optional[str] = None
    logo_base64: Optional[str] = None
    accent_color: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None


# ----------------------------- auth -----------------------------
@api.post("/auth/login")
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


@api.post("/auth/register")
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


@api.get("/auth/me")
async def me(u: dict = Depends(get_current_user)):
    return public_user(u)


@api.post("/auth/logout")
async def logout(u: dict = Depends(get_current_user)):
    return {"ok": True}


# ----------------------------- entries -----------------------------
def entry_public(e: dict) -> dict:
    return {k: e.get(k) for k in (
        "id", "date", "shift", "entry_type", "driver_name", "amount", "customer_phone",
        "provider", "ticket", "service", "payment_method", "status", "turned_in")}


@api.get("/entries")
async def get_entries(date: str, shift: str = "all", u: dict = Depends(get_current_user)):
    q = {"company_id": COMPANY, "date": date}
    if shift and shift != "all":
        q["shift"] = shift
    rows = await db.entries.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return [entry_public(e) for e in rows]


@api.post("/entries")
async def create_entry(body: EntryIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({
        "id": new_id(), "company_id": COMPANY, "payment_method": None, "status": "open",
        "turned_in": False, "created_by": u["name"], "created_at": now_iso(),
    })
    await db.entries.insert_one(doc)
    return entry_public(doc)


@api.patch("/entries/{eid}")
async def patch_entry(eid: str, body: EntryPatch, u: dict = Depends(get_current_user)):
    upd: Dict[str, Any] = {}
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
    upd["updated_at"] = now_iso()
    r = await db.entries.find_one_and_update({"id": eid, "company_id": COMPANY}, {"$set": upd})
    if not r:
        raise HTTPException(404, "Entry not found")
    e = await db.entries.find_one({"id": eid}, {"_id": 0})
    return entry_public(e)


@api.delete("/entries/{eid}")
async def delete_entry(eid: str, u: dict = Depends(get_current_user)):
    await db.entries.delete_one({"id": eid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- summary -----------------------------
@api.get("/summary")
async def summary(date: str, shift: str = "all", u: dict = Depends(get_current_user)):
    q = {"company_id": COMPANY, "date": date}
    if shift and shift != "all":
        q["shift"] = shift
    rows = await db.entries.find(q, {"_id": 0}).to_list(5000)
    active = [e for e in rows if e.get("status") != "canceled"]
    cash = [e for e in active if e.get("payment_method") == "cash"]
    card = [e for e in active if e.get("payment_method") == "card"]
    check = [e for e in active if e.get("payment_method") == "check"]
    amt = lambda arr: round(sum(float(e.get("amount") or 0) for e in arr), 2)
    card_total = amt(card)
    totals = {
        "total_sales": amt(active),
        "cash_total": amt(cash),
        "card_total": card_total,
        "check_total": amt(check),
        "card_fee_total": round(card_total * 0.04, 2),
        "card_charged_total": round(card_total * 1.04, 2),
        "battery_total": amt([e for e in active if e.get("entry_type") == "battery"]),
        "cash_call_total": amt([e for e in active if e.get("entry_type") == "cash_call"]),
        "unmarked_count": len([e for e in rows if e.get("status") == "open"]),
        "canceled_count": len([e for e in rows if e.get("status") == "canceled"]),
        "owed_total": amt([e for e in cash if not e.get("turned_in")]),
        "turned_in_total": amt([e for e in cash if e.get("turned_in")]),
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


# ----------------------------- payouts -----------------------------
@api.get("/payouts")
async def get_payouts(date: str, shift: str = "all", u: dict = Depends(get_current_user)):
    q = {"company_id": COMPANY, "date": date}
    if shift and shift != "all":
        q["shift"] = shift
    rows = await db.payouts.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return rows


@api.post("/payouts")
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


@api.delete("/payouts/{pid}")
async def delete_payout(pid: str, u: dict = Depends(get_current_user)):
    await db.payouts.delete_one({"id": pid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- charges / balances -----------------------------
CHARGE_TYPES = ("equipment", "damage", "adjustment", "loan")


@api.post("/charges")
async def create_charge(body: ChargeIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_at": now_iso()})
    await db.charges.insert_one(doc)
    return clean(doc)


@api.post("/charges/settle")
async def settle(driver: str, date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    rows = await db.charges.find({
        "company_id": COMPANY, "driver_name": driver,
        "date": {"$gte": date_from, "$lte": date_to},
        "charge_type": {"$in": ["equipment", "damage"]},
    }, {"_id": 0}).to_list(1000)
    total = sum(float(r.get("amount") or 0) for r in rows)
    if total > 0:
        await db.charges.insert_one({
            "id": new_id(), "company_id": COMPANY, "driver_name": driver,
            "charge_type": "payment", "description": "Charges settled on payday",
            "amount": total, "date": date_to, "created_at": now_iso(),
        })
    return {"ok": True, "settled": round(total, 2)}


async def _balances():
    rows = await db.charges.find({"company_id": COMPANY}, {"_id": 0}).to_list(10000)
    byd: Dict[str, dict] = {}
    for c in rows:
        d = byd.setdefault(c["driver_name"], {"driver_name": c["driver_name"], "charges": 0.0, "payments": 0.0, "ledger": []})
        a = float(c.get("amount") or 0)
        if c["charge_type"] == "payment":
            d["payments"] += a
        else:
            d["charges"] += a
        d["ledger"].append({"id": c["id"], "date": c.get("date"), "charge_type": c["charge_type"],
                            "description": c.get("description", ""), "amount": a})
    result = []
    for d in byd.values():
        d["balance"] = round(d["charges"] - d["payments"], 2)
        d["charges"] = round(d["charges"], 2)
        d["payments"] = round(d["payments"], 2)
        d["ledger"].sort(key=lambda x: x.get("date") or "")
        result.append(d)
    result.sort(key=lambda x: -x["balance"])
    return result


@api.get("/balances")
async def balances(u: dict = Depends(get_current_user)):
    rows = await _balances()
    return {"rows": rows, "total_outstanding": round(sum(r["balance"] for r in rows if r["balance"] > 0), 2)}


# ----------------------------- payday -----------------------------
@api.get("/payday")
async def payday(date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    entries = await db.entries.find({
        "company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
        "status": {"$ne": "canceled"},
    }, {"_id": 0}).to_list(20000)
    charges = await db.charges.find({
        "company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
    }, {"_id": 0}).to_list(20000)
    byd: Dict[str, dict] = {}

    def row(name):
        return byd.setdefault(name, {"driver_name": name, "total_sales": 0.0, "cash_collected": 0.0,
                                     "card_total": 0.0, "check_total": 0.0, "owed": 0.0, "turned_in": 0.0,
                                     "battery_sales": 0.0, "equipment": 0.0, "damages": 0.0, "net_owed": 0.0})
    for e in entries:
        r = row(e["driver_name"])
        a = float(e.get("amount") or 0)
        r["total_sales"] += a
        pm = e.get("payment_method")
        if pm == "cash":
            r["cash_collected"] += a
            if e.get("turned_in"):
                r["turned_in"] += a
            else:
                r["owed"] += a
        elif pm == "card":
            r["card_total"] += a
        elif pm == "check":
            r["check_total"] += a
        if e.get("entry_type") == "battery":
            r["battery_sales"] += a
    for c in charges:
        r = row(c["driver_name"])
        a = float(c.get("amount") or 0)
        if c["charge_type"] == "equipment":
            r["equipment"] += a
        elif c["charge_type"] == "damage":
            r["damages"] += a
    rows = []
    for r in byd.values():
        r["net_owed"] = round(r["owed"] + r["equipment"] + r["damages"], 2)
        for k in list(r.keys()):
            if isinstance(r[k], float):
                r[k] = round(r[k], 2)
        rows.append(r)
    rows.sort(key=lambda x: -x["net_owed"])
    totals = {k: round(sum(r[k] for r in rows), 2) for k in
              ("total_sales", "owed", "turned_in", "equipment", "damages", "net_owed")}
    return {"from": date_from, "to": date_to, "rows": rows, "totals": totals}


# ----------------------------- reference lists -----------------------------
def _named_routes(path: str, coll):
    @api.get(f"/{path}", name=f"get_{path}")
    async def _get(u: dict = Depends(get_current_user)):
        return await coll.find({"company_id": COMPANY}, {"_id": 0}).sort("name", 1).to_list(1000)

    @api.post(f"/{path}", name=f"post_{path}")
    async def _post(body: NamedIn, u: dict = Depends(get_current_user)):
        doc = {"id": new_id(), "company_id": COMPANY, "name": body.name.strip()}
        if body.price is not None:
            doc["price"] = body.price
        await coll.insert_one(doc)
        return clean(doc)

    @api.delete(f"/{path}/{{iid}}", name=f"del_{path}")
    async def _del(iid: str, u: dict = Depends(get_current_user)):
        await coll.delete_one({"id": iid, "company_id": COMPANY})
        return {"ok": True}


_named_routes("providers", db.providers)
_named_routes("services", db.services)
_named_routes("equipment", db.equipment)


@api.get("/driver-names")
async def driver_names(u: dict = Depends(get_current_user)):
    emp = await db.employees.find({"company_id": COMPANY}, {"_id": 0, "name": 1}).to_list(2000)
    ent = await db.entries.distinct("driver_name", {"company_id": COMPANY})
    names = set(e["name"] for e in emp) | set(n for n in ent if n)
    return sorted(names)


# ----------------------------- staff (login accounts) -----------------------------
@api.get("/staff")
async def get_staff(u: dict = Depends(require_owner)):
    rows = await db.users.find({"company_id": COMPANY}, {"_id": 0, "pin_hash": 0}).to_list(500)
    return rows


@api.post("/staff")
async def add_staff(body: StaffIn, u: dict = Depends(require_owner)):
    doc = {"id": new_id(), "company_id": COMPANY, "name": body.name.strip(), "phone": body.phone,
           "role": body.role, "status": "active", "pin_hash": hash_pin(body.pin), "created_at": now_iso()}
    await db.users.insert_one(doc)
    return {k: doc[k] for k in ("id", "name", "phone", "role", "status")}


@api.patch("/staff/{sid}")
async def patch_staff(sid: str, body: StaffPatch, u: dict = Depends(require_owner)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.users.update_one({"id": sid, "company_id": COMPANY}, {"$set": upd})
    return {"ok": True}


@api.delete("/staff/{sid}")
async def del_staff(sid: str, u: dict = Depends(require_owner)):
    await db.users.delete_one({"id": sid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- employees (driver roster + info) -----------------------------
async def _employee_stats(name: str):
    ents = await db.entries.find({"company_id": COMPANY, "driver_name": name}, {"_id": 0}).to_list(20000)
    active = [e for e in ents if e.get("status") != "canceled"]
    sales = sum(float(e.get("amount") or 0) for e in active)
    owed = sum(float(e.get("amount") or 0) for e in active
               if e.get("payment_method") == "cash" and not e.get("turned_in"))
    return {"total_sales": round(sales, 2), "calls": len(active), "open_owed": round(owed, 2)}, ents


async def _driver_balance(name: str):
    rows = await db.charges.find({"company_id": COMPANY, "driver_name": name}, {"_id": 0}).to_list(5000)
    bal = sum((float(c.get("amount") or 0) if c["charge_type"] != "payment" else -float(c.get("amount") or 0))
              for c in rows)
    ledger = sorted([{"id": c["id"], "date": c.get("date"), "charge_type": c["charge_type"],
                     "description": c.get("description", ""), "amount": float(c.get("amount") or 0)} for c in rows],
                    key=lambda x: x.get("date") or "")
    return round(bal, 2), ledger


@api.get("/employees")
async def get_employees(u: dict = Depends(get_current_user)):
    emps = await db.employees.find({"company_id": COMPANY}, {"_id": 0}).sort("name", 1).to_list(2000)
    out = []
    for e in emps:
        bal, _ = await _driver_balance(e["name"])
        stats, _ = await _employee_stats(e["name"])
        e["balance"] = bal
        e["calls"] = stats["calls"]
        e.setdefault("role", "driver")
        e.setdefault("status", "active")
        if u["role"] != "owner":
            e.pop("wage_per_hour", None)  # wages are owner-only
        out.append(e)
    return out


@api.post("/employees")
async def add_employee(body: EmployeeIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "role": "driver", "status": "active", "created_at": now_iso()})
    await db.employees.insert_one(doc)
    return clean(doc)


@api.patch("/employees/{eid}")
async def patch_employee(eid: str, body: EmployeeIn, u: dict = Depends(get_current_user)):
    data = body.dict()
    if u["role"] != "owner":
        existing = await db.employees.find_one({"id": eid}, {"_id": 0}) or {}
        data["wage_per_hour"] = existing.get("wage_per_hour", 0)  # only owners change wages
    await db.employees.update_one({"id": eid, "company_id": COMPANY}, {"$set": data})
    e = await db.employees.find_one({"id": eid}, {"_id": 0})
    return e


@api.delete("/employees/{eid}")
async def del_employee(eid: str, u: dict = Depends(require_owner)):
    await db.employees.delete_one({"id": eid, "company_id": COMPANY})
    return {"ok": True}


@api.get("/employees/profile")
async def employee_profile(name: str, u: dict = Depends(get_current_user)):
    emp = await db.employees.find_one({"company_id": COMPANY, "name": name}, {"_id": 0}) or {}
    if u["role"] != "owner":
        emp.pop("wage_per_hour", None)
    stats, ents = await _employee_stats(name)
    bal, ledger = await _driver_balance(name)
    ents_pub = sorted([entry_public(e) for e in ents], key=lambda x: x.get("date") or "", reverse=True)
    return {"name": name, "phone": emp.get("phone", ""), "role": emp.get("role", "driver"),
            "info": emp, "balance": bal, "ledger": ledger, "stats": stats, "entries": ents_pub}


# ----------------------------- time clock -----------------------------
def _hours(pin: dict) -> float:
    if not pin.get("clock_out"):
        return 0.0
    a = datetime.fromisoformat(pin["clock_in"]); b = datetime.fromisoformat(pin["clock_out"])
    return round((b - a).total_seconds() / 3600, 2)


@api.post("/timeclock/punch")
async def punch_in(body: PunchIn, u: dict = Depends(get_current_user)):
    open_p = await db.punches.find_one({"company_id": COMPANY, "employee_id": body.employee_id, "clock_out": None})
    if open_p:
        raise HTTPException(400, "Already clocked in")
    ci = datetime.now(timezone.utc)
    doc = {"id": new_id(), "company_id": COMPANY, "employee_id": body.employee_id,
           "employee_name": body.employee_name, "clock_in": ci.isoformat(), "clock_out": None,
           "date": ci.strftime("%Y-%m-%d"), "created_by": u["name"], "created_at": now_iso()}
    await db.punches.insert_one(doc)
    return clean(doc)


@api.post("/timeclock/out")
async def punch_out(body: PunchIn, u: dict = Depends(get_current_user)):
    p = await db.punches.find_one({"company_id": COMPANY, "employee_id": body.employee_id, "clock_out": None})
    if not p:
        raise HTTPException(400, "Not clocked in")
    await db.punches.update_one({"id": p["id"]}, {"$set": {"clock_out": now_iso(), "edited_by": u["name"]}})
    p = await db.punches.find_one({"id": p["id"]}, {"_id": 0})
    p["hours"] = _hours(p)
    return p


@api.get("/timeclock")
async def timeclock(date: str, u: dict = Depends(get_current_user)):
    rows = await db.punches.find({"company_id": COMPANY, "date": date}, {"_id": 0}).sort("clock_in", -1).to_list(2000)
    for r in rows:
        r["hours"] = _hours(r)
    open_now = [r for r in rows if not r.get("clock_out")]
    return {"punches": rows, "clocked_in_count": len(open_now),
            "total_hours": round(sum(r["hours"] for r in rows), 2)}


@api.patch("/timeclock/{pid}")
async def edit_punch(pid: str, body: PunchPatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    upd["edited_by"] = u["name"]
    await db.punches.update_one({"id": pid, "company_id": COMPANY}, {"$set": upd})
    p = await db.punches.find_one({"id": pid}, {"_id": 0})
    if p:
        p["hours"] = _hours(p)
    return p


@api.delete("/timeclock/{pid}")
async def del_punch(pid: str, u: dict = Depends(get_current_user)):
    await db.punches.delete_one({"id": pid, "company_id": COMPANY})
    return {"ok": True}


@api.get("/timeclock/summary")
async def timeclock_summary(date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    rows = await db.punches.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to}},
                                 {"_id": 0}).to_list(20000)
    byemp: Dict[str, dict] = {}
    for r in rows:
        e = byemp.setdefault(r["employee_id"], {"employee_id": r["employee_id"],
                                                "employee_name": r.get("employee_name", ""), "hours": 0.0, "shifts": 0})
        e["hours"] += _hours(r)
        e["shifts"] += 1
    out = [{**v, "hours": round(v["hours"], 2)} for v in byemp.values()]
    out.sort(key=lambda x: -x["hours"])
    return {"from": date_from, "to": date_to, "rows": out, "total_hours": round(sum(o["hours"] for o in out), 2)}


# ----------------------------- schedule -----------------------------
WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


@api.get("/schedule")
async def schedule(date: str, u: dict = Depends(get_current_user)):
    wd = WEEKDAYS[datetime.strptime(date, "%Y-%m-%d").weekday()]
    emps = await db.employees.find({"company_id": COMPANY, "active": True}, {"_id": 0}).to_list(2000)
    overrides = await db.schedule_overrides.find({"company_id": COMPANY, "date": date}, {"_id": 0}).to_list(2000)
    ov_map = {o["employee_id"]: o for o in overrides}
    roster = []
    for e in emps:
        shift = (e.get("schedule") or {}).get(wd, "")
        if e["id"] in ov_map:
            o = ov_map[e["id"]]
            if o.get("off"):
                continue
            shift = o.get("shift", shift)
        if shift and shift != "off":
            roster.append({"employee_id": e["id"], "name": e["name"], "shift": shift})
    roster.sort(key=lambda x: (x["shift"], x["name"]))
    return {"date": date, "weekday": wd, "roster": roster}


class OverrideIn(BaseModel):
    date: str
    employee_id: str
    shift: str = ""
    off: bool = False


@api.post("/schedule")
async def set_override(body: OverrideIn, u: dict = Depends(get_current_user)):
    await db.schedule_overrides.update_one(
        {"company_id": COMPANY, "date": body.date, "employee_id": body.employee_id},
        {"$set": {"id": new_id(), "company_id": COMPANY, "date": body.date,
                  "employee_id": body.employee_id, "shift": body.shift, "off": body.off}},
        upsert=True)
    return {"ok": True}


# ----------------------------- fleet -----------------------------
@api.get("/trucks")
async def get_trucks(u: dict = Depends(get_current_user)):
    return await db.trucks.find({"company_id": COMPANY}, {"_id": 0}).sort("name", 1).to_list(1000)


@api.post("/trucks")
async def add_truck(body: TruckIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_at": now_iso()})
    await db.trucks.insert_one(doc)
    return clean(doc)


@api.patch("/trucks/{tid}")
async def patch_truck(tid: str, body: TruckIn, u: dict = Depends(get_current_user)):
    await db.trucks.update_one({"id": tid, "company_id": COMPANY}, {"$set": body.dict()})
    return await db.trucks.find_one({"id": tid}, {"_id": 0})


@api.delete("/trucks/{tid}")
async def del_truck(tid: str, u: dict = Depends(require_owner)):
    await db.trucks.delete_one({"id": tid, "company_id": COMPANY})
    return {"ok": True}


@api.get("/assignments")
async def get_assignments(date: str, u: dict = Depends(get_current_user)):
    return await db.assignments.find({"company_id": COMPANY, "date": date}, {"_id": 0}).to_list(500)


@api.post("/assignments")
async def set_assignment(body: AssignIn, u: dict = Depends(get_current_user)):
    await db.assignments.update_one(
        {"company_id": COMPANY, "date": body.date, "truck_id": body.truck_id},
        {"$set": {"id": new_id(), "company_id": COMPANY, "date": body.date,
                  "truck_id": body.truck_id, "driver_name": body.driver_name}},
        upsert=True)
    return {"ok": True}


@api.delete("/assignments/{aid}")
async def del_assignment(aid: str, u: dict = Depends(get_current_user)):
    await db.assignments.delete_one({"id": aid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- fleet alerts (trucks needing attention) -----------------------------
def _days_until(datestr: str) -> Optional[int]:
    if not datestr:
        return None
    try:
        d = datetime.strptime(datestr[:10], "%Y-%m-%d").date()
    except Exception:
        return None
    return (d - datetime.now(timezone.utc).date()).days


def _truck_alerts(t: dict) -> List[dict]:
    alerts: List[dict] = []
    if t.get("oil_change_due_mileage", 0) and t.get("mileage", 0) >= t["oil_change_due_mileage"]:
        alerts.append({"kind": "oil", "level": "due", "message": "Oil change due (mileage reached)"})
    for field, label in [("oil_change_due_date", "Oil change"), ("insurance_expiry", "Insurance"),
                         ("registration_expiry", "Registration"), ("dot_expiry", "DOT card"),
                         ("next_service_date", "Service")]:
        dleft = _days_until(t.get(field, ""))
        if dleft is None:
            continue
        if dleft < 0:
            alerts.append({"kind": field, "level": "expired", "message": f"{label} expired {-dleft}d ago"})
        elif dleft <= 30:
            alerts.append({"kind": field, "level": "soon", "message": f"{label} due in {dleft}d"})
    return alerts


@api.get("/fleet/alerts")
async def fleet_alerts(u: dict = Depends(get_current_user)):
    trucks = await db.trucks.find({"company_id": COMPANY}, {"_id": 0}).to_list(1000)
    out = []
    for t in trucks:
        a = _truck_alerts(t)
        if a:
            out.append({"truck_id": t["id"], "truck_name": t["name"], "alerts": a})
    return {"count": len(out), "trucks": out}


# ----------------------------- maintenance -----------------------------
MAINT_TO_EXPENSE = {"oil": "oil", "tires": "tires", "repair": "repair",
                    "parts": "parts", "inspection": "repair", "other": "repair"}


class MaintenanceIn(BaseModel):
    truck_id: str
    truck_name: str = ""
    service_type: str = "repair"   # oil, tires, repair, parts, inspection, other
    date: str
    mileage: float = 0
    parts_cost: float = 0
    labor_cost: float = 0
    mechanic: str = ""
    notes: str = ""
    photo_base64: str = ""
    next_service_date: str = ""


def _maint_public(m: dict, owner: bool) -> dict:
    keys = ["id", "truck_id", "truck_name", "service_type", "date", "mileage",
            "mechanic", "notes", "photo_base64", "created_by"]
    if owner:
        keys += ["parts_cost", "labor_cost", "total_cost"]
    return {k: m.get(k) for k in keys if k in m or k in ("parts_cost", "labor_cost", "total_cost")}


@api.get("/maintenance")
async def get_maintenance(truck_id: Optional[str] = None, u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if truck_id:
        q["truck_id"] = truck_id
    rows = await db.maintenance.find(q, {"_id": 0}).sort("date", -1).to_list(5000)
    owner = u["role"] == "owner"
    return [_maint_public(m, owner) for m in rows]


@api.post("/maintenance")
async def add_maintenance(body: MaintenanceIn, u: dict = Depends(get_current_user)):
    total = round(float(body.parts_cost or 0) + float(body.labor_cost or 0), 2)
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "total_cost": total,
                "created_by": u["name"], "created_at": now_iso()})
    await db.maintenance.insert_one(doc)
    # feed P&L: log an expense for the total cost
    if total > 0:
        await db.expenses.insert_one({
            "id": new_id(), "company_id": COMPANY,
            "category": MAINT_TO_EXPENSE.get(body.service_type, "repair"),
            "description": f"{body.service_type.title()} — {body.truck_name}" + (f" ({body.notes})" if body.notes else ""),
            "amount": total, "date": body.date, "truck_id": body.truck_id,
            "invoice_base64": body.photo_base64, "source": "maintenance", "maintenance_id": doc["id"],
            "created_by": u["name"], "created_at": now_iso()})
    # update truck service dates / mileage
    upd: Dict[str, Any] = {"last_service_date": body.date}
    if body.mileage:
        upd["mileage"] = body.mileage
    if body.next_service_date:
        upd["next_service_date"] = body.next_service_date
    await db.trucks.update_one({"id": body.truck_id, "company_id": COMPANY}, {"$set": upd})
    return _maint_public(doc, u["role"] == "owner")


@api.delete("/maintenance/{mid}")
async def del_maintenance(mid: str, u: dict = Depends(require_owner)):
    await db.maintenance.delete_one({"id": mid, "company_id": COMPANY})
    # remove the paired auto-created expense so P&L isn't double-counted
    await db.expenses.delete_one({"company_id": COMPANY, "source": "maintenance", "maintenance_id": mid})
    return {"ok": True}


# ----------------------------- storage yard -----------------------------
class StorageIn(BaseModel):
    vehicle: str = ""
    plate: str = ""
    vin: str = ""
    location: str = ""
    entry_date: str
    daily_rate: float = 0
    owner_name: str = ""
    owner_contact: str = ""
    reason: str = "impound"        # impound, accident, private
    photo_base64: str = ""
    lien_status: str = "none"      # none, notice_sent, lien_filed, ready_to_sell
    notes: str = ""


class StoragePatch(BaseModel):
    status: Optional[str] = None       # stored, released
    release_date: Optional[str] = None
    location: Optional[str] = None
    lien_status: Optional[str] = None
    daily_rate: Optional[float] = None
    notes: Optional[str] = None


def _storage_enrich(s: dict) -> dict:
    entry = s.get("entry_date", "")
    end = s.get("release_date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    days = 0
    try:
        a = datetime.strptime(entry[:10], "%Y-%m-%d").date()
        b = datetime.strptime(end[:10], "%Y-%m-%d").date()
        days = max(0, (b - a).days) + (1 if s.get("status", "stored") == "stored" else 0)
    except Exception:
        days = 0
    s["days_stored"] = days
    s["accrued_fee"] = round(days * float(s.get("daily_rate") or 0), 2)
    return s


@api.get("/storage")
async def get_storage(status_f: Optional[str] = Query(None, alias="status"), u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if status_f:
        q["status"] = status_f
    rows = await db.storage.find(q, {"_id": 0}).sort("entry_date", -1).to_list(5000)
    rows = [_storage_enrich(s) for s in rows]
    stored = [s for s in rows if s.get("status", "stored") == "stored"]
    return {"rows": rows, "stored_count": len(stored),
            "accruing_total": round(sum(s["accrued_fee"] for s in stored), 2)}


@api.post("/storage")
async def add_storage(body: StorageIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "status": "stored",
                "release_date": "", "created_by": u["name"], "created_at": now_iso()})
    await db.storage.insert_one(doc)
    return _storage_enrich(clean(doc))


@api.patch("/storage/{sid}")
async def patch_storage(sid: str, body: StoragePatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    if upd.get("status") == "released" and not upd.get("release_date"):
        upd["release_date"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    await db.storage.update_one({"id": sid, "company_id": COMPANY}, {"$set": upd})
    s = await db.storage.find_one({"id": sid}, {"_id": 0})
    return _storage_enrich(s) if s else {"ok": True}


@api.delete("/storage/{sid}")
async def del_storage(sid: str, u: dict = Depends(require_owner)):
    await db.storage.delete_one({"id": sid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- safety inspections -----------------------------
INSPECTION_ITEMS = ["Lights & signals", "Brakes", "Tires & wheels", "Horn", "Mirrors",
                    "Winch & cables", "Straps & chains", "Fluid levels", "Emergency kit", "Clean cab"]


class InspectionIn(BaseModel):
    truck_id: str = ""
    truck_name: str = ""
    driver_name: str = ""
    date: str = ""
    items: Dict[str, bool] = {}
    passed: bool = True
    notes: str = ""


@api.get("/inspections")
async def get_inspections(date_from: Optional[str] = None, date_to: Optional[str] = None,
                          u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if date_from and date_to:
        q["date"] = {"$gte": date_from, "$lte": date_to}
    rows = await db.inspections.find(q, {"_id": 0}).sort("created_at", -1).to_list(3000)
    return {"items": INSPECTION_ITEMS, "rows": rows}


@api.post("/inspections")
async def add_inspection(body: InspectionIn, u: dict = Depends(get_current_user)):
    failed = [k for k, v in body.items.items() if not v]
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "passed": len(failed) == 0,
                "failed_items": failed,
                "date": body.date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.inspections.insert_one(doc)
    return clean(doc)


@api.delete("/inspections/{iid}")
async def del_inspection(iid: str, u: dict = Depends(get_current_user)):
    await db.inspections.delete_one({"id": iid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- analytics -----------------------------
def _range_for(period: str, anchor: str):
    d = datetime.strptime(anchor, "%Y-%m-%d").date()
    if period == "day":
        return d, d
    if period == "week":
        start = d - timedelta(days=d.weekday())
        return start, start + timedelta(days=6)
    if period == "month":
        start = d.replace(day=1)
        nxt = (start + timedelta(days=32)).replace(day=1)
        return start, nxt - timedelta(days=1)
    if period == "year":
        return ddate(d.year, 1, 1), ddate(d.year, 12, 31)
    return d, d


@api.get("/analytics")
async def analytics(period: str = "week", date: Optional[str] = None, u: dict = Depends(get_current_user)):
    anchor = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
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
    # series buckets
    series = []
    if period == "day":
        for sh, lbl in [("day", "Day"), ("evening", "Evening"), ("night", "Night")]:
            g = [e for e in ents if e.get("shift") == sh]
            series.append({"label": lbl, "sales": amt(g), "calls": len(g)})
    elif period == "year":
        for m in range(1, 13):
            pre = f"{start.year}-{m:02d}"
            g = [e for e in ents if (e.get("date") or "").startswith(pre)]
            series.append({"label": ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m-1],
                           "sales": amt(g), "calls": len(g)})
    else:  # week or month -> per day
        days = (end - start).days + 1
        for i in range(days):
            dd = start + timedelta(days=i)
            g = [e for e in ents if e.get("date") == dd.isoformat()]
            lbl = dd.strftime("%a %-d") if period == "week" else dd.strftime("%-d")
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


# ----------------------------- expenses / payroll -----------------------------
class ExpenseIn(BaseModel):
    category: str = "other"          # fuel, parts, repair, insurance, supplies, other
    description: str = ""
    amount: float = 0
    date: str
    truck_id: str = ""
    invoice_base64: str = ""


@api.get("/expenses")
async def get_expenses(date_from: Optional[str] = None, date_to: Optional[str] = None,
                       truck_id: Optional[str] = None, u: dict = Depends(require_owner)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if date_from and date_to:
        q["date"] = {"$gte": date_from, "$lte": date_to}
    if truck_id:
        q["truck_id"] = truck_id
    return await db.expenses.find(q, {"_id": 0}).sort("date", -1).to_list(5000)


@api.post("/expenses")
async def add_expense(body: ExpenseIn, u: dict = Depends(require_owner)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_by": u["name"], "created_at": now_iso()})
    await db.expenses.insert_one(doc)
    return clean(doc)


@api.delete("/expenses/{xid}")
async def del_expense(xid: str, u: dict = Depends(require_owner)):
    await db.expenses.delete_one({"id": xid, "company_id": COMPANY})
    return {"ok": True}


async def _payroll(date_from: str, date_to: str):
    punches = await db.punches.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to}},
                                    {"_id": 0}).to_list(20000)
    emps = await db.employees.find({"company_id": COMPANY}, {"_id": 0}).to_list(2000)
    wage = {e["id"]: float(e.get("wage_per_hour") or 0) for e in emps}
    byemp: Dict[str, dict] = {}
    for p in punches:
        r = byemp.setdefault(p["employee_id"], {"employee_id": p["employee_id"],
                                                "employee_name": p.get("employee_name", ""), "hours": 0.0})
        r["hours"] += _hours(p)
    rows = []
    for r in byemp.values():
        w = wage.get(r["employee_id"], 0)
        r["hours"] = round(r["hours"], 2)
        r["wage_per_hour"] = w
        r["gross_pay"] = round(r["hours"] * w, 2)   # straight time, no overtime
        rows.append(r)
    rows.sort(key=lambda x: -x["gross_pay"])
    return rows


@api.get("/payroll")
async def payroll(date_from: str, date_to: str, u: dict = Depends(require_owner)):
    rows = await _payroll(date_from, date_to)
    return {"from": date_from, "to": date_to, "rows": rows,
            "total_hours": round(sum(r["hours"] for r in rows), 2),
            "total_gross": round(sum(r["gross_pay"] for r in rows), 2)}


# ----------------------------- complaints / notes -----------------------------
class ComplaintIn(BaseModel):
    kind: str = "note"                # complaint, note, damage
    customer_name: str = ""
    customer_contact: str = ""
    driver_name: str = ""
    description: str = ""
    date: str = ""

class ComplaintPatch(BaseModel):
    status: Optional[str] = None
    description: Optional[str] = None


@api.get("/complaints")
async def get_complaints(status_f: Optional[str] = Query(None, alias="status"), u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if status_f:
        q["status"] = status_f
    return await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)


@api.post("/complaints")
async def add_complaint(body: ComplaintIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "status": "open",
                "date": body.date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.complaints.insert_one(doc)
    return clean(doc)


@api.patch("/complaints/{cid}")
async def patch_complaint(cid: str, body: ComplaintPatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.complaints.update_one({"id": cid, "company_id": COMPANY}, {"$set": upd})
    return await db.complaints.find_one({"id": cid}, {"_id": 0})


@api.delete("/complaints/{cid}")
async def del_complaint(cid: str, u: dict = Depends(get_current_user)):
    await db.complaints.delete_one({"id": cid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- settings -----------------------------
DEFAULT_SETTINGS = {
    "id": "settings", "company_id": COMPANY, "company_name": "West Town Towing",
    "logo_base64": "", "accent_color": "#5FBB2F", "phone": "810-237-1100",
    "address": "3830 Corunna Rd, Flint, MI 48532",
}


@api.get("/settings")
async def get_settings(u: dict = Depends(get_current_user)):
    s = await db.settings.find_one({"id": "settings"}, {"_id": 0})
    return s or DEFAULT_SETTINGS


@api.put("/settings")
async def put_settings(body: SettingsIn, u: dict = Depends(require_owner)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    upd["updated_at"] = now_iso()
    await db.settings.update_one({"id": "settings"}, {"$set": upd}, upsert=True)
    return await db.settings.find_one({"id": "settings"}, {"_id": 0})


# ----------------------------- seed + startup -----------------------------
SEED_OWNERS = [("Owner 1", "9298"), ("Owner 2", "2626")]
SEED_PROVIDERS = ["AAA", "Geico", "Agero", "Honk", "Urgently", "Police", "Private"]
SEED_SERVICES = [("Towing", 75), ("Winch Out", 150), ("Jump Start", 45), ("Lockout", 45),
                 ("Tire Change", 45), ("Fuel Delivery", 45), ("Accident Recovery", 250)]
SEED_EQUIPMENT = [("Straps", 40), ("Chains", 60), ("Dollies", 120), ("Uniform", 35)]


@app.on_event("startup")
async def startup():
    for name, pin in SEED_OWNERS:
        exists = await db.users.find_one({"company_id": COMPANY, "name": name})
        if not exists:
            await db.users.insert_one({"id": new_id(), "company_id": COMPANY, "name": name,
                                       "pin_hash": hash_pin(pin), "role": "owner", "status": "active",
                                       "phone": "", "created_at": now_iso()})
    if await db.providers.count_documents({"company_id": COMPANY}) == 0:
        await db.providers.insert_many([{"id": new_id(), "company_id": COMPANY, "name": n} for n in SEED_PROVIDERS])
    if await db.services.count_documents({"company_id": COMPANY}) == 0:
        await db.services.insert_many([{"id": new_id(), "company_id": COMPANY, "name": n, "price": p} for n, p in SEED_SERVICES])
    if await db.equipment.count_documents({"company_id": COMPANY}) == 0:
        await db.equipment.insert_many([{"id": new_id(), "company_id": COMPANY, "name": n, "price": p} for n, p in SEED_EQUIPMENT])
    if not await db.settings.find_one({"id": "settings"}):
        await db.settings.insert_one(dict(DEFAULT_SETTINGS))
    logger.info("Westtown backend seeded/ready")


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"],
                   allow_methods=["*"], allow_headers=["*"])


@app.on_event("shutdown")
async def shutdown():
    client.close()
