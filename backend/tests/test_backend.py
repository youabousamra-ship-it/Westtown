"""Backend tests for Westtown Towing cash sheet - iteration 2 (PIN auth, owner staff, card fee, ticket)."""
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
    r = requests.post(f"{API}/auth/login", json={"pin": pin})
    return r


def _sess_for(pin):
    r = _login(pin)
    assert r.status_code == 200, f"login {pin} failed: {r.status_code} {r.text}"
    tok = r.json()["access_token"]
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json", "Authorization": f"Bearer {tok}"})
    return s, r.json()["user"]


@pytest.fixture(scope="module")
def owner_session():
    s, u = _sess_for(OWNER1_PIN)
    return s, u


@pytest.fixture(scope="module")
def owner2_session():
    s, u = _sess_for(OWNER2_PIN)
    return s, u


# ---------- AUTH ----------
class TestPinAuth:
    def test_login_owner1(self):
        r = _login(OWNER1_PIN)
        assert r.status_code == 200
        data = r.json()
        assert data["user"]["role"] == "owner"
        assert data["user"]["name"] == "Owner 1"
        assert isinstance(data["access_token"], str) and len(data["access_token"]) > 10

    def test_login_owner2(self):
        r = _login(OWNER2_PIN)
        assert r.status_code == 200
        assert r.json()["user"]["name"] == "Owner 2"
        assert r.json()["user"]["role"] == "owner"

    def test_login_unknown_pin_returns_404(self):
        # Use a long-shot random pin that should not exist
        r = _login("0001")
        assert r.status_code == 404, r.text

    def test_login_bad_pin_format(self):
        r = _login("12")
        assert r.status_code == 400
        r2 = _login("abcd")
        assert r2.status_code == 400

    def test_register_dispatcher_and_login(self):
        # pick a fresh random pin
        for _ in range(20):
            pin = str(uuid.uuid4().int)[-4:]
            if pin in (OWNER1_PIN, OWNER2_PIN):
                continue
            probe = _login(pin)
            if probe.status_code == 404:
                break
        else:
            pytest.skip("Couldn't find free pin")
        name = f"TEST_Disp_{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{API}/auth/register", json={"name": name, "pin": pin})
        assert r.status_code == 200, r.text
        data = r.json()
        # Iteration 5: register returns pending, no token issued.
        assert data.get("pending") is True
        assert "access_token" not in data

        # Pending dispatcher cannot login until owner approves.
        bad = _login(pin)
        assert bad.status_code == 403

        # Owner approves
        owner_s, _ = _sess_for(OWNER1_PIN)
        staff = owner_s.get(f"{API}/staff").json()
        target = next(u for u in staff if u["name"] == name)
        owner_s.patch(f"{API}/staff/{target['id']}", json={"status": "active"})

        good = _login(pin)
        assert good.status_code == 200
        assert good.json()["user"]["role"] == "dispatcher"

        # Cleanup
        owner_s.delete(f"{API}/staff/{target['id']}")

    def test_register_duplicate_pin_blocked(self):
        r = requests.post(f"{API}/auth/register", json={"name": "X", "pin": OWNER1_PIN})
        assert r.status_code == 400

    def test_me_unauthed(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code == 401


# ---------- STAFF (owner-only) ----------
class TestStaffOwnerOnly:
    created_ids = []

    @classmethod
    def teardown_class(cls):
        s, _ = _sess_for(OWNER1_PIN)
        for sid in cls.created_ids:
            s.delete(f"{API}/staff/{sid}")

    def test_dispatcher_cannot_list_staff(self):
        # Register a temp dispatcher
        pin = "8421"
        # Ensure pin is free
        if _login(pin).status_code != 404:
            pin = "8422"
        r = requests.post(f"{API}/auth/register", json={"name": "TEST_DispGuard", "pin": pin})
        assert r.status_code == 200, r.text

        # Iter5: approve via owner so dispatcher can login
        owner_s, _ = _sess_for(OWNER1_PIN)
        staff_list = owner_s.get(f"{API}/staff").json()
        disp = next(u for u in staff_list if u["name"] == "TEST_DispGuard")
        disp_id = disp["id"]
        owner_s.patch(f"{API}/staff/{disp_id}", json={"status": "active"})

        login_r = _login(pin)
        assert login_r.status_code == 200
        tok = login_r.json()["access_token"]

        r2 = requests.get(f"{API}/staff", headers={"Authorization": f"Bearer {tok}"})
        assert r2.status_code == 403, r2.text

        # cleanup
        owner_s.delete(f"{API}/staff/{disp_id}")

    def test_owner_can_list_staff(self, owner_session):
        s, _ = owner_session
        r = s.get(f"{API}/staff")
        assert r.status_code == 200
        names = [u["name"] for u in r.json()]
        assert "Owner 1" in names and "Owner 2" in names

    def test_owner_create_duplicate_pin_rejected(self, owner_session):
        s, _ = owner_session
        r = s.post(f"{API}/staff", json={"name": "Dup", "pin": OWNER1_PIN, "role": "dispatcher"})
        assert r.status_code == 400

    def test_owner_create_and_delete_staff(self, owner_session):
        s, _ = owner_session
        pin = "7531"
        if _login(pin).status_code == 200:
            pin = "7532"
        r = s.post(f"{API}/staff", json={"name": "TEST_NewDisp", "pin": pin, "role": "dispatcher"})
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        assert r.json()["role"] == "dispatcher"
        TestStaffOwnerOnly.created_ids.append(sid)

        # Confirm new disp can log in
        login_r = _login(pin)
        assert login_r.status_code == 200

        # Delete
        d = s.delete(f"{API}/staff/{sid}")
        assert d.status_code == 200
        if sid in TestStaffOwnerOnly.created_ids:
            TestStaffOwnerOnly.created_ids.remove(sid)

        # confirm pin no longer logs in
        assert _login(pin).status_code == 404

    def test_owner_cannot_delete_self(self, owner_session):
        s, u = owner_session
        r = s.delete(f"{API}/staff/{u['id']}")
        assert r.status_code == 400


# ---------- ENTRIES (ticket + card fee) ----------
class TestEntriesAndCardFee:
    created_ids = []

    @classmethod
    def teardown_class(cls):
        s, _ = _sess_for(OWNER1_PIN)
        for eid in cls.created_ids:
            s.delete(f"{API}/entries/{eid}")

    def _create(self, sess, **kw):
        payload = {
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": "TEST_Driver", "amount": 100.0,
            "customer_phone": "555-0100", "provider": "Regular cash call", "ticket": "",
        }
        payload.update(kw)
        r = sess.post(f"{API}/entries", json=payload)
        assert r.status_code == 200, r.text
        TestEntriesAndCardFee.created_ids.append(r.json()["id"])
        return r.json()

    def test_create_with_ticket(self, owner_session):
        s, _ = owner_session
        e = self._create(s, driver_name="TEST_TicketDriver", ticket="W-1234")
        assert e["ticket"] == "W-1234"
        listed = s.get(f"{API}/entries", params={"date": TODAY, "shift": "all"}).json()
        assert any(x["id"] == e["id"] and x.get("ticket") == "W-1234" for x in listed)

    def test_card_fee_in_summary(self, owner_session):
        s, _ = owner_session
        before = s.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()["totals"]
        e = self._create(s, driver_name="TEST_Card100", amount=100.0)
        r = s.patch(f"{API}/entries/{e['id']}", json={"payment_method": "card"})
        assert r.status_code == 200
        assert r.json()["payment_method"] == "card"
        after = s.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()["totals"]
        assert round(after["card_total"] - before["card_total"], 2) == 100.0
        assert round(after["card_fee_total"] - before["card_fee_total"], 2) == 4.0
        assert round(after["card_charged_total"] - before["card_charged_total"], 2) == 104.0

    def test_mark_cash_and_turnin(self, owner_session):
        s, _ = owner_session
        e = self._create(s, driver_name="TEST_CashFlow", amount=120)
        before_owed = s.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()["totals"]["owed_total"]
        s.patch(f"{API}/entries/{e['id']}", json={"payment_method": "cash"})
        mid = s.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()["totals"]["owed_total"]
        assert round(mid - before_owed, 2) == 120
        s.patch(f"{API}/entries/{e['id']}", json={"turned_in": True})
        after = s.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()["totals"]
        assert round(after["owed_total"] - mid, 2) == -120

    def test_mark_check_canceled(self, owner_session):
        s, _ = owner_session
        e1 = self._create(s, driver_name="TEST_Check", amount=80)
        r = s.patch(f"{API}/entries/{e1['id']}", json={"payment_method": "check"})
        assert r.json()["payment_method"] == "check"
        e2 = self._create(s, driver_name="TEST_Cx", amount=70)
        r2 = s.patch(f"{API}/entries/{e2['id']}", json={"status": "canceled"})
        assert r2.json()["status"] == "canceled"
        assert r2.json()["payment_method"] is None

    def test_battery_entry(self, owner_session):
        s, _ = owner_session
        before = s.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()["totals"]["battery_total"]
        e = self._create(s, entry_type="battery", driver_name="TEST_Bat", amount=45, provider="")
        s.patch(f"{API}/entries/{e['id']}", json={"payment_method": "cash"})
        after = s.get(f"{API}/summary", params={"date": TODAY, "shift": "all"}).json()["totals"]["battery_total"]
        assert round(after - before, 2) == 45

    def test_unauthed_blocked(self):
        r = requests.get(f"{API}/entries", params={"date": TODAY})
        assert r.status_code == 401


# ---------- PROVIDERS ----------
class TestProviders:
    def test_list_and_crud(self, owner_session):
        s, _ = owner_session
        r = s.get(f"{API}/providers")
        assert r.status_code == 200
        names = [p["name"] for p in r.json()]
        assert "AAA over mileage" in names
        new = f"TEST_Prov_{uuid.uuid4().hex[:6]}"
        cr = s.post(f"{API}/providers", json={"name": new})
        assert cr.status_code == 200 and cr.json()["name"] == new
        pid = cr.json()["id"]
        s.delete(f"{API}/providers/{pid}")
        names2 = [p["name"] for p in s.get(f"{API}/providers").json()]
        assert new not in names2


# ---------- SERVICES (iteration 3) ----------
class TestServices:
    created_ids = []

    @classmethod
    def teardown_class(cls):
        s, _ = _sess_for(OWNER1_PIN)
        for sid in cls.created_ids:
            s.delete(f"{API}/services/{sid}")

    def test_seeded_services_present(self, owner_session):
        s, _ = owner_session
        r = s.get(f"{API}/services")
        assert r.status_code == 200
        items = r.json()
        names = {x["name"]: x for x in items}
        # Spot-check seeded items with starting prices
        assert "Towing" in names and float(names["Towing"]["price"]) == 65.0
        assert "Winch-out" in names and float(names["Winch-out"]["price"]) == 80.0
        assert "Accident Tow (priority)" in names and float(names["Accident Tow (priority)"]["price"]) == 150.0

    def test_add_and_delete_service(self, owner_session):
        s, _ = owner_session
        sname = f"TEST_Lockout_{uuid.uuid4().hex[:6]}"
        cr = s.post(f"{API}/services", json={"name": sname, "price": 90})
        assert cr.status_code == 200, cr.text
        body = cr.json()
        assert body["name"] == sname
        assert float(body["price"]) == 90.0
        sid = body["id"]
        TestServices.created_ids.append(sid)

        # verify via GET
        listed = s.get(f"{API}/services").json()
        assert any(x["id"] == sid and float(x["price"]) == 90.0 for x in listed)

        # delete
        d = s.delete(f"{API}/services/{sid}")
        assert d.status_code == 200
        listed2 = s.get(f"{API}/services").json()
        assert not any(x["id"] == sid for x in listed2)
        TestServices.created_ids.remove(sid)

    def test_services_require_auth(self):
        r = requests.get(f"{API}/services")
        assert r.status_code == 401


# ---------- ENTRY service field + amount edit (iteration 3) ----------
class TestEntryServiceAndAmountEdit:
    created_ids = []

    @classmethod
    def teardown_class(cls):
        s, _ = _sess_for(OWNER1_PIN)
        for eid in cls.created_ids:
            s.delete(f"{API}/entries/{eid}")

    def test_create_entry_with_service_persists(self, owner_session):
        s, _ = owner_session
        payload = {
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": "TEST_SvcDriver", "amount": 80.0,
            "provider": "Regular cash call", "ticket": "S-9001",
            "service": "Winch-out",
        }
        r = s.post(f"{API}/entries", json=payload)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["service"] == "Winch-out"
        assert body["ticket"] == "S-9001"
        TestEntryServiceAndAmountEdit.created_ids.append(body["id"])

        listed = s.get(f"{API}/entries", params={"date": TODAY, "shift": "all"}).json()
        assert any(x["id"] == body["id"] and x.get("service") == "Winch-out" for x in listed)

    def test_patch_amount_persists_and_keeps_status(self, owner_session):
        s, _ = owner_session
        # Create with amount 80
        r = s.post(f"{API}/entries", json={
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": "TEST_AmtEdit", "amount": 80.0,
            "provider": "Regular cash call", "service": "Winch-out",
        })
        assert r.status_code == 200, r.text
        e = r.json()
        eid = e["id"]
        TestEntryServiceAndAmountEdit.created_ids.append(eid)
        assert e["status"] == "open"
        assert e["payment_method"] is None

        # PATCH amount -> 250 (charge more for distance/priority)
        up = s.patch(f"{API}/entries/{eid}", json={"amount": 250})
        assert up.status_code == 200, up.text
        updated = up.json()
        assert float(updated["amount"]) == 250.0
        # Status MUST NOT change because of amount edit
        assert updated["status"] == "open"
        assert updated["payment_method"] is None

        # Verify via list (persistence)
        listed = s.get(f"{API}/entries", params={"date": TODAY, "shift": "all"}).json()
        found = next(x for x in listed if x["id"] == eid)
        assert float(found["amount"]) == 250.0
        assert found["status"] == "open"

    def test_amount_edit_after_payment_keeps_payment(self, owner_session):
        s, _ = owner_session
        r = s.post(f"{API}/entries", json={
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": "TEST_AmtAfterPaid", "amount": 100.0,
            "provider": "Regular cash call",
        })
        eid = r.json()["id"]
        TestEntryServiceAndAmountEdit.created_ids.append(eid)
        s.patch(f"{API}/entries/{eid}", json={"payment_method": "card"})
        up = s.patch(f"{API}/entries/{eid}", json={"amount": 175})
        assert up.status_code == 200
        body = up.json()
        assert float(body["amount"]) == 175.0
        assert body["status"] == "paid"
        assert body["payment_method"] == "card"
