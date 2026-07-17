"""Regression + new-feature tests for Dispatch Tracker backend (West Town Towing)."""
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://amber-dispatch-app.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")
WEEK_AGO = (datetime.now(timezone.utc) - timedelta(days=6)).strftime("%Y-%m-%d")


# ---------- fixtures ----------
@pytest.fixture(scope="session")
def owner_token():
    r = requests.post(f"{API}/auth/login", json={"pin": "9298"}, timeout=15)
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def dispatcher():
    """Owner creates a dispatcher via /staff, then logs in as dispatcher."""
    # login owner
    o = requests.post(f"{API}/auth/login", json={"pin": "9298"}).json()["access_token"]
    H = {"Authorization": f"Bearer {o}"}
    pin = str(1000 + (uuid.uuid4().int % 8000))
    # try a couple times in case of collision
    for _ in range(5):
        r = requests.post(f"{API}/staff", json={"name": f"TEST_disp_{pin}", "pin": pin, "role": "dispatcher"}, headers=H)
        if r.status_code == 200:
            break
        pin = str(1000 + (uuid.uuid4().int % 8000))
    assert r.status_code == 200, r.text
    sid = r.json()["id"]
    login = requests.post(f"{API}/auth/login", json={"pin": pin})
    assert login.status_code == 200, login.text
    tok = login.json()["access_token"]
    yield {"token": tok, "id": sid, "pin": pin}
    # cleanup
    requests.delete(f"{API}/staff/{sid}", headers=H)


def H(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# ---------- AUTH ----------
class TestAuth:
    def test_login_owner_9298(self):
        r = requests.post(f"{API}/auth/login", json={"pin": "9298"})
        assert r.status_code == 200
        j = r.json()
        assert "access_token" in j and j["user"]["role"] == "owner"

    def test_login_owner_2626(self):
        r = requests.post(f"{API}/auth/login", json={"pin": "2626"})
        assert r.status_code == 200
        assert r.json()["user"]["role"] == "owner"

    def test_login_bad_pin(self):
        r = requests.post(f"{API}/auth/login", json={"pin": "0000"})
        assert r.status_code == 404

    def test_register_pending(self):
        pin = str(1000 + (uuid.uuid4().int % 8000))
        r = requests.post(f"{API}/auth/register", json={"name": f"TEST_pending_{pin}", "pin": pin})
        assert r.status_code == 200
        assert r.json().get("pending") is True
        # login should be 403 pending
        r2 = requests.post(f"{API}/auth/login", json={"pin": pin})
        assert r2.status_code == 403
        # cleanup
        o = requests.post(f"{API}/auth/login", json={"pin": "9298"}).json()["access_token"]
        staff = requests.get(f"{API}/staff", headers=H(o)).json()
        for s in staff:
            if s["name"].startswith("TEST_pending_"):
                requests.delete(f"{API}/staff/{s['id']}", headers=H(o))

    def test_me(self, owner_token):
        r = requests.get(f"{API}/auth/me", headers=H(owner_token))
        assert r.status_code == 200 and r.json()["role"] == "owner"


# ---------- CASH SHEET PARITY ----------
class TestCashSheet:
    def test_entry_full_lifecycle(self, owner_token):
        h = H(owner_token)
        # create
        payload = {"driver_name": "TEST_Driver", "amount": 100.0, "service": "Towing",
                   "provider": "AAA", "customer_phone": "555", "ticket": "T1",
                   "entry_type": "cash_call", "date": TODAY, "shift": "day"}
        r = requests.post(f"{API}/entries", json=payload, headers=h)
        assert r.status_code == 200, r.text
        eid = r.json()["id"]
        assert r.json()["status"] == "open"

        # patch payment_method=cash -> status paid
        r = requests.patch(f"{API}/entries/{eid}", json={"payment_method": "cash"}, headers=h)
        assert r.status_code == 200
        assert r.json()["payment_method"] == "cash" and r.json()["status"] == "paid"

        # turned_in
        r = requests.patch(f"{API}/entries/{eid}", json={"turned_in": True}, headers=h)
        assert r.json()["turned_in"] is True

        # amount edit
        r = requests.patch(f"{API}/entries/{eid}", json={"amount": 150.0}, headers=h)
        assert r.json()["amount"] == 150.0

        # verify via GET
        rows = requests.get(f"{API}/entries?date={TODAY}", headers=h).json()
        assert any(e["id"] == eid and e["amount"] == 150.0 for e in rows)

        # delete
        r = requests.delete(f"{API}/entries/{eid}", headers=h)
        assert r.status_code == 200
        rows = requests.get(f"{API}/entries?date={TODAY}", headers=h).json()
        assert not any(e["id"] == eid for e in rows)

    def test_summary_totals(self, owner_token):
        h = H(owner_token)
        e1 = requests.post(f"{API}/entries", json={"driver_name": "TEST_S", "amount": 200,
                           "date": TODAY, "entry_type": "cash_call"}, headers=h).json()
        requests.patch(f"{API}/entries/{e1['id']}", json={"payment_method": "cash"}, headers=h)
        r = requests.get(f"{API}/summary?date={TODAY}", headers=h)
        assert r.status_code == 200
        totals = r.json()["totals"]
        assert totals["total_sales"] >= 200 and totals["cash_total"] >= 200
        requests.delete(f"{API}/entries/{e1['id']}", headers=h)

    def test_payouts_crud(self, owner_token):
        h = H(owner_token)
        r = requests.post(f"{API}/payouts", json={"payout_type": "fuel", "recipient": "TEST",
                                                  "amount": 20.0, "date": TODAY}, headers=h)
        assert r.status_code == 200
        pid = r.json()["id"]
        rows = requests.get(f"{API}/payouts?date={TODAY}", headers=h).json()
        assert any(p["id"] == pid for p in rows)
        r = requests.delete(f"{API}/payouts/{pid}", headers=h)
        assert r.status_code == 200

    def test_charges_and_settle_and_balances(self, owner_token):
        h = H(owner_token)
        driver = f"TEST_C_{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{API}/charges", json={"driver_name": driver, "charge_type": "equipment",
                                                   "description": "straps", "amount": 40, "date": TODAY}, headers=h)
        assert r.status_code == 200
        bal = requests.get(f"{API}/balances", headers=h).json()
        assert any(row["driver_name"] == driver and row["balance"] == 40.0 for row in bal["rows"])
        r = requests.post(f"{API}/charges/settle?driver={driver}&date_from={TODAY}&date_to={TODAY}", headers=h)
        assert r.status_code == 200 and r.json()["settled"] == 40.0
        bal2 = requests.get(f"{API}/balances", headers=h).json()
        row = next((r for r in bal2["rows"] if r["driver_name"] == driver), None)
        assert row and row["balance"] == 0.0

    def test_payday_range(self, owner_token):
        h = H(owner_token)
        r = requests.get(f"{API}/payday?date_from={WEEK_AGO}&date_to={TODAY}", headers=h)
        assert r.status_code == 200
        j = r.json()
        assert "rows" in j and "totals" in j
        for k in ("total_sales", "owed", "turned_in", "equipment", "damages", "net_owed"):
            assert k in j["totals"]


