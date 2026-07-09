from dotenv import load_dotenv
from pathlib import Path
import os

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, Depends
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from bson import ObjectId
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
from datetime import datetime, timezone, timedelta
import logging
import uuid
import bcrypt
import jwt
import secrets

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_ALGORITHM = "HS256"
DEFAULT_PROVIDERS = [
    "AAA over mileage", "Regular cash call", "Allstate", "Progressive",
    "Urgently", "Towbooks", "Safer Road Rescue", "QSR",
]
DEFAULT_SERVICES = [
    ("Towing", 65), ("Winch-out", 80), ("Tire Change", 50), ("Jump Start", 50),
    ("Air Delivery", 50), ("Fuel - Gasoline (1 gal)", 55), ("Fuel - Diesel (5 gal)", 175),
    ("Roadside Assistance", 50), ("Accident Tow (priority)", 150),
]
DEFAULT_EQUIPMENT = [
    "Jump Box", "Lockout Kit", "Jack", "Four-Way", "Uniforms",
    "Chains", "Straps", "Bridle",
]

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# ---------- Auth helpers ----------
def hash_pin(pin: str) -> str:
    return bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_pin(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def validate_pin(pin: str):
    if not (pin.isdigit() and len(pin) == 4):
        raise HTTPException(status_code=400, detail="PIN must be exactly 4 digits")


def pin_from_phone(phone: str) -> str:
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    return digits[-4:] if len(digits) >= 4 else ""


async def find_user_by_pin(pin: str) -> Optional[dict]:
    users = await db.users.find({"pin_hash": {"$exists": True}}).to_list(5000)
    for u in users:
        if u.get("pin_hash") and verify_pin(pin, u["pin_hash"]):
            return u
    return None


def get_jwt_secret() -> str:
    return os.environ["JWT_SECRET"]


def create_access_token(user_id: str) -> str:
    payload = {"sub": user_id,
               "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "access"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user["id"] = str(user["_id"])
        user.pop("_id", None)
        user.pop("pin_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


def set_auth_cookie(response: Response, token: str):
    response.set_cookie(key="access_token", value=token, httponly=True,
                        secure=False, samesite="lax", max_age=604800, path="/")


# ---------- Models ----------
class RegisterInput(BaseModel):
    name: str
    pin: str
    phone: Optional[str] = ""


class LoginInput(BaseModel):
    pin: str


class StaffCreate(BaseModel):
    name: str
    pin: Optional[str] = ""
    phone: Optional[str] = ""
    role: str = "dispatcher"


class StaffUpdate(BaseModel):
    name: Optional[str] = None
    pin: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    status: Optional[str] = None


class EntryCreate(BaseModel):
    date: str
    shift: str  # day | evening | night
    entry_type: str = "cash_call"  # cash_call | battery
    driver_name: str
    amount: float = 0.0
    customer_phone: Optional[str] = ""
    provider: Optional[str] = ""
    ticket: Optional[str] = ""
    service: Optional[str] = ""


class EntryUpdate(BaseModel):
    driver_name: Optional[str] = None
    amount: Optional[float] = None
    customer_phone: Optional[str] = None
    provider: Optional[str] = None
    ticket: Optional[str] = None
    service: Optional[str] = None
    entry_type: Optional[str] = None
    shift: Optional[str] = None
    payment_method: Optional[str] = None  # cash | card | check
    status: Optional[str] = None  # open | paid | canceled
    turned_in: Optional[bool] = None


class ProviderCreate(BaseModel):
    name: str


class ServiceCreate(BaseModel):
    name: str
    price: float = 0.0


class EquipmentCreate(BaseModel):
    name: str
    price: float = 0.0


class ChargeCreate(BaseModel):
    driver_name: str
    charge_type: str  # equipment | damage
    description: Optional[str] = ""
    amount: float = 0.0
    date: str


class ChargeUpdate(BaseModel):
    driver_name: Optional[str] = None
    charge_type: Optional[str] = None
    description: Optional[str] = None
    amount: Optional[float] = None
    status: Optional[str] = None  # open | settled


class PayoutCreate(BaseModel):
    payout_type: str  # loan | supplies | other
    recipient: Optional[str] = ""
    description: Optional[str] = ""
    amount: float = 0.0
    date: str
    shift: Optional[str] = ""


def clean_entry(doc: dict) -> dict:
    doc.pop("_id", None)
    return doc


# ---------- Auth routes ----------
@api_router.post("/auth/register")
async def register(input: RegisterInput):
    pin = input.pin.strip()
    validate_pin(pin)
    if not input.name.strip():
        raise HTTPException(status_code=400, detail="Name is required")
    if await find_user_by_pin(pin):
        raise HTTPException(status_code=400, detail="That PIN is already in use. Try different 4 digits.")
    doc = {"pin_hash": hash_pin(pin), "name": input.name.strip(),
           "phone": (input.phone or "").strip(), "role": "dispatcher",
           "status": "pending", "created_at": datetime.now(timezone.utc).isoformat()}
    await db.users.insert_one(doc)
    return {"pending": True,
            "message": "Account created. An owner must approve you before you can sign in."}


@api_router.post("/auth/login")
async def login(input: LoginInput, response: Response):
    pin = input.pin.strip()
    validate_pin(pin)
    user = await find_user_by_pin(pin)
    if not user:
        raise HTTPException(status_code=404, detail="PIN not recognized")
    if user.get("status") == "pending":
        raise HTTPException(status_code=403, detail="Your account is awaiting owner approval.")
    uid = str(user["_id"])
    token = create_access_token(uid)
    set_auth_cookie(response, token)
    return {"access_token": token,
            "user": {"id": uid, "name": user.get("name"), "role": user.get("role", "dispatcher")}}


async def require_owner(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Owner access required")
    return user


@api_router.get("/staff")
async def list_staff(user: dict = Depends(require_owner)):
    users = await db.users.find({}).sort("name", 1).to_list(500)
    return [{"id": str(u["_id"]), "name": u.get("name"), "role": u.get("role"),
             "phone": u.get("phone", ""), "status": u.get("status", "active")} for u in users]


@api_router.post("/staff")
async def create_staff(input: StaffCreate, user: dict = Depends(require_owner)):
    phone = (input.phone or "").strip()
    pin = (input.pin or "").strip() or pin_from_phone(phone)
    validate_pin(pin)
    if not input.name.strip():
        raise HTTPException(status_code=400, detail="Name is required")
    if await find_user_by_pin(pin):
        raise HTTPException(status_code=400, detail="That PIN is already in use.")
    role = input.role if input.role in ("owner", "dispatcher") else "dispatcher"
    doc = {"pin_hash": hash_pin(pin), "name": input.name.strip(), "phone": phone, "role": role,
           "status": "active", "created_at": datetime.now(timezone.utc).isoformat()}
    result = await db.users.insert_one(doc)
    return {"id": str(result.inserted_id), "name": input.name.strip(), "phone": phone,
            "role": role, "status": "active"}


async def _build_staff_updates(input: StaffUpdate, staff_id: str) -> dict:
    updates: dict = {}
    if input.name is not None and input.name.strip():
        updates["name"] = input.name.strip()
    if input.phone is not None:
        updates["phone"] = input.phone.strip()
    if input.role in ("owner", "dispatcher"):
        updates["role"] = input.role
    if input.status in ("active", "pending"):
        updates["status"] = input.status
    if input.pin:
        validate_pin(input.pin.strip())
        existing = await find_user_by_pin(input.pin.strip())
        if existing and str(existing["_id"]) != staff_id:
            raise HTTPException(status_code=400, detail="That PIN is already in use.")
        updates["pin_hash"] = hash_pin(input.pin.strip())
    return updates


async def _guard_last_owner(staff_id: str, updates: dict) -> None:
    if updates.get("role") != "dispatcher":
        return
    target = await db.users.find_one({"_id": ObjectId(staff_id)})
    owner_count = await db.users.count_documents({"role": "owner"})
    if target and target.get("role") == "owner" and owner_count <= 1:
        raise HTTPException(status_code=400, detail="You must keep at least one owner.")


@api_router.patch("/staff/{staff_id}")
async def update_staff(staff_id: str, input: StaffUpdate, user: dict = Depends(require_owner)) -> dict:
    updates = await _build_staff_updates(input, staff_id)
    await _guard_last_owner(staff_id, updates)
    if updates:
        await db.users.update_one({"_id": ObjectId(staff_id)}, {"$set": updates})
    u = await db.users.find_one({"_id": ObjectId(staff_id)})
    return {"id": str(u["_id"]), "name": u.get("name"), "role": u.get("role"),
            "phone": u.get("phone", ""), "status": u.get("status", "active")}


@api_router.delete("/staff/{staff_id}")
async def delete_staff(staff_id: str, user: dict = Depends(require_owner)):
    if user["id"] == staff_id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account.")
    await db.users.delete_one({"_id": ObjectId(staff_id)})
    return {"ok": True}


@api_router.post("/auth/logout")
async def logout(response: Response, user: dict = Depends(get_current_user)):
    response.delete_cookie("access_token", path="/")
    return {"ok": True}


@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user


# ---------- Provider routes ----------
@api_router.get("/providers")
async def list_providers(user: dict = Depends(get_current_user)):
    items = await db.providers.find({}, {"_id": 0}).sort("name", 1).to_list(500)
    return items


@api_router.post("/providers")
async def add_provider(input: ProviderCreate, user: dict = Depends(get_current_user)):
    name = input.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name required")
    existing = await db.providers.find_one({"name": name})
    if existing:
        return clean_entry(existing)
    doc = {"id": str(uuid.uuid4()), "name": name}
    await db.providers.insert_one(dict(doc))
    return doc


@api_router.delete("/providers/{provider_id}")
async def delete_provider(provider_id: str, user: dict = Depends(get_current_user)):
    await db.providers.delete_one({"id": provider_id})
    return {"ok": True}


# ---------- Service routes ----------
@api_router.get("/services")
async def list_services(user: dict = Depends(get_current_user)):
    items = await db.services.find({}, {"_id": 0}).sort("name", 1).to_list(500)
    return items


@api_router.post("/services")
async def add_service(input: ServiceCreate, user: dict = Depends(get_current_user)):
    name = input.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name required")
    existing = await db.services.find_one({"name": name})
    if existing:
        await db.services.update_one({"name": name}, {"$set": {"price": float(input.price or 0)}})
        return {"id": existing.get("id"), "name": name, "price": float(input.price or 0)}
    doc = {"id": str(uuid.uuid4()), "name": name, "price": float(input.price or 0)}
    await db.services.insert_one(dict(doc))
    return doc


@api_router.delete("/services/{service_id}")
async def delete_service(service_id: str, user: dict = Depends(get_current_user)):
    await db.services.delete_one({"id": service_id})
    return {"ok": True}


# ---------- Equipment routes (items dispatch can charge drivers for) ----------
@api_router.get("/equipment")
async def list_equipment(user: dict = Depends(get_current_user)):
    items = await db.equipment.find({}, {"_id": 0}).sort("name", 1).to_list(500)
    return items


@api_router.post("/equipment")
async def add_equipment(input: EquipmentCreate, user: dict = Depends(get_current_user)):
    name = input.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name required")
    existing = await db.equipment.find_one({"name": name})
    if existing:
        await db.equipment.update_one({"name": name}, {"$set": {"price": float(input.price or 0)}})
        return {"id": existing.get("id"), "name": name, "price": float(input.price or 0)}
    doc = {"id": str(uuid.uuid4()), "name": name, "price": float(input.price or 0)}
    await db.equipment.insert_one(dict(doc))
    return doc


@api_router.delete("/equipment/{equipment_id}")
async def delete_equipment(equipment_id: str, user: dict = Depends(get_current_user)):
    await db.equipment.delete_one({"id": equipment_id})
    return {"ok": True}


# ---------- Driver charges (equipment purchases + damages owed) ----------
@api_router.get("/charges")
async def list_charges(status: Optional[str] = None, driver: Optional[str] = None,
                       date_from: Optional[str] = None, date_to: Optional[str] = None,
                       user: dict = Depends(get_current_user)):
    query = {}
    if status:
        query["status"] = status
    if driver:
        query["driver_name"] = driver
    if date_from or date_to:
        query["date"] = {}
        if date_from:
            query["date"]["$gte"] = date_from
        if date_to:
            query["date"]["$lte"] = date_to
    items = await db.charges.find(query, {"_id": 0}).sort("date", -1).to_list(3000)
    return items


@api_router.post("/charges")
async def create_charge(input: ChargeCreate, user: dict = Depends(get_current_user)):
    if input.charge_type not in ("equipment", "damage", "adjustment", "payment"):
        raise HTTPException(status_code=400, detail="Invalid charge_type")
    if not input.driver_name.strip():
        raise HTTPException(status_code=400, detail="Driver name required")
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": str(uuid.uuid4()),
        "driver_name": input.driver_name.strip(),
        "charge_type": input.charge_type,
        "description": (input.description or "").strip(),
        "amount": float(input.amount or 0),
        "date": input.date,
        "status": "open",
        "created_by": user.get("name"),
        "created_at": now,
        "settled_at": None,
    }
    await db.charges.insert_one(dict(doc))
    return doc


@api_router.patch("/charges/{charge_id}")
async def update_charge(charge_id: str, input: ChargeUpdate, user: dict = Depends(get_current_user)):
    charge = await db.charges.find_one({"id": charge_id})
    if not charge:
        raise HTTPException(status_code=404, detail="Charge not found")
    updates = {k: v for k, v in input.model_dump().items() if v is not None}
    if "driver_name" in updates:
        updates["driver_name"] = updates["driver_name"].strip()
    if updates.get("status") == "settled":
        updates["settled_at"] = datetime.now(timezone.utc).isoformat()
    if updates.get("status") == "open":
        updates["settled_at"] = None
    await db.charges.update_one({"id": charge_id}, {"$set": updates})
    return await db.charges.find_one({"id": charge_id}, {"_id": 0})


@api_router.delete("/charges/{charge_id}")
async def delete_charge(charge_id: str, user: dict = Depends(get_current_user)):
    await db.charges.delete_one({"id": charge_id})
    return {"ok": True}


@api_router.post("/charges/settle")
async def settle_charges(driver: str, date_from: Optional[str] = None, date_to: Optional[str] = None,
                         user: dict = Depends(get_current_user)):
    query = {"driver_name": driver, "status": "open"}
    if date_from or date_to:
        query["date"] = {}
        if date_from:
            query["date"]["$gte"] = date_from
        if date_to:
            query["date"]["$lte"] = date_to
    res = await db.charges.update_many(
        query, {"$set": {"status": "settled", "settled_at": datetime.now(timezone.utc).isoformat()}})
    return {"settled": res.modified_count}


# ---------- Payday report ----------
def _new_payday_row(name: str) -> dict:
    return {
        "driver_name": name, "total_sales": 0.0, "cash_collected": 0.0,
        "card_total": 0.0, "check_total": 0.0, "owed": 0.0, "turned_in": 0.0,
        "battery_sales": 0.0, "equipment": 0.0, "damages": 0.0, "net_owed": 0.0,
    }


def _add_payday_entry(d: dict, e: dict) -> None:
    amt = float(e.get("amount") or 0)
    d["total_sales"] += amt
    if e.get("entry_type") == "battery":
        d["battery_sales"] += amt
    pm = e.get("payment_method")
    if pm == "cash":
        d["cash_collected"] += amt
        d["turned_in" if e.get("turned_in") else "owed"] += amt
    elif pm == "card":
        d["card_total"] += amt
    elif pm == "check":
        d["check_total"] += amt


def _add_payday_charge(d: dict, c: dict) -> None:
    amt = float(c.get("amount") or 0)
    if c.get("charge_type") == "equipment":
        d["equipment"] += amt
    elif c.get("charge_type") == "damage":
        d["damages"] += amt


def _finalize_payday_row(d: dict) -> None:
    d["net_owed"] = round(d["owed"] + d["equipment"] + d["damages"], 2)
    for k in ("total_sales", "cash_collected", "card_total", "check_total",
              "owed", "turned_in", "battery_sales", "equipment", "damages"):
        d[k] = round(d[k], 2)


def _aggregate_payday(entries: list, charges: list) -> dict:
    drivers: dict = {}

    def row(name: str) -> dict:
        return drivers.setdefault(name, _new_payday_row(name))

    for e in entries:
        if e.get("status") == "canceled":
            continue
        _add_payday_entry(row(e.get("driver_name") or "Unknown"), e)
    for c in charges:
        _add_payday_charge(row(c.get("driver_name") or "Unknown"), c)
    for d in drivers.values():
        _finalize_payday_row(d)
    return drivers


@api_router.get("/payday")
async def payday(date_from: str, date_to: str, user: dict = Depends(require_owner)) -> dict:
    ent_q = {"date": {"$gte": date_from, "$lte": date_to}}
    entries = await db.entries.find(ent_q, {"_id": 0}).to_list(10000)
    chg_q = {"date": {"$gte": date_from, "$lte": date_to}, "status": "open"}
    charges = await db.charges.find(chg_q, {"_id": 0}).to_list(10000)

    drivers = _aggregate_payday(entries, charges)
    rows = sorted(drivers.values(), key=lambda x: x["net_owed"], reverse=True)
    totals = {
        k: round(sum(d[k] for d in rows), 2)
        for k in ("owed", "turned_in", "equipment", "damages", "net_owed", "total_sales")
    }
    return {"from": date_from, "to": date_to, "rows": rows, "totals": totals}


# ---------- Owner-only running driver balances (the Friday bill) ----------
def _new_balance_row(name: str) -> dict:
    return {"driver_name": name, "charges": 0.0, "payments": 0.0, "balance": 0.0, "ledger": []}


def _add_balance_charge(d: dict, c: dict) -> None:
    amt = float(c.get("amount") or 0)
    if c.get("charge_type") == "payment":
        d["payments"] += amt
    else:
        d["charges"] += amt
    d["ledger"].append(c)


def _add_balance_loan(d: dict, p: dict) -> None:
    amt = float(p.get("amount") or 0)
    d["charges"] += amt
    d["ledger"].append({
        "charge_type": "loan",
        "description": p.get("description") or "Cash loan",
        "amount": amt, "date": p.get("date"), "status": "open",
    })


async def _driver_balances() -> dict:
    charges = await db.charges.find({}, {"_id": 0}).sort("date", -1).to_list(50000)
    drivers: dict = {}

    def drow(name: str) -> dict:
        return drivers.setdefault(name, _new_balance_row(name))

    for c in charges:
        _add_balance_charge(drow(c.get("driver_name") or "Unknown"), c)

    # Employee cash loans (payouts) add to what the driver owes.
    loans = await db.payouts.find({"payout_type": "loan"}, {"_id": 0}).to_list(50000)
    for p in loans:
        name = (p.get("recipient") or "").strip() or "Unknown"
        _add_balance_loan(drow(name), p)

    for d in drivers.values():
        d["balance"] = round(d["charges"] - d["payments"], 2)
        d["charges"] = round(d["charges"], 2)
        d["payments"] = round(d["payments"], 2)
        d["ledger"].sort(key=lambda x: x.get("date") or "", reverse=True)
    return drivers


async def _driver_sales():
    pipeline = [
        {"$match": {"status": {"$ne": "canceled"}}},
        {"$group": {
            "_id": "$driver_name",
            "total_sales": {"$sum": "$amount"},
            "calls": {"$sum": 1},
            "open_owed": {"$sum": {"$cond": [
                {"$and": [
                    {"$eq": ["$payment_method", "cash"]},
                    {"$eq": ["$turned_in", False]},
                    {"$eq": ["$status", "paid"]},
                ]}, "$amount", 0]}},
        }},
    ]
    out = {}
    async for row in db.entries.aggregate(pipeline):
        out[row["_id"] or "Unknown"] = {
            "total_sales": round(row.get("total_sales", 0), 2),
            "calls": row.get("calls", 0),
            "open_owed": round(row.get("open_owed", 0), 2),
        }
    return out


@api_router.get("/balances")
async def balances(user: dict = Depends(require_owner)):
    drivers = await _driver_balances()
    rows = sorted(drivers.values(), key=lambda x: x["balance"], reverse=True)
    return {"rows": rows, "total_outstanding": round(sum(d["balance"] for d in rows), 2)}


# ---------- Owner-only employee directory & profiles ----------
@api_router.get("/employees")
async def employees(user: dict = Depends(require_owner)):
    users = await db.users.find({}).sort("name", 1).to_list(500)
    balances_map = await _driver_balances()
    sales_map = await _driver_sales()
    out = []
    for u in users:
        name = u.get("name") or ""
        bal = balances_map.get(name, {})
        sales = sales_map.get(name, {})
        out.append({
            "id": str(u["_id"]),
            "name": name,
            "phone": u.get("phone", ""),
            "role": u.get("role", "dispatcher"),
            "status": u.get("status", "active"),
            "balance": bal.get("balance", 0.0),
            "total_sales": sales.get("total_sales", 0.0),
            "calls": sales.get("calls", 0),
            "open_owed": sales.get("open_owed", 0.0),
        })
    return out


@api_router.get("/employees/profile")
async def employee_profile(name: str, user: dict = Depends(require_owner)):
    u = await db.users.find_one({"name": name})
    balances_map = await _driver_balances()
    sales_map = await _driver_sales()
    bal = balances_map.get(name, {"charges": 0.0, "payments": 0.0, "balance": 0.0, "ledger": []})
    sales = sales_map.get(name, {"total_sales": 0.0, "calls": 0, "open_owed": 0.0})
    entries = await db.entries.find({"driver_name": name}, {"_id": 0}).sort("date", -1).to_list(200)
    return {
        "name": name,
        "phone": (u or {}).get("phone", ""),
        "role": (u or {}).get("role", ""),
        "status": (u or {}).get("status", ""),
        "balance": bal.get("balance", 0.0),
        "charges": bal.get("charges", 0.0),
        "payments": bal.get("payments", 0.0),
        "ledger": bal.get("ledger", []),
        "stats": sales,
        "entries": entries,
    }


# ---------- Cash payouts from the drawer ----------
@api_router.get("/driver-names")
async def driver_names(user: dict = Depends(get_current_user)):
    names = set(await db.entries.distinct("driver_name"))
    names |= set(await db.charges.distinct("driver_name"))
    return sorted(n for n in names if n)


@api_router.get("/payouts")
async def list_payouts(date: str, shift: Optional[str] = None, user: dict = Depends(get_current_user)):
    query = {"date": date}
    if shift and shift != "all":
        query["shift"] = shift
    return await db.payouts.find(query, {"_id": 0}).sort("created_at", -1).to_list(2000)


@api_router.post("/payouts")
async def create_payout(input: PayoutCreate, user: dict = Depends(get_current_user)):
    if input.payout_type not in ("loan", "supplies", "other"):
        raise HTTPException(status_code=400, detail="Invalid payout_type")
    if not (float(input.amount or 0) > 0):
        raise HTTPException(status_code=400, detail="Amount required")
    if input.payout_type == "loan" and not (input.recipient or "").strip():
        raise HTTPException(status_code=400, detail="Loans need the employee name")
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": str(uuid.uuid4()),
        "payout_type": input.payout_type,
        "recipient": (input.recipient or "").strip(),
        "description": (input.description or "").strip(),
        "amount": float(input.amount),
        "date": input.date,
        "shift": input.shift or "",
        "created_by": user.get("name"),
        "created_at": now,
    }
    await db.payouts.insert_one(dict(doc))
    return doc


@api_router.delete("/payouts/{payout_id}")
async def delete_payout(payout_id: str, user: dict = Depends(get_current_user)):
    await db.payouts.delete_one({"id": payout_id})
    return {"ok": True}


# ---------- Entry routes ----------
@api_router.get("/entries")
async def list_entries(date: str, shift: Optional[str] = None, user: dict = Depends(get_current_user)):
    query = {"date": date}
    if shift and shift != "all":
        query["shift"] = shift
    items = await db.entries.find(query, {"_id": 0}).sort("created_at", 1).to_list(2000)
    return items


@api_router.post("/entries")
async def create_entry(input: EntryCreate, user: dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": str(uuid.uuid4()),
        "date": input.date,
        "shift": input.shift,
        "entry_type": input.entry_type,
        "driver_name": input.driver_name.strip(),
        "amount": float(input.amount or 0),
        "customer_phone": (input.customer_phone or "").strip(),
        "provider": (input.provider or "").strip(),
        "ticket": (input.ticket or "").strip(),
        "service": (input.service or "").strip(),
        "payment_method": None,
        "status": "open",
        "turned_in": False,
        "created_by": user.get("name"),
        "created_at": now,
        "updated_at": now,
    }
    await db.entries.insert_one(dict(doc))
    return doc


@api_router.patch("/entries/{entry_id}")
async def update_entry(entry_id: str, input: EntryUpdate, user: dict = Depends(get_current_user)):
    entry = await db.entries.find_one({"id": entry_id})
    if not entry:
        raise HTTPException(status_code=404, detail="Entry not found")
    updates = {k: v for k, v in input.model_dump().items() if v is not None}

    if "payment_method" in updates:
        updates["status"] = "paid"
        if updates["payment_method"] != "cash":
            updates["turned_in"] = False
    if updates.get("status") == "canceled":
        updates["payment_method"] = None
        updates["turned_in"] = False
    if updates.get("status") == "open":
        updates["payment_method"] = None
        updates["turned_in"] = False
    if "driver_name" in updates:
        updates["driver_name"] = updates["driver_name"].strip()

    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.entries.update_one({"id": entry_id}, {"$set": updates})
    updated = await db.entries.find_one({"id": entry_id}, {"_id": 0})
    return updated


@api_router.delete("/entries/{entry_id}")
async def delete_entry(entry_id: str, user: dict = Depends(get_current_user)):
    await db.entries.delete_one({"id": entry_id})
    return {"ok": True}


# ---------- Summary ----------
CARD_FEE_RATE = 0.04


def _new_summary_totals() -> dict:
    return {
        "total_sales": 0.0, "cash_total": 0.0, "card_total": 0.0, "check_total": 0.0,
        "card_fee_total": 0.0, "card_charged_total": 0.0,
        "battery_total": 0.0, "cash_call_total": 0.0,
        "unmarked_count": 0, "canceled_count": 0, "owed_total": 0.0, "turned_in_total": 0.0,
    }


def _add_summary_entry(totals: dict, drivers: dict, providers: dict, e: dict) -> None:
    amt = float(e.get("amount") or 0)
    status = e.get("status")
    pm = e.get("payment_method")
    drv = e.get("driver_name") or "Unknown"
    d = drivers.setdefault(drv, {"driver_name": drv, "sales": 0.0, "owes": 0.0,
                                 "turned_in": 0.0, "battery": 0.0})

    if status == "open":
        totals["unmarked_count"] += 1
    if status == "canceled":
        totals["canceled_count"] += 1
        return

    totals["total_sales"] += amt
    d["sales"] += amt
    if e.get("entry_type") == "battery":
        totals["battery_total"] += amt
        d["battery"] += amt
    else:
        totals["cash_call_total"] += amt
        prov = e.get("provider") or "Other"
        providers[prov] = providers.get(prov, 0.0) + amt

    if pm == "cash":
        totals["cash_total"] += amt
        if e.get("turned_in"):
            totals["turned_in_total"] += amt
            d["turned_in"] += amt
        else:
            totals["owed_total"] += amt
            d["owes"] += amt
    elif pm == "card":
        totals["card_total"] += amt
        totals["card_fee_total"] += round(amt * CARD_FEE_RATE, 2)
    elif pm == "check":
        totals["check_total"] += amt


@api_router.get("/summary")
async def summary(date: str, shift: Optional[str] = None, user: dict = Depends(get_current_user)) -> dict:
    query = {"date": date}
    if shift and shift != "all":
        query["shift"] = shift
    entries = await db.entries.find(query, {"_id": 0}).to_list(5000)

    totals = _new_summary_totals()
    drivers: dict = {}
    providers: dict = {}

    for e in entries:
        _add_summary_entry(totals, drivers, providers, e)

    totals["card_charged_total"] = round(totals["card_total"] + totals["card_fee_total"], 2)
    driver_list = sorted(drivers.values(), key=lambda x: x["owes"], reverse=True)
    provider_list = [{"provider": k, "total": v} for k, v in
                     sorted(providers.items(), key=lambda x: x[1], reverse=True)]
    return {"totals": totals, "drivers": driver_list, "providers": provider_list}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    # Legacy email-based unique index breaks PIN users (all email=null); drop it.
    try:
        await db.users.drop_index("email_1")
    except Exception:
        pass
    # Remove any legacy email/password users (pre PIN migration).
    await db.users.delete_many({"pin_hash": {"$exists": False}})

    await db.entries.create_index([("date", 1), ("shift", 1)])
    await db.providers.create_index("name", unique=True)

    owners = [("9298", "Owner 1"), ("2626", "Owner 2")]
    # Migrate: every existing user gets a status (default active so current staff aren't locked out).
    await db.users.update_many({"status": {"$exists": False}}, {"$set": {"status": "active"}})
    # Remove superseded default owner PINs (9409/3110) if still in default state.
    for old_pin in ("9409", "3110"):
        ou = await find_user_by_pin(old_pin)
        if ou and ou.get("name") in ("Owner 1", "Owner 2"):
            await db.users.delete_one({"_id": ou["_id"]})
    for pin, name in owners:
        existing = await find_user_by_pin(pin)
        if not existing:
            await db.users.insert_one({
                "pin_hash": hash_pin(pin), "name": name, "role": "owner",
                "status": "active", "created_at": datetime.now(timezone.utc).isoformat()})
        elif existing.get("role") != "owner" or existing.get("status") != "active":
            await db.users.update_one({"_id": existing["_id"]},
                                      {"$set": {"role": "owner", "status": "active"}})

    if await db.providers.count_documents({}) == 0:
        await db.providers.insert_many(
            [{"id": str(uuid.uuid4()), "name": n} for n in DEFAULT_PROVIDERS])

    if await db.services.count_documents({}) == 0:
        await db.services.insert_many(
            [{"id": str(uuid.uuid4()), "name": n, "price": float(p)} for n, p in DEFAULT_SERVICES])

    if await db.equipment.count_documents({}) == 0:
        await db.equipment.insert_many(
            [{"id": str(uuid.uuid4()), "name": n, "price": 0.0} for n in DEFAULT_EQUIPMENT])


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
