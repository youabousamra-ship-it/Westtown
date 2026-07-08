"""Iteration 7: Owner-only Employee Directory + profile endpoints."""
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


def _login(pin):
    return requests.post(f"{API}/auth/login", json={"pin": pin})


def _owner_session(pin=OWNER1_PIN):
    r = _login(pin)
    assert r.status_code == 200, f"Owner login failed: {r.status_code} {r.text}"
    tok = r.json()["access_token"]
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json", "Authorization": f"Bearer {tok}"})
    return s


# ---------- /api/employees owner-only listing ----------
class TestEmployeesDirectory:
    def test_owner_can_list_employees(self):
        s = _owner_session()
        r = s.get(f"{API}/employees")
        assert r.status_code == 200
        items = r.json()
        # Owner 1 + Owner 2 must be present
        names = {u["name"] for u in items}
        assert "Owner 1" in names
        assert "Owner 2" in names
        # Each row has the required fields
        required = {"id", "name", "phone", "role", "status", "balance",
                    "total_sales", "calls", "open_owed"}
        for u in items:
            assert required.issubset(u.keys()), f"missing keys in {u}"

    def test_dispatcher_blocked_from_employees(self):
        owner = _owner_session()
        unique4 = f"{uuid.uuid4().int % 9000 + 1000}"
        phone = f"555-300-{unique4}"
        name = f"TEST_Emp403_{unique4}"
        r = owner.post(f"{API}/staff",
                       json={"name": name, "phone": phone, "role": "dispatcher"})
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        try:
            tok = _login(unique4).json()["access_token"]
            ds = requests.Session()
            ds.headers.update({"Content-Type": "application/json",
                               "Authorization": f"Bearer {tok}"})
            r1 = ds.get(f"{API}/employees")
            assert r1.status_code == 403
            r2 = ds.get(f"{API}/employees/profile", params={"name": "Owner 1"})
            assert r2.status_code == 403
        finally:
            owner.delete(f"{API}/staff/{sid}")


# ---------- /api/employees/profile owner-only with data-correctness ----------
class TestEmployeeProfileDataCorrectness:
    entry_id = None

    @classmethod
    def teardown_class(cls):
        if cls.entry_id:
            try:
                s = _owner_session()
                s.delete(f"{API}/entries/{cls.entry_id}")
            except Exception:
                pass

    def test_profile_shape_owner1(self):
        s = _owner_session()
        r = s.get(f"{API}/employees/profile", params={"name": "Owner 1"})
        assert r.status_code == 200
        body = r.json()
        for k in ("name", "phone", "balance", "charges", "payments",
                  "ledger", "stats", "entries"):
            assert k in body
        assert body["name"] == "Owner 1"
        for k in ("total_sales", "calls", "open_owed"):
            assert k in body["stats"]

    def test_cash_call_not_turned_in_reflects_in_directory_and_profile(self):
        s = _owner_session()
        # Baseline
        listing_before = s.get(f"{API}/employees").json()
        owner1_before = next(u for u in listing_before if u["name"] == "Owner 1")
        prof_before = s.get(f"{API}/employees/profile", params={"name": "Owner 1"}).json()
        base_calls = owner1_before["calls"]
        base_open_owed = owner1_before["open_owed"]
        base_total_sales = prof_before["stats"]["total_sales"]

        # Create cash call for Owner 1, $150, mark cash, NOT turned in
        ce = s.post(f"{API}/entries", json={
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": "Owner 1", "amount": 150,
            "provider": "TEST_iter7", "ticket": "TEST_iter7",
            "service": "Towing",
        })
        assert ce.status_code == 200, ce.text
        eid = ce.json()["id"]
        TestEmployeeProfileDataCorrectness.entry_id = eid

        # mark cash, turned_in stays false
        mk = s.patch(f"{API}/entries/{eid}",
                     json={"payment_method": "cash", "turned_in": False})
        assert mk.status_code == 200
        assert mk.json()["status"] == "paid"
        assert mk.json()["payment_method"] == "cash"
        assert mk.json()["turned_in"] == False

        # Directory now reflects +1 call and +$150 open_owed
        listing_after = s.get(f"{API}/employees").json()
        owner1_after = next(u for u in listing_after if u["name"] == "Owner 1")
        assert owner1_after["calls"] == base_calls + 1
        assert round(owner1_after["open_owed"] - base_open_owed, 2) == 150.00

        # Profile entries contain our new entry, stats updated
        prof_after = s.get(f"{API}/employees/profile",
                           params={"name": "Owner 1"}).json()
        assert any(e["id"] == eid for e in prof_after["entries"])
        assert round(prof_after["stats"]["total_sales"] - base_total_sales, 2) == 150.00
        assert round(prof_after["stats"]["open_owed"] - base_open_owed, 2) == 150.00

        # Cleanup
        d = s.delete(f"{API}/entries/{eid}")
        assert d.status_code == 200
        TestEmployeeProfileDataCorrectness.entry_id = None

        # Verify cleanup reverted directory counts
        listing_final = s.get(f"{API}/employees").json()
        owner1_final = next(u for u in listing_final if u["name"] == "Owner 1")
        assert owner1_final["calls"] == base_calls
        assert round(owner1_final["open_owed"] - base_open_owed, 2) == 0.0


# ---------- /api/balances regression after refactor ----------
class TestBalancesRegression:
    def test_balances_still_returns_rows_and_total(self):
        s = _owner_session()
        r = s.get(f"{API}/balances")
        assert r.status_code == 200
        body = r.json()
        assert "rows" in body and "total_outstanding" in body
        assert isinstance(body["rows"], list)
        assert isinstance(body["total_outstanding"], (int, float))
