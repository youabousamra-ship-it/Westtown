"""Iteration 4: Equipment dialog, Charges (equipment/damage), Payday math, Settle."""
import os
import uuid
import pytest
import requests
from datetime import date as _date, timedelta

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
WEEK_AGO = (_date.today() - timedelta(days=6)).isoformat()

OWNER1_PIN = "9298"

SEEDED_EQUIPMENT = {"Jump Box", "Lockout Kit", "Jack", "Four-Way",
                    "Uniforms", "Chains", "Straps", "Bridle"}


def _sess():
    r = requests.post(f"{API}/auth/login", json={"pin": OWNER1_PIN})
    assert r.status_code == 200
    tok = r.json()["access_token"]
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json", "Authorization": f"Bearer {tok}"})
    return s


@pytest.fixture(scope="module")
def s():
    return _sess()


# ---------- EQUIPMENT CRUD ----------
class TestEquipment:
    created = []

    @classmethod
    def teardown_class(cls):
        s = _sess()
        for eid in cls.created:
            s.delete(f"{API}/equipment/{eid}")

    def test_seeded_present(self, s):
        r = s.get(f"{API}/equipment")
        assert r.status_code == 200
        names = {x["name"] for x in r.json()}
        missing = SEEDED_EQUIPMENT - names
        assert not missing, f"Missing seeded equipment: {missing}"

    def test_unauth_blocked(self):
        r = requests.get(f"{API}/equipment")
        assert r.status_code == 401

    def test_add_and_delete(self, s):
        name = f"TEST_Eq_{uuid.uuid4().hex[:6]}"
        r = s.post(f"{API}/equipment", json={"name": name, "price": 42.5})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["name"] == name and float(body["price"]) == 42.5
        eid = body["id"]
        TestEquipment.created.append(eid)

        listed = s.get(f"{API}/equipment").json()
        assert any(x["id"] == eid and float(x["price"]) == 42.5 for x in listed)

        d = s.delete(f"{API}/equipment/{eid}")
        assert d.status_code == 200
        listed2 = s.get(f"{API}/equipment").json()
        assert not any(x["id"] == eid for x in listed2)
        TestEquipment.created.remove(eid)

    def test_upsert_existing_updates_price(self, s):
        name = f"TEST_Eq_{uuid.uuid4().hex[:6]}"
        r1 = s.post(f"{API}/equipment", json={"name": name, "price": 10})
        eid = r1.json()["id"]
        TestEquipment.created.append(eid)
        r2 = s.post(f"{API}/equipment", json={"name": name, "price": 25})
        assert r2.status_code == 200
        listed = s.get(f"{API}/equipment").json()
        match = [x for x in listed if x["name"] == name]
        assert len(match) == 1 and float(match[0]["price"]) == 25.0


