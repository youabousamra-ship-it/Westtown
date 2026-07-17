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
    base_amount: Optional[float] = None
    extra_equipment: float = 0
    second_truck: float = 0
    tire_plug: float = 0
    deadhead_miles: float = 0
    tax_applied: bool = False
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
    sales_tax_pct: Optional[float] = None
    card_fee_pct: Optional[float] = None
    deadhead_rate: Optional[float] = None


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
        "provider", "ticket", "service", "payment_method", "status", "turned_in",
        "base_amount", "extra_equipment", "second_truck", "tire_plug", "deadhead_miles",
        "deadhead_amount", "tax_applied", "tax_amount")}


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
    s = await db.settings.find_one({"id": "settings"}, {"_id": 0}) or DEFAULT_SETTINGS
    card_fee_pct = float(s.get("card_fee_pct") or 0.04)
    totals = {
        "total_sales": amt(active),
        "cash_total": amt(cash),
        "card_total": card_total,
        "check_total": amt(check),
        "card_fee_total": round(card_total * card_fee_pct, 2),
        "card_charged_total": round(card_total * (1 + card_fee_pct), 2),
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


@api.get("/schedule/active-weekdays")
async def active_weekdays(u: dict = Depends(get_current_user)):
    emps = await db.employees.find({"company_id": COMPANY, "active": True}, {"_id": 0, "schedule": 1}).to_list(2000)
    active = [wd for wd in WEEKDAYS
              if any((e.get("schedule") or {}).get(wd, "") not in ("", "off") for e in emps)]
    return {"weekdays": active}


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
    totals["card_fee_total"] = round(totals["card_total"] * card_fee_pct, 2)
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


# ----------------------------- driver reminders -----------------------------
class ReminderIn(BaseModel):
    category: str = "General"
    text: str
    active: bool = True

class ReminderPatch(BaseModel):
    text: Optional[str] = None
    category: Optional[str] = None
    active: Optional[bool] = None


@api.get("/reminders")
async def get_reminders(u: dict = Depends(get_current_user)):
    rows = await db.reminders.find({"company_id": COMPANY}, {"_id": 0}).sort("order", 1).to_list(2000)
    return rows


@api.post("/reminders")
async def add_reminder(body: ReminderIn, u: dict = Depends(require_owner)):
    last = await db.reminders.find({"company_id": COMPANY}, {"_id": 0, "order": 1}).sort("order", -1).to_list(1)
    order = (last[0]["order"] + 1) if last else 0
    doc = {"id": new_id(), "company_id": COMPANY, "category": body.category.strip() or "General",
           "text": body.text.strip(), "active": body.active, "order": order, "created_at": now_iso()}
    await db.reminders.insert_one(doc)
    return clean(doc)


@api.patch("/reminders/{rid}")
async def patch_reminder(rid: str, body: ReminderPatch, u: dict = Depends(require_owner)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.reminders.update_one({"id": rid, "company_id": COMPANY}, {"$set": upd})
    return await db.reminders.find_one({"id": rid}, {"_id": 0})


@api.delete("/reminders/{rid}")
async def del_reminder(rid: str, u: dict = Depends(require_owner)):
    await db.reminders.delete_one({"id": rid, "company_id": COMPANY})
    return {"ok": True}


# ----------------------------- driver scorecard -----------------------------
class ScoreIn(BaseModel):
    driver_name: str
    date: str = ""                    # week/period the score applies to
    aaa_survey_score: float = 0       # % 0-100
    response_time_min: float = 0
    on_time_pct: float = 0
    damage_claims: int = 0
    cleanliness_score: float = 0      # 0-100
    notes: str = ""


@api.post("/scorecard")
async def save_score(body: ScoreIn, u: dict = Depends(require_owner)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY,
                "date": body.date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.driver_scores.insert_one(doc)
    return clean(doc)


@api.get("/scorecard")
async def scorecard(date_from: str, date_to: str, u: dict = Depends(get_current_user)):
    ents = await db.entries.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
                                  "status": {"$ne": "canceled"}}, {"_id": 0}).to_list(50000)
    comps = await db.complaints.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to},
                                      "kind": "complaint"}, {"_id": 0}).to_list(5000)
    insp = await db.inspections.find({"company_id": COMPANY, "date": {"$gte": date_from, "$lte": date_to}},
                                     {"_id": 0}).to_list(5000)
    scores = await db.driver_scores.find({"company_id": COMPANY}, {"_id": 0}).sort("date", -1).to_list(5000)
    emps = await db.employees.find({"company_id": COMPANY}, {"_id": 0, "name": 1}).to_list(2000)

    names = set(e["name"] for e in emps) | set(e.get("driver_name") for e in ents if e.get("driver_name"))
    latest: Dict[str, dict] = {}
    for s in scores:  # sorted desc by date -> first seen is latest
        latest.setdefault(s["driver_name"], s)

    rows = []
    aaa_vals = []
    for n in names:
        de = [e for e in ents if e.get("driver_name") == n]
        revenue = round(sum(float(e.get("amount") or 0) for e in de), 2)
        complaints = len([c for c in comps if c.get("driver_name") == n])
        di = [i for i in insp if i.get("driver_name") == n]
        insp_done = len(di)
        insp_passed = len([i for i in di if i.get("passed")])
        m = latest.get(n, {})
        aaa = float(m.get("aaa_survey_score") or 0)
        if aaa > 0:
            aaa_vals.append(aaa)
        rows.append({
            "driver_name": n, "calls": len(de), "revenue": revenue, "complaints": complaints,
            "inspections_done": insp_done, "inspections_passed": insp_passed,
            "aaa_survey_score": aaa, "response_time_min": float(m.get("response_time_min") or 0),
            "on_time_pct": float(m.get("on_time_pct") or 0), "damage_claims": int(m.get("damage_claims") or 0),
            "cleanliness_score": float(m.get("cleanliness_score") or 0), "notes": m.get("notes", ""),
        })
    rows.sort(key=lambda x: -x["revenue"])
    company_aaa = round(sum(aaa_vals) / len(aaa_vals), 1) if aaa_vals else 0
    return {"from": date_from, "to": date_to, "rows": rows,
            "company_aaa": company_aaa, "aaa_goal": 90}


