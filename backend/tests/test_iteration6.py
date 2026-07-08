"""Iteration 6: Phone-based staff add (auto-PIN from last 4 digits) + payday owner-only."""
import os
import uuid
import pytest
import requests
from datetime import date as _date

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip()
                break
BASE_URL = BASE_URL.rstrip("/")
API = f"{BASE_URL}/api"
TODAY = _date.today().isoformat()

OWNER1_PIN = "9298"
OWNER2_PIN = "2626"


def _login(pin):
    return requests.post(f"{API}/auth/login", json={"pin": pin})


def _owner_session(pin=OWNER1_PIN):
    r = _login(pin)
    assert r.status_code == 200, f"Owner login failed: {r.status_code} {r.text}"
    tok = r.json()["access_token"]
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json", "Authorization": f"Bearer {tok}"})
    return s


def _unique_pin(owner_sess, base="77"):
    """Return a 4-digit pin not currently in use by sending unused candidates."""
    used = set()
    r = owner_sess.get(f"{API}/staff")
    # We don't get PINs back—just probe by trying create with random unique 4-digits.
    import secrets
    for _ in range(50):
        cand = f"{secrets.randbelow(9000) + 1000}"
        if cand in used:
            continue
        used.add(cand)
        return cand
    return "1234"


# ---------- Owner login + owner-only routes ----------
class TestOwnerAccess:
    def test_owner_login_9298(self):
        r = _login(OWNER1_PIN)
        assert r.status_code == 200
        body = r.json()
        assert body["user"]["role"] == "owner"

    def test_owner_login_2626(self):
        r = _login(OWNER2_PIN)
        assert r.status_code == 200
        assert r.json()["user"]["role"] == "owner"

    def test_owner_can_get_staff(self):
        s = _owner_session()
        r = s.get(f"{API}/staff")
        assert r.status_code == 200
        items = r.json()
        # phone field is present on every row
        assert all("phone" in u for u in items)

    def test_owner_can_get_payday(self):
        s = _owner_session()
        r = s.get(f"{API}/payday", params={"date_from": TODAY, "date_to": TODAY})
        assert r.status_code == 200
        assert "rows" in r.json() and "totals" in r.json()

    def test_owner_can_get_balances(self):
        s = _owner_session()
        r = s.get(f"{API}/balances")
        assert r.status_code == 200
        assert "rows" in r.json()


# ---------- Auto-derive PIN from phone ----------
class TestPhonePinDerivation:
    created_ids = []

    @classmethod
    def teardown_class(cls):
        s = _owner_session()
        for sid in cls.created_ids:
            try:
                s.delete(f"{API}/staff/{sid}")
            except Exception:
                pass

    def test_phone_autoderives_pin_when_pin_omitted(self):
        s = _owner_session()
        # Use a phone with unique trailing 4 digits (avoid collision with owners)
        unique4 = f"{uuid.uuid4().int % 9000 + 1000}"
        phone = f"810-555-{unique4[:4]}"
        name = f"TEST_AutoPin_{unique4}"
        r = s.post(f"{API}/staff", json={"name": name, "phone": phone, "role": "dispatcher"})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["name"] == name
        assert body["phone"] == phone
        assert body["role"] == "dispatcher"
        assert body["status"] == "active"
        sid = body["id"]
        self.__class__.created_ids.append(sid)

        # New employee can login using the auto-derived PIN
        login = _login(unique4)
        assert login.status_code == 200, f"Auto-derived PIN {unique4} should log in: {login.text}"
        assert login.json()["user"]["role"] == "dispatcher"

        # And appears in list with phone
        listing = s.get(f"{API}/staff").json()
        match = [u for u in listing if u["id"] == sid][0]
        assert match["phone"] == phone

    def test_explicit_pin_overrides_phone(self):
        s = _owner_session()
        # explicit pin different from phone last-4
        explicit = f"{uuid.uuid4().int % 9000 + 1000}"
        phone = "248-111-2222"  # last4 = 2222
        assert explicit != "2222"
        name = f"TEST_ExplicitPin_{explicit}"
        r = s.post(f"{API}/staff",
                   json={"name": name, "phone": phone, "pin": explicit, "role": "dispatcher"})
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        self.__class__.created_ids.append(sid)
        # explicit PIN works
        assert _login(explicit).status_code == 200

    def test_short_phone_no_autofill_returns_400(self):
        s = _owner_session()
        # phone has only 3 digits, no explicit PIN -> should 400 (PIN required/invalid)
        r = s.post(f"{API}/staff",
                   json={"name": "TEST_ShortPhone", "phone": "123", "role": "dispatcher"})
        assert r.status_code == 400

    def test_duplicate_pin_rejected(self):
        s = _owner_session()
        # owner PIN 9298 should be rejected
        r = s.post(f"{API}/staff",
                   json={"name": "TEST_DupPin", "phone": "555-000-9298", "role": "dispatcher"})
        assert r.status_code == 400


