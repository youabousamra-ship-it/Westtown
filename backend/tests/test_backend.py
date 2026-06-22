"""Backend tests for Flint Towing cash sheet."""
import os
import uuid
import pytest
import requests
from datetime import date as _date

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") if os.environ.get("REACT_APP_BACKEND_URL") else None
if not BASE_URL:
    # fallback to frontend env file
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break

API = f"{BASE_URL}/api"
TODAY = _date.today().isoformat()

ADMIN = {"email": "admin@flinttowing.com", "password": "flint2025"}


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{API}/auth/login", json=ADMIN)
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    token = r.json().get("access_token")
    assert token
    s.headers.update({"Authorization": f"Bearer {token}"})
    return s


# ---------- AUTH ----------
class TestAuth:
    def test_login_success(self):
        r = requests.post(f"{API}/auth/login", json=ADMIN)
        assert r.status_code == 200
        data = r.json()
        assert "access_token" in data and isinstance(data["access_token"], str)
        assert data["user"]["email"] == ADMIN["email"]
        assert data["user"]["role"] == "admin"

    def test_login_invalid(self):
        r = requests.post(f"{API}/auth/login", json={"email": ADMIN["email"], "password": "wrong"})
        assert r.status_code == 401

    def test_register_new_dispatcher(self, admin_session):
        email = f"test_disp_{uuid.uuid4().hex[:8]}@flinttowing.com"
        r = requests.post(f"{API}/auth/register", json={"email": email, "password": "pw123456", "name": "TEST Dispatcher"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["user"]["email"] == email
        assert data["user"]["role"] == "dispatcher"
        assert "access_token" in data

        # me endpoint with returned token
        r2 = requests.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"})
        assert r2.status_code == 200
        assert r2.json()["email"] == email

    def test_register_duplicate_blocked(self):
        r = requests.post(f"{API}/auth/register", json={"email": ADMIN["email"], "password": "x", "name": "X"})
        assert r.status_code == 400

    def test_me_unauthenticated(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code == 401


# ---------- PROVIDERS ----------
class TestProviders:
    def test_list_seeded(self, admin_session):
        r = admin_session.get(f"{API}/providers")
        assert r.status_code == 200
        names = [p["name"] for p in r.json()]
        for expected in ["AAA over mileage", "Regular cash call", "Allstate"]:
            assert expected in names

    def test_add_and_delete(self, admin_session):
        name = f"TEST_Provider_{uuid.uuid4().hex[:6]}"
        r = admin_session.post(f"{API}/providers", json={"name": name})
        assert r.status_code == 200
        pid = r.json()["id"]
        assert r.json()["name"] == name

        # appears in list
        listed = admin_session.get(f"{API}/providers").json()
        assert any(p["name"] == name for p in listed)

        # delete
        r2 = admin_session.delete(f"{API}/providers/{pid}")
        assert r2.status_code == 200
        listed2 = admin_session.get(f"{API}/providers").json()
        assert not any(p["name"] == name for p in listed2)


# ---------- ENTRIES + SUMMARY ----------
class TestEntriesFlow:
    created_ids = []

    @classmethod
    def teardown_class(cls):
        s = requests.Session()
        r = s.post(f"{API}/auth/login", json=ADMIN)
        if r.status_code == 200:
            tok = r.json()["access_token"]
            s.headers.update({"Authorization": f"Bearer {tok}"})
            for eid in cls.created_ids:
                s.delete(f"{API}/entries/{eid}")

    def _create(self, sess, **overrides):
        payload = {
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": "TEST Driver", "amount": 120.0,
            "customer_phone": "555-0100", "provider": "Regular cash call",
        }
        payload.update(overrides)
        r = sess.post(f"{API}/entries", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        TestEntriesFlow.created_ids.append(data["id"])
        return data

    def test_create_entry_defaults(self, admin_session):
        e = self._create(admin_session, driver_name="TEST Alpha", amount=120)
        assert e["status"] == "open"
        assert e["payment_method"] is None
        assert e["turned_in"] is False
        assert e["driver_name"] == "TEST Alpha"

        # verify persistence
        listed = admin_session.get(f"{API}/entries", params={"date": TODAY, "shift": "all"}).json()
        assert any(x["id"] == e["id"] for x in listed)

    def test_mark_cash_and_owed_summary(self, admin_session):
        e = self._create(admin_session, driver_name="TEST Beta", amount=120, shift="day")
        r = admin_session.patch(f"{API}/entries/{e['id']}", json={"payment_method": "cash"})
        assert r.status_code == 200
        upd = r.json()
        assert upd["payment_method"] == "cash"
        assert upd["status"] == "paid"
        assert upd["turned_in"] is False

        # summary should reflect owed
        s = admin_session.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()
        assert s["totals"]["owed_total"] >= 120
        assert s["totals"]["cash_total"] >= 120

        # turn in
        r2 = admin_session.patch(f"{API}/entries/{e['id']}", json={"turned_in": True})
        assert r2.json()["turned_in"] is True
        s2 = admin_session.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()
        # owed should drop by 120 vs s
        assert s2["totals"]["owed_total"] == s["totals"]["owed_total"] - 120
        assert s2["totals"]["turned_in_total"] >= 120

    def test_mark_card_check_canceled(self, admin_session):
        e_card = self._create(admin_session, driver_name="TEST Gamma", amount=50)
        r = admin_session.patch(f"{API}/entries/{e_card['id']}", json={"payment_method": "card"})
        assert r.json()["payment_method"] == "card"
        assert r.json()["status"] == "paid"

        e_chk = self._create(admin_session, driver_name="TEST Delta", amount=80)
        r = admin_session.patch(f"{API}/entries/{e_chk['id']}", json={"payment_method": "check"})
        assert r.json()["payment_method"] == "check"

        e_cx = self._create(admin_session, driver_name="TEST Epsi", amount=70)
        r = admin_session.patch(f"{API}/entries/{e_cx['id']}", json={"status": "canceled"})
        assert r.json()["status"] == "canceled"
        assert r.json()["payment_method"] is None

    def test_battery_entry_separate_total(self, admin_session):
        s_before = admin_session.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()
        battery_before = s_before["totals"]["battery_total"]

        e = self._create(admin_session, entry_type="battery", driver_name="TEST Bat",
                         amount=45, provider="")
        admin_session.patch(f"{API}/entries/{e['id']}", json={"payment_method": "cash"})
        s_after = admin_session.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()
        assert s_after["totals"]["battery_total"] == battery_before + 45

    def test_shift_filter(self, admin_session):
        e_day = self._create(admin_session, shift="day", driver_name="TEST DayShift", amount=10)
        e_eve = self._create(admin_session, shift="evening", driver_name="TEST EveShift", amount=20)
        listed_day = admin_session.get(f"{API}/entries", params={"date": TODAY, "shift": "day"}).json()
        listed_eve = admin_session.get(f"{API}/entries", params={"date": TODAY, "shift": "evening"}).json()
        assert any(x["id"] == e_day["id"] for x in listed_day)
        assert not any(x["id"] == e_day["id"] for x in listed_eve)
        assert any(x["id"] == e_eve["id"] for x in listed_eve)

    def test_delete_entry(self, admin_session):
        e = self._create(admin_session, driver_name="TEST ToDelete", amount=5)
        r = admin_session.delete(f"{API}/entries/{e['id']}")
        assert r.status_code == 200
        listed = admin_session.get(f"{API}/entries", params={"date": TODAY, "shift": "all"}).json()
        assert not any(x["id"] == e["id"] for x in listed)

    def test_reopen_clears_payment(self, admin_session):
        e = self._create(admin_session, driver_name="TEST Reopen", amount=15)
        admin_session.patch(f"{API}/entries/{e['id']}", json={"payment_method": "cash"})
        r = admin_session.patch(f"{API}/entries/{e['id']}", json={"status": "open"})
        assert r.json()["status"] == "open"
        assert r.json()["payment_method"] is None
        assert r.json()["turned_in"] is False

    def test_unauthenticated_entries_blocked(self):
        r = requests.get(f"{API}/entries", params={"date": TODAY})
        assert r.status_code == 401