# ----------------------------- new-driver training -----------------------------
TRAINING_CHECKLIST = [
    ("Orientation", "Reviewed company policies, rules & expectations"),
    ("Orientation", "Issued uniform, ID and safety gear"),
    ("Orientation", "Set up app login / PIN and confirmed access"),
    ("Orientation", "Collected emergency contact & license/DOT info"),
    ("App & Dispatch", "How to accept a call and confirm details"),
    ("App & Dispatch", "Updating status & giving accurate ETAs to dispatch"),
    ("App & Dispatch", "Entering a cash call on the sheet correctly"),
    ("App & Dispatch", "Marking payment method (cash/card/check) & turning in cash"),
    ("App & Dispatch", "Logging complaints / customer & damage notes"),
    ("Truck & Equipment", "Pre-shift inspection — all fluids checked"),
    ("Truck & Equipment", "Tire pressure & condition check"),
    ("Truck & Equipment", "Lights, flashers & horn check"),
    ("Truck & Equipment", "Winch, cables & controls operation"),
    ("Truck & Equipment", "Straps, chains, wheel lift & dolly use"),
    ("Truck & Equipment", "Confirmed all required equipment on truck"),
    ("On-Scene", "Verify correct vehicle & assess situation"),
    ("On-Scene", "Take before photos & document existing damage"),
    ("On-Scene", "Safe loading / securing a vehicle"),
    ("On-Scene", "Complete paperwork & get signatures"),
    ("On-Scene", "Confirm vehicle secured & area clear before leaving"),
    ("Customer Service", "Professional greeting & introduction"),
    ("Customer Service", "Handling upset customers calmly"),
    ("Customer Service", "AAA surveys — asking for 5/5, goal 90%+"),
    ("Safety", "Wear safety vest & set cones near traffic"),
    ("Safety", "Traffic awareness & never rushing a recovery"),
    ("Ride-Along", "Observed 3+ tows with trainer"),
    ("Ride-Along", "Performed a tow under supervision"),
    ("Ride-Along", "Cleared for solo dispatch (trainer sign-off)"),
]


class TraineeIn(BaseModel):
    name: str
    start_date: str = ""
    trainer: str = ""
    notes: str = ""


class TraineePatch(BaseModel):
    status: Optional[str] = None      # in_training | completed
    trainer: Optional[str] = None
    notes: Optional[str] = None


class TrainMarkIn(BaseModel):
    item_id: str
    category: str = ""
    text: str = ""
    done: bool = True
    trainer: str = ""
    notes: str = ""


