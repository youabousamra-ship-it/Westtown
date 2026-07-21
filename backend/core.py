from fastapi import Depends, HTTPException, status, Query
from fastapi.security import OAuth2PasswordBearer
from dotenv import load_dotenv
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

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("westtown")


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


class LoginIn(BaseModel):
    pin: str


class RegisterIn(BaseModel):
    name: str = ""
    first_name: str = ""
    last_name: str = ""
    email: str = ""
    phone: str = ""
    address: str = ""
    agreed: bool = False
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
    card_fee: bool = True
    service: str = ""
    provider: str = ""
    customer_phone: str = ""
    customer_name: str = ""
    customer_email: str = ""
    sms_opt_in: bool = False
    email_opt_in: bool = False
    ticket: str = ""
    entry_type: str = "cash_call"
    date: str
    shift: str = "day"
    battery_group: str = ""


class EntryPatch(BaseModel):
    payment_method: Optional[str] = None
    status: Optional[str] = None
    turned_in: Optional[bool] = None
    amount: Optional[float] = None
    card_fee: Optional[bool] = None
    driver_name: Optional[str] = None
    service: Optional[str] = None
    reassign_reason: Optional[str] = None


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


class BatteryGroupIn(BaseModel):
    name: str


class StaffIn(BaseModel):
    name: str
    phone: str = ""
    pin: str
    role: str = "dispatcher"


class StaffPatch(BaseModel):
    status: Optional[str] = None
    name: Optional[str] = None
    role: Optional[str] = None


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
    fuel_type: str = "diesel"          # diesel | gas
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
    last_oil_date: str = ""
    last_grease_date: str = ""
    last_filter_date: str = ""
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


def entry_public(e: dict) -> dict:
    return {k: e.get(k) for k in (
        "id", "date", "shift", "entry_type", "driver_name", "amount", "customer_phone",
        "customer_name", "customer_email", "sms_opt_in", "email_opt_in",
        "provider", "ticket", "service", "payment_method", "status", "turned_in",
        "base_amount", "extra_equipment", "second_truck", "tire_plug", "deadhead_miles",
        "deadhead_amount", "tax_applied", "tax_amount", "card_fee", "reassignments",
        "battery_group", "voided_by", "voided_at", "void_reason")}


CHARGE_TYPES = ("equipment", "damage", "adjustment", "loan")


class SecurityEventIn(BaseModel):
    event_type: str
    detail: str = ""
    severity: str = "warning"   # info | warning | critical


# Business hours used for the "after-hours access" security flag (local time, 24h).
BUSINESS_HOUR_START = 5
BUSINESS_HOUR_END = 23

# Thresholds for rapid data-change detection.
RAPID_DELETE_WINDOW_MIN = 10
RAPID_DELETE_THRESHOLD = 5
FAILED_LOGIN_WINDOW_MIN = 15
FAILED_LOGIN_THRESHOLD = 5

SEVERITY_RANK = {"info": 0, "warning": 1, "critical": 2}


async def log_security_event(actor_name: str, actor_id: str, event_type: str,
                             detail: str = "", severity: str = "warning") -> dict:
    """Persist a security/audit event that owners can review."""
    doc = {
        "id": new_id(), "company_id": COMPANY,
        "actor_name": actor_name or "Unknown", "actor_id": actor_id or "",
        "event_type": event_type, "detail": detail,
        "severity": severity if severity in SEVERITY_RANK else "warning",
        "resolved": False, "created_at": now_iso(),
    }
    await db.security_events.insert_one(doc)
    return clean(doc)


async def flag_rapid_actions(u: dict, action: str) -> None:
    """Detect a burst of destructive/edit actions by one user and flag it."""
    since = (datetime.now(timezone.utc) - timedelta(minutes=RAPID_DELETE_WINDOW_MIN)).isoformat()
    n = await db.audit_actions.count_documents(
        {"company_id": COMPANY, "actor_id": u.get("id"), "action": action, "created_at": {"$gte": since}}
    )
    await db.audit_actions.insert_one({
        "id": new_id(), "company_id": COMPANY, "actor_id": u.get("id"),
        "actor_name": u.get("name"), "action": action, "created_at": now_iso(),
    })
    if n + 1 >= RAPID_DELETE_THRESHOLD:
        recent = await db.security_events.find_one({
            "company_id": COMPANY, "actor_id": u.get("id"),
            "event_type": "rapid_data_changes",
            "created_at": {"$gte": since},
        })
        if not recent:
            await log_security_event(
                u.get("name"), u.get("id"), "rapid_data_changes",
                f"{n + 1}+ '{action}' actions in {RAPID_DELETE_WINDOW_MIN} min", "critical",
            )


async def _balances():
    rows = await db.charges.find({"company_id": COMPANY},
                                 {"_id": 0, "id": 1, "driver_name": 1, "charge_type": 1,
                                  "amount": 1, "date": 1, "description": 1}).to_list(10000)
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