# ---------- Payday owner-only ----------
class TestPaydayOwnerOnly:
    created_ids = []

    @classmethod
    def teardown_class(cls):
        s = _owner_session()
        for sid in cls.created_ids:
            try:
                s.delete(f"{API}/staff/{sid}")
            except Exception:
                pass

    def test_dispatcher_blocked_from_payday(self):
        # Create a dispatcher via owner
        owner = _owner_session()
        unique4 = f"{uuid.uuid4().int % 9000 + 1000}"
        phone = f"586-222-{unique4}"
        name = f"TEST_DispPayday_{unique4}"
        r = owner.post(f"{API}/staff",
                       json={"name": name, "phone": phone, "role": "dispatcher"})
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        self.__class__.created_ids.append(sid)

        # Login as dispatcher
        login = _login(unique4)
        assert login.status_code == 200
        tok = login.json()["access_token"]
        ds = requests.Session()
        ds.headers.update({"Content-Type": "application/json", "Authorization": f"Bearer {tok}"})

        # Both payday and balances should be 403
        r1 = ds.get(f"{API}/payday", params={"date_from": TODAY, "date_to": TODAY})
        assert r1.status_code == 403, f"Payday should be owner-only now, got {r1.status_code}"

        r2 = ds.get(f"{API}/balances")
        assert r2.status_code == 403

        # Dispatcher also cannot list staff
        r3 = ds.get(f"{API}/staff")
        assert r3.status_code == 403


# ---------- Self-register pending flow regression ----------
class TestPendingRegression:
    pending_id = None

    @classmethod
    def teardown_class(cls):
        if cls.pending_id:
            try:
                s = _owner_session()
                s.delete(f"{API}/staff/{cls.pending_id}")
            except Exception:
                pass

    def test_self_register_pending_then_approve(self):
        unique4 = f"{uuid.uuid4().int % 9000 + 1000}"
        name = f"TEST_PendingReg_{unique4}"
        r = requests.post(f"{API}/auth/register",
                          json={"name": name, "pin": unique4})
        assert r.status_code == 200, r.text
        assert r.json().get("pending") == True

        # pending user cannot log in
        login_pending = _login(unique4)
        assert login_pending.status_code == 403

        # owner approves
        owner = _owner_session()
        staff = owner.get(f"{API}/staff").json()
        target = [u for u in staff if u["name"] == name]
        assert target, "Pending user should be in /staff list"
        sid = target[0]["id"]
        TestPendingRegression.pending_id = sid
        assert target[0]["status"] == "pending"

        approve = owner.patch(f"{API}/staff/{sid}", json={"status": "active"})
        assert approve.status_code == 200

        # now can log in
        login_active = _login(unique4)
        assert login_active.status_code == 200
        assert login_active.json()["user"]["role"] == "dispatcher"