# ---------- ANALYTICS ----------
class TestAnalytics:
    def test_analytics_week_owner(self, owner_token):
        r = requests.get(f"{API}/analytics?period=week", headers=H(owner_token))
        assert r.status_code == 200
        j = r.json()
        assert "totals" in j and "series" in j and "busy" in j
        assert j["pnl"] is not None  # owner sees P&L
        assert "sales" in j["pnl"] and "expenses_total" in j["pnl"]

    def test_analytics_dispatcher_no_pnl(self, dispatcher):
        r = requests.get(f"{API}/analytics?period=week", headers=H(dispatcher["token"]))
        assert r.status_code == 200
        assert r.json()["pnl"] is None

    def test_analytics_periods(self, owner_token):
        for p in ("day", "week", "month", "year"):
            r = requests.get(f"{API}/analytics?period={p}", headers=H(owner_token))
            assert r.status_code == 200, f"{p}: {r.text}"


# ---------- EMPLOYEES + WAGES ----------
class TestEmployees:
    def test_owner_sees_wage_dispatcher_does_not(self, owner_token, dispatcher):
        oh = H(owner_token)
        payload = {"name": f"TEST_emp_{uuid.uuid4().hex[:6]}", "wage_per_hour": 25.5,
                   "phone": "555", "schedule": {"mon": "day", "tue": "night"}, "active": True}
        r = requests.post(f"{API}/employees", json=payload, headers=oh)
        assert r.status_code == 200
        eid = r.json()["id"]
        # owner listing includes wage_per_hour
        emps_o = requests.get(f"{API}/employees", headers=oh).json()
        me = next((e for e in emps_o if e["id"] == eid), None)
        assert me is not None
        assert me.get("wage_per_hour") == 25.5
        # dispatcher listing excludes wage
        emps_d = requests.get(f"{API}/employees", headers=H(dispatcher["token"])).json()
        me_d = next((e for e in emps_d if e["id"] == eid), None)
        assert me_d is not None
        assert "wage_per_hour" not in me_d
        # cleanup
        requests.delete(f"{API}/employees/{eid}", headers=oh)