@api.get("/training/checklist")
async def training_checklist(u: dict = Depends(get_current_user)):
    return [{"item_id": f"{i}", "category": c, "text": t} for i, (c, t) in enumerate(TRAINING_CHECKLIST)]


@api.get("/training")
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


@api.post("/training")
async def add_trainee(body: TraineeIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "status": "in_training",
                "start_date": body.start_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                "created_by": u["name"], "created_at": now_iso()})
    await db.trainees.insert_one(doc)
    return clean(doc)


@api.patch("/training/{tid}")
async def patch_trainee(tid: str, body: TraineePatch, u: dict = Depends(get_current_user)):
    upd = {k: v for k, v in body.dict().items() if v is not None}
    await db.trainees.update_one({"id": tid, "company_id": COMPANY}, {"$set": upd})
    return await db.trainees.find_one({"id": tid}, {"_id": 0})


@api.delete("/training/{tid}")
async def del_trainee(tid: str, u: dict = Depends(require_owner)):
    await db.trainees.delete_one({"id": tid, "company_id": COMPANY})
    await db.training_progress.delete_many({"company_id": COMPANY, "trainee_id": tid})
    return {"ok": True}


@api.get("/training/{tid}")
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


@api.post("/training/{tid}/mark")
async def mark_training(tid: str, body: TrainMarkIn, u: dict = Depends(get_current_user)):
    await db.training_progress.update_one(
        {"company_id": COMPANY, "trainee_id": tid, "item_id": body.item_id},
        {"$set": {"id": new_id(), "company_id": COMPANY, "trainee_id": tid, "item_id": body.item_id,
                  "category": body.category, "text": body.text, "done": body.done,
                  "trainer": body.trainer or u["name"],
                  "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "notes": body.notes}},
        upsert=True)
    return {"ok": True}


# ----------------------------- fuel management -----------------------------
FUEL_TO_EXPENSE = {"diesel": "diesel", "gas": "other"}


class FuelSourceIn(BaseModel):
    name: str
    kind: str = "station"          # tank | station
    fuel_type: str = "diesel"      # diesel | gas | both
    address: str = ""
    capacity: float = 0            # gallons (for tank)


class FuelIn(BaseModel):
    kind: str = "fill"             # delivery (into tank) | fill (truck fueled)
    truck_id: str = ""
    truck_name: str = ""
    source: str = "On-site Tank"
    fuel_type: str = "diesel"
    gallons: float = 0
    odometer: float = 0
    cost: float = 0
    driver: str = ""
    date: str
    notes: str = ""


@api.get("/fuel/sources")
async def get_fuel_sources(u: dict = Depends(get_current_user)):
    return await db.fuel_sources.find({"company_id": COMPANY}, {"_id": 0}).sort("kind", 1).to_list(200)


@api.post("/fuel/sources")
async def add_fuel_source(body: FuelSourceIn, u: dict = Depends(require_owner)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_at": now_iso()})
    await db.fuel_sources.insert_one(doc)
    return clean(doc)


@api.delete("/fuel/sources/{fid}")
async def del_fuel_source(fid: str, u: dict = Depends(require_owner)):
    await db.fuel_sources.delete_one({"id": fid, "company_id": COMPANY})
    return {"ok": True}


@api.get("/fuel")
async def get_fuel(truck_id: Optional[str] = None, date_from: Optional[str] = None,
                   date_to: Optional[str] = None, u: dict = Depends(get_current_user)):
    q: Dict[str, Any] = {"company_id": COMPANY}
    if truck_id:
        q["truck_id"] = truck_id
    if date_from and date_to:
        q["date"] = {"$gte": date_from, "$lte": date_to}
    return await db.fuel_logs.find(q, {"_id": 0}).sort("date", -1).to_list(5000)


@api.post("/fuel")
async def add_fuel(body: FuelIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_by": u["name"], "created_at": now_iso()})
    await db.fuel_logs.insert_one(doc)
    # feed P&L: deliveries into the tank, or station fills that cost money
    on_tank = "tank" in (body.source or "").lower()
    if body.cost > 0 and (body.kind == "delivery" or not on_tank):
        await db.expenses.insert_one({
            "id": new_id(), "company_id": COMPANY,
            "category": FUEL_TO_EXPENSE.get(body.fuel_type, "diesel"),
            "description": f"Fuel {body.kind} — {body.source}" + (f" ({body.truck_name})" if body.truck_name else ""),
            "amount": round(body.cost, 2), "date": body.date, "truck_id": body.truck_id,
            "source": "fuel", "fuel_id": doc["id"], "created_by": u["name"], "created_at": now_iso()})
    if body.truck_id and body.odometer:
        await db.trucks.update_one({"id": body.truck_id, "company_id": COMPANY}, {"$set": {"mileage": body.odometer}})
    return clean(doc)


@api.delete("/fuel/{fid}")
async def del_fuel(fid: str, u: dict = Depends(require_owner)):
    await db.fuel_logs.delete_one({"id": fid, "company_id": COMPANY})
    await db.expenses.delete_one({"company_id": COMPANY, "source": "fuel", "fuel_id": fid})
    return {"ok": True}


@api.get("/fuel/summary")
async def fuel_summary(date_from: Optional[str] = None, date_to: Optional[str] = None,
                       u: dict = Depends(get_current_user)):
    logs = await db.fuel_logs.find({"company_id": COMPANY}, {"_id": 0}).to_list(50000)
    sources = await db.fuel_sources.find({"company_id": COMPANY}, {"_id": 0}).to_list(200)
    tank = next((s for s in sources if s.get("kind") == "tank"), None)
    capacity = float(tank.get("capacity") or 0) if tank else 0
    tank_name = tank.get("name") if tank else "On-site Tank"

    # tank level = diesel delivered - diesel pulled from the tank
    delivered = sum(float(l.get("gallons") or 0) for l in logs
                    if l.get("kind") == "delivery" and l.get("source") == tank_name)
    pulled = sum(float(l.get("gallons") or 0) for l in logs
                 if l.get("kind") == "fill" and l.get("source") == tank_name)
    level = max(0.0, round(delivered - pulled, 1))
    if capacity and level > capacity:
        level = capacity
    pct = round(level / capacity * 100, 0) if capacity else 0

    # period totals
    inrange = logs
    if date_from and date_to:
        inrange = [l for l in logs if date_from <= (l.get("date") or "") <= date_to]
    gallons_period = round(sum(float(l.get("gallons") or 0) for l in inrange if l.get("kind") == "fill"), 1)
    cost_period = round(sum(float(l.get("cost") or 0) for l in inrange), 2)

    # per-truck MPG + gallons + simple theft anomaly detection
    bytruck: Dict[str, dict] = {}
    for l in logs:
        if l.get("kind") != "fill" or not l.get("truck_id"):
            continue
        t = bytruck.setdefault(l["truck_id"], {"truck_id": l["truck_id"], "truck_name": l.get("truck_name", ""),
                                               "fills": [], "gallons": 0.0})
        t["fills"].append(l)
        t["gallons"] += float(l.get("gallons") or 0)
    trucks = []
    anomalies = []
    for t in bytruck.values():
        fills = sorted([f for f in t["fills"] if f.get("odometer")], key=lambda x: float(x["odometer"]))
        mpg = 0.0
        if len(fills) >= 2:
            miles = float(fills[-1]["odometer"]) - float(fills[0]["odometer"])
            gal = sum(float(f.get("gallons") or 0) for f in fills[1:])
            mpg = round(miles / gal, 1) if gal > 0 else 0.0
        gals = [float(f.get("gallons") or 0) for f in t["fills"] if float(f.get("gallons") or 0) > 0]
        avg_fill = sum(gals) / len(gals) if gals else 0
        if len(gals) >= 3:
            for f in t["fills"]:
                g = float(f.get("gallons") or 0)
                if g > avg_fill * 1.6 and g - avg_fill > 5:
                    anomalies.append({"truck_name": t["truck_name"], "date": f.get("date"),
                                      "gallons": round(g, 1), "avg_fill": round(avg_fill, 1)})
        trucks.append({"truck_id": t["truck_id"], "truck_name": t["truck_name"],
                       "gallons": round(t["gallons"], 1), "mpg": mpg, "avg_fill": round(avg_fill, 1)})
    trucks.sort(key=lambda x: -x["gallons"])
    return {"tank": {"name": tank_name, "capacity": capacity, "level": level, "pct": pct,
                     "low": bool(capacity and level < capacity * 0.25)},
            "gallons_period": gallons_period, "cost_period": cost_period,
            "trucks": trucks, "anomalies": anomalies}


# ----------------------------- dashboard snapshot -----------------------------
@api.get("/dashboard/snapshot")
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


# ----------------------------- CRM (customers & accounts) -----------------------------
CUSTOMER_TYPES = ("retail", "dealer", "body_shop", "police", "aaa")


def _digits(s: str) -> str:
    return "".join(ch for ch in (s or "") if ch.isdigit())


class CustomerIn(BaseModel):
    name: str
    ctype: str = "retail"          # retail, dealer, body_shop, police, aaa
    phone: str = ""
    email: str = ""
    address: str = ""
    contact_person: str = ""
    notes: str = ""
    vehicles: List[str] = []


async def _customer_history(phone: str):
    d = _digits(phone)
    if not d:
        return [], {"calls": 0, "total_spent": 0.0, "last_call": ""}
    ents = await db.entries.find({"company_id": COMPANY, "status": {"$ne": "canceled"}}, {"_id": 0}).to_list(50000)
    matched = [e for e in ents if _digits(e.get("customer_phone", "")) and _digits(e.get("customer_phone", "")) == d]
    matched.sort(key=lambda x: x.get("date") or "", reverse=True)
    total = round(sum(float(e.get("amount") or 0) for e in matched), 2)
    last = matched[0]["date"] if matched else ""
    return [entry_public(e) for e in matched], {"calls": len(matched), "total_spent": total, "last_call": last}


@api.get("/customers")
async def get_customers(ctype: Optional[str] = None, q: Optional[str] = None, u: dict = Depends(get_current_user)):
    query: Dict[str, Any] = {"company_id": COMPANY}
    if ctype and ctype != "all":
        query["ctype"] = ctype
    rows = await db.customers.find(query, {"_id": 0}).sort("name", 1).to_list(5000)
    if q:
        ql = q.lower()
        qd = _digits(q)
        rows = [r for r in rows if ql in (r.get("name", "").lower())
                or (qd and qd in _digits(r.get("phone", "")))]
    # attach lightweight stats
    for r in rows:
        _, stats = await _customer_history(r.get("phone", ""))
        r["calls"] = stats["calls"]
        r["total_spent"] = stats["total_spent"]
        r["last_call"] = stats["last_call"]
    return rows


@api.post("/customers")
async def add_customer(body: CustomerIn, u: dict = Depends(get_current_user)):
    doc = body.dict()
    doc.update({"id": new_id(), "company_id": COMPANY, "created_by": u["name"], "created_at": now_iso()})
    await db.customers.insert_one(doc)
    return clean(doc)


@api.patch("/customers/{cid}")
async def patch_customer(cid: str, body: CustomerIn, u: dict = Depends(get_current_user)):
    await db.customers.update_one({"id": cid, "company_id": COMPANY}, {"$set": body.dict()})
    return await db.customers.find_one({"id": cid}, {"_id": 0})


@api.delete("/customers/{cid}")
async def del_customer(cid: str, u: dict = Depends(require_owner)):
    await db.customers.delete_one({"id": cid, "company_id": COMPANY})
    return {"ok": True}


@api.get("/customers/lookup")
async def customer_lookup(phone: str, u: dict = Depends(get_current_user)):
    d = _digits(phone)
    if not d or len(d) < 7:
        return {"customer": None, "stats": {"calls": 0, "total_spent": 0.0, "last_call": ""}, "recent": []}
    rows = await db.customers.find({"company_id": COMPANY}, {"_id": 0}).to_list(5000)
    match = next((r for r in rows if _digits(r.get("phone", "")) == d), None)
    history, stats = await _customer_history(phone)
    return {"customer": match, "stats": stats, "recent": history[:5]}


@api.get("/customers/{cid}")
async def customer_detail(cid: str, u: dict = Depends(get_current_user)):
    c = await db.customers.find_one({"id": cid, "company_id": COMPANY}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Customer not found")
    history, stats = await _customer_history(c.get("phone", ""))
    return {"customer": c, "history": history, "stats": stats}


# ----------------------------- AI assistant -----------------------------
class AiAskIn(BaseModel):
    question: str
    session_id: Optional[str] = None


async def _ai_context() -> dict:
    today = datetime.now(timezone.utc).date()
    m_start = today.replace(day=1).isoformat()
    m_end = today.isoformat()

    async def _totals(sf: str, ef: str) -> dict:
        es = await db.entries.find({"company_id": COMPANY, "date": {"$gte": sf, "$lte": ef},
                                    "status": {"$ne": "canceled"}}, {"_id": 0, "amount": 1}).to_list(50000)
        xs = await db.expenses.find({"company_id": COMPANY, "date": {"$gte": sf, "$lte": ef}},
                                    {"_id": 0, "amount": 1}).to_list(20000)
        sales = round(sum(float(e.get("amount") or 0) for e in es), 2)
        exp = round(sum(float(x.get("amount") or 0) for x in xs), 2)
        return {"from": sf, "to": ef, "sales": sales, "calls": len(es),
                "expenses": exp, "net_profit": round(sales - exp, 2)}

    # multi-period totals so the assistant can answer about any common range
    wk_s, wk_e = _range_for("week", today.isoformat())
    yr_s, yr_e = _range_for("year", today.isoformat())
    last_month_end = today.replace(day=1) - timedelta(days=1)
    lm_s, lm_e = last_month_end.replace(day=1).isoformat(), last_month_end.isoformat()
    period_totals = {
        "today": await _totals(today.isoformat(), today.isoformat()),
        "this_week": await _totals(wk_s.isoformat(), wk_e.isoformat()),
        "this_month": await _totals(m_start, m_end),
        "this_year": await _totals(yr_s.isoformat(), yr_e.isoformat()),
        "last_month": await _totals(lm_s, lm_e),
    }
    ents = await db.entries.find({"company_id": COMPANY, "date": {"$gte": m_start, "$lte": m_end},
                                  "status": {"$ne": "canceled"}}, {"_id": 0}).to_list(50000)
    amt = lambda a: round(sum(float(e.get("amount") or 0) for e in a), 2)
    sales = amt(ents)
    # by driver
    drv: Dict[str, dict] = {}
    for e in ents:
        d = drv.setdefault(e.get("driver_name") or "—", {"driver": e.get("driver_name") or "—", "revenue": 0.0, "calls": 0, "unturned_cash": 0.0})
        d["revenue"] += float(e.get("amount") or 0); d["calls"] += 1
        if e.get("payment_method") == "cash" and not e.get("turned_in"):
            d["unturned_cash"] += float(e.get("amount") or 0)
    for d in drv.values():
        d["revenue"] = round(d["revenue"], 2); d["unturned_cash"] = round(d["unturned_cash"], 2)
    # unpaid = unturned cash entries
    unpaid = [{"driver": e.get("driver_name"), "amount": float(e.get("amount") or 0), "date": e.get("date"),
               "ticket": e.get("ticket"), "phone": e.get("customer_phone")}
              for e in ents if e.get("payment_method") == "cash" and not e.get("turned_in")]
    # expenses this month by category
    exps = await db.expenses.find({"company_id": COMPANY, "date": {"$gte": m_start, "$lte": m_end}}, {"_id": 0}).to_list(20000)
    exp_by_cat: Dict[str, float] = {}
    exp_by_truck: Dict[str, float] = {}
    for x in exps:
        exp_by_cat[x.get("category", "other")] = round(exp_by_cat.get(x.get("category", "other"), 0) + float(x.get("amount") or 0), 2)
        if x.get("truck_id"):
            exp_by_truck[x["truck_id"]] = round(exp_by_truck.get(x["truck_id"], 0) + float(x.get("amount") or 0), 2)
    expenses_total = round(sum(exp_by_cat.values()), 2)
    # trucks with alerts + month costs
    trucks = await db.trucks.find({"company_id": COMPANY}, {"_id": 0}).to_list(1000)
    truck_ctx = []
    for t in trucks:
        truck_ctx.append({"name": t.get("name"), "mileage": t.get("mileage"), "assigned_driver": t.get("assigned_driver", ""),
                          "paid_off": t.get("paid_off", True), "monthly_payment": t.get("monthly_payment", 0),
                          "month_costs": exp_by_truck.get(t["id"], 0),
                          "alerts": [a["message"] for a in _truck_alerts(t)]})
    # driver balances (all-time outstanding)
    bal = await _balances()
    balances = [{"driver": b["driver_name"], "balance": b["balance"]} for b in bal if b["balance"] > 0]
    # storage
    storage = await db.storage.find({"company_id": COMPANY, "status": "stored"}, {"_id": 0}).to_list(2000)
    storage = [_storage_enrich(s) for s in storage]
    # fuel tank
    logs = await db.fuel_logs.find({"company_id": COMPANY}, {"_id": 0}).to_list(50000)
    src = await db.fuel_sources.find_one({"company_id": COMPANY, "kind": "tank"}, {"_id": 0})
    tank_level = 0.0
    if src:
        deliv = sum(float(l.get("gallons") or 0) for l in logs if l.get("kind") == "delivery" and l.get("source") == src["name"])
        pull = sum(float(l.get("gallons") or 0) for l in logs if l.get("kind") == "fill" and l.get("source") == src["name"])
        tank_level = max(0.0, round(deliv - pull, 1))
    return {
        "company": "West Town Towing", "today": today.isoformat(), "period": f"{m_start} to {m_end} (this month)",
        "period_totals": period_totals,
        "month_sales": sales, "month_calls": len(ents), "month_expenses_total": expenses_total,
        "month_net_profit": round(sales - expenses_total, 2),
        "expenses_by_category": exp_by_cat,
        "revenue_by_driver": sorted(drv.values(), key=lambda x: -x["revenue"]),
        "unpaid_invoices_unturned_cash": unpaid,
        "driver_outstanding_balances": balances,
        "trucks": truck_ctx,
        "vehicles_in_storage": [{"vehicle": s.get("vehicle"), "days": s.get("days_stored"), "fee": s.get("accrued_fee"), "lien": s.get("lien_status")} for s in storage],
        "diesel_tank_gallons": tank_level,
        "note": "Revenue is tracked per driver (not directly per truck). To estimate a truck's profit, use its assigned_driver revenue minus its month_costs (fuel/maintenance/expenses).",
    }


@api.post("/ai/ask")
async def ai_ask(body: AiAskIn, u: dict = Depends(require_owner)):
    import json as _json
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    key = os.environ.get("EMERGENT_LLM_KEY", "")
    if not key:
        raise HTTPException(500, "AI key not configured")
    ctx = await _ai_context()
    system = (
        "You are the operations assistant for West Town Towing, a towing company. "
        "Answer the owner's question using ONLY the JSON business data provided. "
        "Be concise and practical. Use dollar amounts and driver/truck names. "
        "period_totals has ready sales/calls/expenses/net_profit for today, this_week, this_month, this_year and last_month — use them for time-based questions. "
        "The detailed breakdowns (revenue_by_driver, unpaid, trucks, etc.) are for THIS MONTH. "
        "If the data can't answer the question, say so briefly and suggest what to track. "
        "Do not invent numbers.\n\nBUSINESS DATA (JSON):\n" + _json.dumps(ctx, default=str)
    )
    sid = body.session_id or new_id()
    chat = LlmChat(api_key=key, session_id=sid, system_message=system).with_model("anthropic", "claude-sonnet-4-6")
    try:
        answer = await chat.send_message(UserMessage(text=body.question.strip()))
    except Exception as e:
        logger.exception("AI ask failed")
        raise HTTPException(502, f"AI request failed: {e}")
    await db.ai_chats.insert_one({"id": new_id(), "company_id": COMPANY, "session_id": sid,
                                  "question": body.question, "answer": str(answer),
                                  "by": u["name"], "created_at": now_iso()})
    return {"answer": str(answer), "session_id": sid}


# ----------------------------- settings -----------------------------
DEFAULT_SETTINGS = {
    "id": "settings", "company_id": COMPANY, "company_name": "West Town Towing",
    "logo_base64": "", "accent_color": "#5FBB2F", "phone": "810-237-1100",
    "address": "3830 Corunna Rd, Flint, MI 48532",
    "sales_tax_pct": 0.06, "card_fee_pct": 0.04, "deadhead_rate": 3.5,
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

SEED_REMINDERS = [
    ("Customer Service", "Greet the customer professionally and introduce yourself & the company."),
    ("Customer Service", "Confirm the customer's name and vehicle info."),
    ("Customer Service", "Explain what you're doing before starting work."),
    ("Customer Service", "Be patient — never argue, yell, or use bad language."),
    ("Customer Service", "Treat every customer like a 5-star survey."),
    ("Customer Service", "Ask if they need anything else, then thank them for choosing us."),
    ("AAA Surveys", "Remind AAA customers about the survey — 5/5 service. Goal: keep our score above 90%."),
    ("Appearance", "Wear a clean company uniform and keep good hygiene."),
    ("Appearance", "No smoking smell, loud music, or inappropriate stickers — you represent the company."),
    ("Truck Cleanliness", "Clean truck inside & out, remove trash, keep the cab organized."),
    ("Truck Cleanliness", "Clean windows/mirrors, remove old paperwork, report damage immediately."),
    ("Pre-Shift Inspection", "Check fluids: engine oil, coolant, transmission, brake, washer."),
    ("Pre-Shift Inspection", "Check tire pressure, all lights, and emergency flashers."),
    ("Pre-Shift Inspection", "Test winch, straps/chains, wheel lifts, dolly wheels, safety gear."),
    ("Pre-Shift Inspection", "Walk around the truck and report any problems BEFORE taking it out."),
    ("Required Equipment", "Confirm: jumper cables, booster pack, tire inflator & plug kit, jack/tools."),
    ("Required Equipment", "Confirm: fuel can, lockout kit, straps, chains, cones, vest, flashlight, gloves, first aid, forms."),
    ("Safety", "Always wear a safety vest near traffic and use cones when needed."),
    ("Safety", "Secure vehicles correctly and double-check straps/chains before moving."),
    ("Safety", "Never rush a recovery — ask for help if the situation is unsafe."),
    ("Driving", "No speeding, aggressive driving, or phone use while moving."),
    ("Driving", "Slow down in rain/snow, watch for ice, avoid damaging property."),
    ("Weather", "Extra caution in snow/ice; clear equipment; increase following distance; communicate delays."),
    ("Dispatch Communication", "Keep status/GPS updated, respond quickly, give accurate ETAs."),
    ("Dispatch Communication", "Notify dispatch before leaving a scene; keep your phone charged."),
    ("Call Procedure", "Before leaving: confirm location, vehicle type, problem, special instructions."),
    ("Call Procedure", "At scene: verify vehicle, take photos, document damage, complete paperwork & signatures."),
    ("Call Procedure", "Before leaving scene: confirm vehicle secured, check surroundings, update dispatch."),
    ("Damage Prevention", "Photograph & document existing damage before loading; use correct equipment."),
    ("Money & Paperwork", "Collect payment when required, turn in cash immediately, keep all receipts."),
    ("Money & Paperwork", "No unauthorized discounts, no missing paperwork, no side jobs with company equipment."),
    ("Company Property", "No unauthorized passengers or personal use; protect tools; report theft/damage."),
    ("Facility", "Keep the lot & work areas clean, park trucks properly, follow shop rules."),
    ("Attitude", "Be professional, dependable, help teammates — every call represents the company."),
    ("End of Shift", "Fuel if needed, clean cab, remove trash, park correctly, submit paperwork, report issues."),
]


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
    if await db.reminders.count_documents({"company_id": COMPANY}) == 0:
        await db.reminders.insert_many([
            {"id": new_id(), "company_id": COMPANY, "category": cat, "text": txt,
             "active": True, "order": i, "created_at": now_iso()}
            for i, (cat, txt) in enumerate(SEED_REMINDERS)])
    if await db.fuel_sources.count_documents({"company_id": COMPANY}) == 0:
        await db.fuel_sources.insert_many([
            {"id": new_id(), "company_id": COMPANY, "name": "On-site Tank", "kind": "tank",
             "fuel_type": "diesel", "capacity": 1000, "address": "3830 Corunna Rd, Flint, MI 48532", "created_at": now_iso()},
            {"id": new_id(), "company_id": COMPANY, "name": "Amoco - N Ballenger", "kind": "station",
             "fuel_type": "gas", "capacity": 0, "address": "1102 N Ballenger Hwy, Flint, MI 48504", "created_at": now_iso()},
            {"id": new_id(), "company_id": COMPANY, "name": "Amoco - W Court St", "kind": "station",
             "fuel_type": "diesel", "capacity": 0, "address": "1324 W Court St, Flint, MI 48503", "created_at": now_iso()},
            {"id": new_id(), "company_id": COMPANY, "name": "Marathon - N Saginaw", "kind": "station",
             "fuel_type": "diesel", "capacity": 0, "address": "7022 N Saginaw St, Flint, MI 48505", "created_at": now_iso()},
        ])
    if not await db.settings.find_one({"id": "settings"}):
        await db.settings.insert_one(dict(DEFAULT_SETTINGS))
    logger.info("Westtown backend seeded/ready")


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"],
                   allow_methods=["*"], allow_headers=["*"])


@app.on_event("shutdown")
async def shutdown():
    client.close()