async def _employee_stats(name: str):
    ents = await db.entries.find({"company_id": COMPANY, "driver_name": name}, {"_id": 0}).to_list(20000)
    active = [e for e in ents if e.get("status") != "canceled"]
    sales = sum(float(e.get("amount") or 0) for e in active)
    owed = sum(float(e.get("amount") or 0) for e in active
               if e.get("payment_method") == "cash" and not e.get("turned_in"))
    return {"total_sales": round(sales, 2), "calls": len(active), "open_owed": round(owed, 2)}, ents


async def _driver_balance(name: str):
    rows = await db.charges.find({"company_id": COMPANY, "driver_name": name},
                                 {"_id": 0, "id": 1, "driver_name": 1, "charge_type": 1,
                                  "amount": 1, "date": 1, "description": 1}).to_list(5000)
    bal = sum((float(c.get("amount") or 0) if c["charge_type"] != "payment" else -float(c.get("amount") or 0))
              for c in rows)
    ledger = sorted([{"id": c["id"], "date": c.get("date"), "charge_type": c["charge_type"],
                     "description": c.get("description", ""), "amount": float(c.get("amount") or 0)} for c in rows],
                    key=lambda x: x.get("date") or "")
    return round(bal, 2), ledger


def _hours(pin: dict) -> float:
    if not pin.get("clock_out"):
        return 0.0
    a = datetime.fromisoformat(pin["clock_in"]); b = datetime.fromisoformat(pin["clock_out"])
    return round((b - a).total_seconds() / 3600, 2)


WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


class OverrideIn(BaseModel):
    date: str
    employee_id: str
    shift: str = ""
    off: bool = False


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
    # Monthly maintenance (oil / grease / filters) — due if never done or 30+ days ago.
    for fld, label in [("last_oil_date", "Oil change"), ("last_grease_date", "Grease"),
                       ("last_filter_date", "Filters")]:
        val = t.get(fld, "")
        if not val:
            alerts.append({"kind": fld, "level": "soon", "message": f"{label} — log monthly service"})
            continue
        dsince = _days_until(val)
        if dsince is not None and dsince <= -30:
            alerts.append({"kind": fld, "level": "due", "message": f"{label} overdue ({-dsince}d since last)"})
    return alerts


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


class ExpenseIn(BaseModel):
    category: str = "other"          # fuel, parts, repair, insurance, supplies, other
    description: str = ""
    amount: float = 0
    date: str
    truck_id: str = ""
    invoice_base64: str = ""


class AaaRevenueIn(BaseModel):
    week: str                          # week-start date YYYY-MM-DD
    amount: float = 0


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


class ReminderIn(BaseModel):
    category: str = "General"
    text: str
    active: bool = True


class ReminderPatch(BaseModel):
    text: Optional[str] = None
    category: Optional[str] = None
    active: Optional[bool] = None


class ScoreIn(BaseModel):
    driver_name: str
    date: str = ""                    # week/period the score applies to
    aaa_survey_score: float = 0       # % 0-100
    response_time_min: float = 0
    on_time_pct: float = 0
    damage_claims: int = 0
    cleanliness_score: float = 0      # 0-100
    notes: str = ""


class SurveyIn(BaseModel):
    driver_name: str
    good: int = 0
    bad: int = 0
    mode: str = "add"                 # add | set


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
    sms_opt_in: bool = False
    email_opt_in: bool = False
    vehicles: List[str] = []


async def _customer_history(phone: str):
    d = _digits(phone)
    if not d:
        return [], {"calls": 0, "total_spent": 0.0, "last_call": ""}
    ents = await db.entries.find(
        {"company_id": COMPANY, "status": {"$ne": "canceled"}, "customer_phone": {"$nin": ["", None]}},
        {"_id": 0}).to_list(50000)
    matched = [e for e in ents if _digits(e.get("customer_phone", "")) and _digits(e.get("customer_phone", "")) == d]
    matched.sort(key=lambda x: x.get("date") or "", reverse=True)
    total = round(sum(float(e.get("amount") or 0) for e in matched), 2)
    last = matched[0]["date"] if matched else ""
    return [entry_public(e) for e in matched], {"calls": len(matched), "total_spent": total, "last_call": last}


class AiAskIn(BaseModel):
    question: str
    session_id: Optional[str] = None


async def _ai_context() -> dict:
    today = datetime.now(timezone.utc).date()
    m_start = today.replace(day=1).isoformat()
    m_end = today.isoformat()

    async def _totals(sf: str, ef: str) -> dict:
        agg = await db.entries.aggregate([
            {"$match": {"company_id": COMPANY, "date": {"$gte": sf, "$lte": ef}, "status": {"$ne": "canceled"}}},
            {"$group": {"_id": None, "sales": {"$sum": "$amount"}, "calls": {"$sum": 1}}},
        ]).to_list(1)
        xagg = await db.expenses.aggregate([
            {"$match": {"company_id": COMPANY, "date": {"$gte": sf, "$lte": ef}}},
            {"$group": {"_id": None, "exp": {"$sum": "$amount"}}},
        ]).to_list(1)
        sales = round(float(agg[0]["sales"]) if agg else 0.0, 2)
        calls = int(agg[0]["calls"]) if agg else 0
        exp = round(float(xagg[0]["exp"]) if xagg else 0.0, 2)
        return {"from": sf, "to": ef, "sales": sales, "calls": calls,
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
                                  "status": {"$ne": "canceled"}},
                                 {"_id": 0, "driver_name": 1, "amount": 1, "payment_method": 1,
                                  "turned_in": 1, "date": 1, "ticket": 1, "customer_phone": 1}).to_list(50000)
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
    exps = await db.expenses.find({"company_id": COMPANY, "date": {"$gte": m_start, "$lte": m_end}},
                                  {"_id": 0, "category": 1, "amount": 1, "truck_id": 1}).to_list(20000)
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
    logs = await db.fuel_logs.find({"company_id": COMPANY},
                                   {"_id": 0, "gallons": 1, "kind": 1, "source": 1}).to_list(50000)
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