# ---------- TIME CLOCK ----------
class TestTimeClock:
    def test_punch_in_out(self, owner_token):
        h = H(owner_token)
        emp = requests.post(f"{API}/employees", json={"name": f"TEST_tc_{uuid.uuid4().hex[:5]}",
                                                       "wage_per_hour": 20}, headers=h).json()
        eid = emp["id"]
        r = requests.post(f"{API}/timeclock/punch", json={"employee_id": eid, "employee_name": emp["name"]}, headers=h)
        assert r.status_code == 200
        # duplicate punch in -> 400
        r2 = requests.post(f"{API}/timeclock/punch", json={"employee_id": eid, "employee_name": emp["name"]}, headers=h)
        assert r2.status_code == 400
        # punch out
        r = requests.post(f"{API}/timeclock/out", json={"employee_id": eid, "employee_name": emp["name"]}, headers=h)
        assert r.status_code == 200
        assert "hours" in r.json()
        # cleanup
        tc = requests.get(f"{API}/timeclock?date={TODAY}", headers=h).json()
        for p in tc["punches"]:
            if p["employee_id"] == eid:
                requests.delete(f"{API}/timeclock/{p['id']}", headers=h)
        requests.delete(f"{API}/employees/{eid}", headers=h)


# ---------- PAYROLL role enforcement ----------
class TestPayroll:
    def test_owner_ok_dispatcher_403(self, owner_token, dispatcher):
        r = requests.get(f"{API}/payroll?date_from={WEEK_AGO}&date_to={TODAY}", headers=H(owner_token))
        assert r.status_code == 200
        r2 = requests.get(f"{API}/payroll?date_from={WEEK_AGO}&date_to={TODAY}", headers=H(dispatcher["token"]))
        assert r2.status_code == 403


# ---------- TRUCKS + EXPENSES ----------
class TestFleet:
    def test_truck_crud_and_financing(self, owner_token):
        h = H(owner_token)
        payload = {"name": f"TEST_truck_{uuid.uuid4().hex[:4]}", "vin": "1FTFW", "year": "2020",
                   "make": "Ford", "model": "F250", "mileage": 100000,
                   "paid_off": False, "lender": "Bank", "monthly_payment": 550.0, "payoff_balance": 12000}
        r = requests.post(f"{API}/trucks", json=payload, headers=h)
        assert r.status_code == 200
        tid = r.json()["id"]
        rows = requests.get(f"{API}/trucks", headers=h).json()
        assert any(t["id"] == tid and t["paid_off"] is False for t in rows)
        # patch
        payload["mileage"] = 105000
        r = requests.patch(f"{API}/trucks/{tid}", json=payload, headers=h)
        assert r.status_code == 200 and r.json()["mileage"] == 105000
        # delete
        r = requests.delete(f"{API}/trucks/{tid}", headers=h)
        assert r.status_code == 200

    def test_expenses_owner_only(self, owner_token, dispatcher):
        oh = H(owner_token)
        # dispatcher blocked
        r = requests.get(f"{API}/expenses?date_from={WEEK_AGO}&date_to={TODAY}", headers=H(dispatcher["token"]))
        assert r.status_code == 403
        # owner add
        r = requests.post(f"{API}/expenses", json={"category": "fuel", "amount": 100, "date": TODAY,
                                                    "description": "TEST"}, headers=oh)
        assert r.status_code == 200
        xid = r.json()["id"]
        # dispatcher add blocked
        r2 = requests.post(f"{API}/expenses", json={"category": "fuel", "amount": 100, "date": TODAY},
                            headers=H(dispatcher["token"]))
        assert r2.status_code == 403
        requests.delete(f"{API}/expenses/{xid}", headers=oh)


# ---------- COMPLAINTS ----------
class TestComplaints:
    def test_complaint_lifecycle(self, owner_token):
        h = H(owner_token)
        r = requests.post(f"{API}/complaints", json={"kind": "complaint", "customer_name": "TEST_c",
                                                     "description": "test", "date": TODAY}, headers=h)
        assert r.status_code == 200
        cid = r.json()["id"]
        assert r.json()["status"] == "open"
        r = requests.patch(f"{API}/complaints/{cid}", json={"status": "resolved"}, headers=h)
        assert r.status_code == 200 and r.json()["status"] == "resolved"
        r = requests.delete(f"{API}/complaints/{cid}", headers=h)
        assert r.status_code == 200


# ---------- SETTINGS ----------
class TestSettings:
    def test_get_all(self, owner_token, dispatcher):
        r = requests.get(f"{API}/settings", headers=H(owner_token))
        assert r.status_code == 200
        assert "company_name" in r.json()
        # dispatcher can GET
        r = requests.get(f"{API}/settings", headers=H(dispatcher["token"]))
        assert r.status_code == 200

    def test_put_owner_only(self, owner_token, dispatcher):
        r = requests.put(f"{API}/settings", json={"phone": "810-555-0100"},
                          headers=H(dispatcher["token"]))
        assert r.status_code == 403
        r = requests.put(f"{API}/settings", json={"phone": "810-237-1100"}, headers=H(owner_token))
        assert r.status_code == 200