# ---------- CHARGES + PAYDAY MATH ----------
class TestChargesAndPayday:
    created_charges = []
    created_entries = []

    @classmethod
    def teardown_class(cls):
        s = _sess()
        for cid in cls.created_charges:
            s.delete(f"{API}/charges/{cid}")
        for eid in cls.created_entries:
            s.delete(f"{API}/entries/{eid}")

    def test_create_equipment_charge(self, s):
        driver = f"TEST_Drv_{uuid.uuid4().hex[:6]}"
        r = s.post(f"{API}/charges", json={
            "driver_name": driver, "charge_type": "equipment",
            "description": "Jump Box", "amount": 120.0, "date": TODAY,
        })
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "open"
        assert body["charge_type"] == "equipment"
        assert float(body["amount"]) == 120.0
        TestChargesAndPayday.created_charges.append(body["id"])

    def test_create_damage_charge(self, s):
        driver = f"TEST_Drv_{uuid.uuid4().hex[:6]}"
        r = s.post(f"{API}/charges", json={
            "driver_name": driver, "charge_type": "damage",
            "description": "Broken hook", "amount": 75.5, "date": TODAY,
        })
        assert r.status_code == 200
        TestChargesAndPayday.created_charges.append(r.json()["id"])

    def test_invalid_charge_type_rejected(self, s):
        r = s.post(f"{API}/charges", json={
            "driver_name": "X", "charge_type": "bogus", "amount": 5, "date": TODAY,
        })
        assert r.status_code == 400

    def test_empty_driver_rejected(self, s):
        r = s.post(f"{API}/charges", json={
            "driver_name": "  ", "charge_type": "equipment", "amount": 5, "date": TODAY,
        })
        assert r.status_code == 400

    def test_payday_math_end_to_end(self, s):
        """Driver with cash $200 not turned in + $120 equipment + $75 damage -> net_owed = 395."""
        driver = f"TEST_PD_{uuid.uuid4().hex[:6]}"

        # cash call $200 marked cash, not turned in
        er = s.post(f"{API}/entries", json={
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": driver, "amount": 200.0, "provider": "Regular cash call",
        })
        eid = er.json()["id"]
        TestChargesAndPayday.created_entries.append(eid)
        s.patch(f"{API}/entries/{eid}", json={"payment_method": "cash"})

        # equipment charge $120
        c1 = s.post(f"{API}/charges", json={
            "driver_name": driver, "charge_type": "equipment",
            "description": "Jump Box", "amount": 120.0, "date": TODAY,
        })
        TestChargesAndPayday.created_charges.append(c1.json()["id"])
        # damage charge $75
        c2 = s.post(f"{API}/charges", json={
            "driver_name": driver, "charge_type": "damage",
            "description": "Broken mirror", "amount": 75.0, "date": TODAY,
        })
        TestChargesAndPayday.created_charges.append(c2.json()["id"])

        # run payday
        r = s.get(f"{API}/payday", params={"date_from": WEEK_AGO, "date_to": TODAY})
        assert r.status_code == 200
        body = r.json()
        rows = {row["driver_name"]: row for row in body["rows"]}
        assert driver in rows, f"Driver {driver} missing in {list(rows)}"
        row = rows[driver]
        assert float(row["owed"]) == 200.0
        assert float(row["equipment"]) == 120.0
        assert float(row["damages"]) == 75.0
        assert float(row["net_owed"]) == 395.0
        # totals must include this row at minimum
        assert body["totals"]["net_owed"] >= 395.0

    def test_settle_zeroes_open_charges(self, s):
        driver = f"TEST_Settle_{uuid.uuid4().hex[:6]}"
        c1 = s.post(f"{API}/charges", json={
            "driver_name": driver, "charge_type": "equipment",
            "description": "Jack", "amount": 50, "date": TODAY,
        })
        TestChargesAndPayday.created_charges.append(c1.json()["id"])
        c2 = s.post(f"{API}/charges", json={
            "driver_name": driver, "charge_type": "damage",
            "description": "Dent", "amount": 30, "date": TODAY,
        })
        TestChargesAndPayday.created_charges.append(c2.json()["id"])

        before = s.get(f"{API}/payday", params={"date_from": WEEK_AGO, "date_to": TODAY}).json()
        row_b = next(r for r in before["rows"] if r["driver_name"] == driver)
        assert float(row_b["equipment"]) == 50.0 and float(row_b["damages"]) == 30.0

        sr = s.post(f"{API}/charges/settle",
                    params={"driver": driver, "date_from": WEEK_AGO, "date_to": TODAY})
        assert sr.status_code == 200
        assert sr.json()["settled"] >= 2

        after = s.get(f"{API}/payday", params={"date_from": WEEK_AGO, "date_to": TODAY}).json()
        rows_after = {r["driver_name"]: r for r in after["rows"]}
        # If driver has no other activity in range, row disappears entirely;
        # otherwise equipment+damages must be 0.
        if driver in rows_after:
            assert float(rows_after[driver]["equipment"]) == 0.0
            assert float(rows_after[driver]["damages"]) == 0.0

        # And open charges list for this driver must be empty
        open_list = s.get(f"{API}/charges", params={"driver": driver, "status": "open"}).json()
        assert open_list == []

    def test_payday_excludes_canceled_entries(self, s):
        driver = f"TEST_Cx_{uuid.uuid4().hex[:6]}"
        er = s.post(f"{API}/entries", json={
            "date": TODAY, "shift": "day", "entry_type": "cash_call",
            "driver_name": driver, "amount": 90, "provider": "Regular cash call",
        })
        eid = er.json()["id"]
        TestChargesAndPayday.created_entries.append(eid)
        s.patch(f"{API}/entries/{eid}", json={"payment_method": "cash"})
        s.patch(f"{API}/entries/{eid}", json={"status": "canceled"})

        body = s.get(f"{API}/payday", params={"date_from": WEEK_AGO, "date_to": TODAY}).json()
        row = next((r for r in body["rows"] if r["driver_name"] == driver), None)
        # Driver should either not appear or have owed=0
        if row is not None:
            assert float(row["owed"]) == 0.0