DEFAULT_SETTINGS = {
    "id": "settings", "company_id": COMPANY, "company_name": "West Town Towing",
    "logo_base64": "", "accent_color": "#5FBB2F", "phone": "810-237-1100",
    "address": "3830 Corunna Rd, Flint, MI 48532",
    "sales_tax_pct": 0.06, "card_fee_pct": 0.04, "deadhead_rate": 3.5,
}


SEED_OWNERS = [("Owner 1", "9298"), ("Owner 2", "2626")]


SEED_PROVIDERS = ["AAA", "Geico", "Agero", "Honk", "Urgently", "Police", "Private"]


SEED_SERVICES = [("Towing", 75), ("Winch Out", 150), ("Jump Start", 45), ("Lockout", 45),
                 ("Tire Change", 45), ("Fuel Delivery", 45), ("Accident Recovery", 250)]


SEED_EQUIPMENT = [("Straps", 40), ("Chains", 60), ("Dollies", 120), ("Uniform", 35)]


SEED_BATTERY_GROUPS = [
    "Group 24 / 24F", "Group 25", "Group 26R", "Group 34", "Group 35",
    "Group 47 (H5)", "Group 48 (H6)", "Group 49 (H8)", "Group 51 / 51R", "Group 58",
    "Group 59", "Group 65", "Group 75", "Group 78", "Group 86", "Group 90", "Group 91",
    "Group 94R (H7)", "Group 96R", "Group 124R", "Group 140R",
]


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


async def run_seed():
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
    if await db.battery_groups.count_documents({"company_id": COMPANY}) == 0:
        await db.battery_groups.insert_many([
            {"id": new_id(), "company_id": COMPANY, "name": n, "order": i, "created_at": now_iso()}
            for i, n in enumerate(SEED_BATTERY_GROUPS)])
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


__all__ = [
    'AiAskIn',
    'AaaRevenueIn',
    'AssignIn',
    'BatteryGroupIn',
    'CHARGE_TYPES',
    'COMPANY',
    'CUSTOMER_TYPES',
    'ChargeIn',
    'ComplaintIn',
    'ComplaintPatch',
    'CustomerIn',
    'DEFAULT_SETTINGS',
    'EmployeeIn',
    'EntryIn',
    'EntryPatch',
    'ExpenseIn',
    'FUEL_TO_EXPENSE',
    'FuelIn',
    'FuelSourceIn',
    'INSPECTION_ITEMS',
    'InspectionIn',
    'JWT_ALG',
    'JWT_SECRET',
    'LoginIn',
    'MAINT_TO_EXPENSE',
    'MaintenanceIn',
    'NamedIn',
    'OverrideIn',
    'PayoutIn',
    'PunchIn',
    'PunchPatch',
    'RegisterIn',
    'ReminderIn',
    'ReminderPatch',
    'SEED_EQUIPMENT',
    'SEED_OWNERS',
    'SEED_PROVIDERS',
    'SEED_REMINDERS',
    'SEED_SERVICES',
    'ScoreIn',
    'SecurityEventIn',
    'SettingsIn',
    'StaffIn',
    'StaffPatch',
    'StorageIn',
    'StoragePatch',
    'SurveyIn',
    'TRAINING_CHECKLIST',
    'TrainMarkIn',
    'TraineeIn',
    'TraineePatch',
    'TruckIn',
    'WEEKDAYS',
    '_ai_context',
    '_balances',
    '_customer_history',
    '_days_until',
    '_digits',
    '_driver_balance',
    '_employee_stats',
    '_hours',
    '_maint_public',
    '_payroll',
    '_range_for',
    '_storage_enrich',
    '_truck_alerts',
    'clean',
    'client',
    'db',
    'entry_public',
    'flag_rapid_actions',
    'get_current_user',
    'hash_pin',
    'log_security_event',
    'logger',
    'make_token',
    'new_id',
    'now_iso',
    'oauth2',
    'public_user',
    'require_owner',
    'run_seed',
    'verify_pin',
    'BUSINESS_HOUR_START',
    'BUSINESS_HOUR_END',
    'FAILED_LOGIN_WINDOW_MIN',
    'FAILED_LOGIN_THRESHOLD',
]
