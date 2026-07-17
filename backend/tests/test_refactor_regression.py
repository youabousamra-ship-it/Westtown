"""Iteration 9 regression suite: verify router-split refactor did not change API surface.
Covers auth, entries+summary+payouts, billing (charges/balances/payday), reference lists,
staff (owner), employees, timeclock+schedule, fleet+maintenance, storage, safety inspections,
analytics + dashboard/snapshot, finance (expenses/payroll owner), complaints, reminders,
scorecard, training, fuel, crm (customers + lookup + detail — route ordering), ai (owner, 1 call),
settings. Also verifies owner-only 403 enforcement for dispatcher-restricted endpoints.
"""
import os
import pytest
import requests
from datetime import datetime, timezone, timedelta

BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://amber-dispatch-app.preview.emergentagent.com").rstrip("/") + "/api"
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")
YEST = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")
WEEK_AGO = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")

OWNER_PIN = "9298"
OWNER2_PIN = "2626"


@pytest.fixture(scope="module")
def owner():
    s = requests.Session()
    r = s.post(f"{BASE}/auth/login", json={"pin": OWNER_PIN}, timeout=15)
    assert r.status_code == 200, r.text
    tok = r.json()["access_token"]
    s.headers.update({"Authorization": f"Bearer {tok}", "Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def dispatcher(owner):
    """Create + approve a dispatcher, log in, cleanup at end."""
    reg_pin = "7371"  # unlikely-collision test pin
    r = requests.post(f"{BASE}/auth/register", json={"name": "ZZTEST_DISPATCH", "pin": reg_pin}, timeout=15)
    # if already exists from a prior aborted run, we ignore and try login/approve path
    staff = owner.get(f"{BASE}/staff").json()
    match = next((u for u in staff if u["name"] == "ZZTEST_DISPATCH"), None)
    assert match, f"register failed and no ZZTEST_DISPATCH staff row: {r.status_code} {r.text}"
    # approve
    owner.patch(f"{BASE}/staff/{match['id']}", json={"status": "active"})
    s = requests.Session()
    lr = s.post(f"{BASE}/auth/login", json={"pin": reg_pin}, timeout=15)
    assert lr.status_code == 200, lr.text
    s.headers.update({"Authorization": f"Bearer {lr.json()['access_token']}", "Content-Type": "application/json"})
    yield s, match["id"]
    # teardown -> owner deletes
    owner.delete(f"{BASE}/staff/{match['id']}")


# ---------- auth ----------
class TestAuth:
    def test_login_owner(self):
        r = requests.post(f"{BASE}/auth/login", json={"pin": OWNER_PIN}, timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["token_type"] == "bearer"
        assert d["user"]["role"] == "owner"

    def test_login_owner2(self):
        r = requests.post(f"{BASE}/auth/login", json={"pin": OWNER2_PIN}, timeout=15)
        assert r.status_code == 200
        assert r.json()["user"]["role"] == "owner"

    def test_login_bad_pin(self):
        r = requests.post(f"{BASE}/auth/login", json={"pin": "0000"}, timeout=15)
        assert r.status_code == 404

    def test_auth_me(self, owner):
        r = owner.get(f"{BASE}/auth/me")
        assert r.status_code == 200
        assert r.json()["role"] == "owner"

    def test_auth_logout(self, owner):
        assert owner.post(f"{BASE}/auth/logout").status_code == 200


# ---------- reference ----------
class TestReference:
    def test_providers_get(self, owner):
        r = owner.get(f"{BASE}/providers")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_services_get(self, owner):
        assert owner.get(f"{BASE}/services").status_code == 200

    def test_equipment_get(self, owner):
        assert owner.get(f"{BASE}/equipment").status_code == 200

    def test_providers_crud(self, owner):
        r = owner.post(f"{BASE}/providers", json={"name": "ZZTEST_PROV"})
        assert r.status_code == 200
        pid = r.json()["id"]
        # verify persisted
        rows = owner.get(f"{BASE}/providers").json()
        assert any(p["id"] == pid for p in rows)
        owner.delete(f"{BASE}/providers/{pid}")
        rows = owner.get(f"{BASE}/providers").json()
        assert not any(p["id"] == pid for p in rows)

    def test_services_with_price(self, owner):
        r = owner.post(f"{BASE}/services", json={"name": "ZZTEST_SVC", "price": 75.50})
        assert r.status_code == 200
        sid = r.json()["id"]
        rows = owner.get(f"{BASE}/services").json()
        m = next((x for x in rows if x["id"] == sid), None)
        assert m and m.get("price") == 75.50
        owner.delete(f"{BASE}/services/{sid}")

    def test_driver_names(self, owner):
        r = owner.get(f"{BASE}/driver-names")
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------- entries + summary + P1 analytics ----------
class TestEntriesAndP1:
    entry_id = None

    def test_create_taxed_entry_with_deadhead(self, owner):
        payload = {
            "date": TODAY, "shift": "day", "driver_name": "ZZTEST_DRIVER",
            "entry_type": "cash_call", "service": "Tow", "provider": "AAA",
            "base_amount": 100.0, "extra_equipment": 20.0, "second_truck": 50.0,
            "tire_plug": 15.0, "deadhead_miles": 10, "tax_applied": True,
        }
        r = owner.post(f"{BASE}/entries", json=payload)
        assert r.status_code == 200, r.text
        d = r.json()
        # base 100 + equip 20 + 2nd 50 + plug 15 + deadhead 10*3.5=35 = 220
        # tax 220*0.06 = 13.20; total = 233.20
        assert d["amount"] == 233.20, d
        assert d["tax_amount"] == 13.20
        assert d["deadhead_amount"] == 35.0
        TestEntriesAndP1.entry_id = d["id"]

    def test_get_entries_includes_new_entry(self, owner):
        rows = owner.get(f"{BASE}/entries", params={"date": TODAY}).json()
        assert any(e["id"] == TestEntriesAndP1.entry_id for e in rows)

    def test_summary_new_totals(self, owner):
        # mark paid card to make card_fee_total populate
        owner.patch(f"{BASE}/entries/{TestEntriesAndP1.entry_id}", json={"payment_method": "card"})
        r = owner.get(f"{BASE}/summary", params={"date": TODAY})
        assert r.status_code == 200
        t = r.json()["totals"]
        assert "tax_collected" in t and t["tax_collected"] >= 13.20
        assert "addons_total" in t and t["addons_total"] >= 120.0  # 20+50+15+35
        assert "card_fee_total" in t
        assert t["card_fee_total"] >= round(233.20 * 0.04, 2) - 0.01

    def test_analytics_new_totals(self, owner):
        r = owner.get(f"{BASE}/analytics", params={"period": "week", "date": TODAY})
        assert r.status_code == 200
        t = r.json()["totals"]
        for k in ("tax_collected", "addons_total", "deadhead_total", "card_fee_total"):
            assert k in t, f"missing {k}"
        assert t["deadhead_total"] >= 35.0
        assert t["tax_collected"] >= 13.20

    def test_dashboard_snapshot(self, owner):
        r = owner.get(f"{BASE}/dashboard/snapshot")
        assert r.status_code == 200
        j = r.json()
        for k in ("date", "sales", "calls", "unturned_cash", "fleet_attention",
                  "open_complaints", "clocked_in", "vehicles_on_lot"):
            assert k in j

    def test_delete_entry(self, owner):
        r = owner.delete(f"{BASE}/entries/{TestEntriesAndP1.entry_id}")
        assert r.status_code == 200
        rows = owner.get(f"{BASE}/entries", params={"date": TODAY}).json()
        assert not any(e["id"] == TestEntriesAndP1.entry_id for e in rows)


# ---------- payouts ----------
class TestPayouts:
    def test_payouts_crud(self, owner):
        r = owner.post(f"{BASE}/payouts", json={
            "date": TODAY, "shift": "day", "payout_type": "cash",
            "recipient": "ZZTEST_DRIVER", "amount": 10.0, "description": "ZZTEST"})
        assert r.status_code == 200
        pid = r.json()["id"]
        rows = owner.get(f"{BASE}/payouts", params={"date": TODAY}).json()
        assert any(p["id"] == pid for p in rows)
        owner.delete(f"{BASE}/payouts/{pid}")


# ---------- billing ----------
class TestBilling:
    def test_charges_create_and_balances(self, owner):
        r = owner.post(f"{BASE}/charges", json={
            "driver_name": "ZZTEST_DRIVER", "charge_type": "equipment",
            "description": "ZZTEST charge", "amount": 25.0, "date": TODAY})
        assert r.status_code == 200
        b = owner.get(f"{BASE}/balances")
        assert b.status_code == 200
        assert "rows" in b.json()

    def test_payday(self, owner):
        r = owner.get(f"{BASE}/payday", params={"date_from": WEEK_AGO, "date_to": TODAY})
        assert r.status_code == 200
        d = r.json()
        assert "rows" in d and "totals" in d


# ---------- staff (owner) ----------
class TestStaff:
    def test_get_staff_owner_ok(self, owner):
        assert owner.get(f"{BASE}/staff").status_code == 200

    def test_get_staff_dispatcher_403(self, dispatcher):
        s, _ = dispatcher
        assert s.get(f"{BASE}/staff").status_code == 403


# ---------- employees ----------
class TestEmployees:
    eid = None

    def test_create_employee(self, owner):
        r = owner.post(f"{BASE}/employees", json={"name": "ZZTEST_EMP", "phone": "555-1111", "wage_per_hour": 20})
        assert r.status_code == 200
        TestEmployees.eid = r.json()["id"]

    def test_get_employees(self, owner):
        rows = owner.get(f"{BASE}/employees").json()
        assert any(e["id"] == TestEmployees.eid for e in rows)

    def test_patch_employee(self, owner):
        r = owner.patch(f"{BASE}/employees/{TestEmployees.eid}",
                        json={"name": "ZZTEST_EMP", "phone": "555-2222", "wage_per_hour": 22})
        assert r.status_code == 200
        assert r.json()["phone"] == "555-2222"

    def test_employees_profile(self, owner):
        r = owner.get(f"{BASE}/employees/profile", params={"name": "ZZTEST_EMP"})
        assert r.status_code == 200
        d = r.json()
        assert d["name"] == "ZZTEST_EMP"
        assert "stats" in d and "ledger" in d

    def test_dispatcher_cannot_delete_employee(self, dispatcher):
        s, _ = dispatcher
        r = s.delete(f"{BASE}/employees/{TestEmployees.eid}")
        assert r.status_code == 403

    def test_delete_employee(self, owner):
        assert owner.delete(f"{BASE}/employees/{TestEmployees.eid}").status_code == 200


# ---------- timeclock ----------
class TestTimeclock:
    pid = None
    eid = None

    def test_setup_emp(self, owner):
        r = owner.post(f"{BASE}/employees", json={"name": "ZZTEST_TC", "phone": "", "wage_per_hour": 15})
        TestTimeclock.eid = r.json()["id"]

    def test_punch_in(self, owner):
        r = owner.post(f"{BASE}/timeclock/punch",
                       json={"employee_id": TestTimeclock.eid, "employee_name": "ZZTEST_TC"})
        assert r.status_code == 200
        TestTimeclock.pid = r.json()["id"]

    def test_punch_out(self, owner):
        r = owner.post(f"{BASE}/timeclock/out",
                       json={"employee_id": TestTimeclock.eid, "employee_name": "ZZTEST_TC"})
        assert r.status_code == 200
        assert r.json().get("clock_out")

    def test_timeclock_get(self, owner):
        r = owner.get(f"{BASE}/timeclock", params={"date": TODAY})
        assert r.status_code == 200
        assert "punches" in r.json()

    def test_timeclock_summary_route_order(self, owner):
        # Confirms /timeclock/summary is NOT captured by /timeclock/{pid}
        r = owner.get(f"{BASE}/timeclock/summary", params={"date_from": WEEK_AGO, "date_to": TODAY})
        assert r.status_code == 200, r.text
        assert "rows" in r.json() and "total_hours" in r.json()

    def test_schedule(self, owner):
        r = owner.get(f"{BASE}/schedule", params={"date": TODAY})
        assert r.status_code == 200
        assert "roster" in r.json() and "weekday" in r.json()

    def test_schedule_active_weekdays_route_order(self, owner):
        # Route ordering: must NOT be captured by /schedule GET with date param
        r = owner.get(f"{BASE}/schedule/active-weekdays")
        assert r.status_code == 200, r.text
        assert "weekdays" in r.json()

    def test_schedule_post(self, owner):
        r = owner.post(f"{BASE}/schedule", json={
            "date": TODAY, "employee_id": TestTimeclock.eid, "shift": "day", "off": False})
        assert r.status_code == 200

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/timeclock/{TestTimeclock.pid}")
        owner.delete(f"{BASE}/employees/{TestTimeclock.eid}")


# ---------- fleet ----------
class TestFleet:
    tid = None
    mid = None

    def test_create_truck(self, owner):
        r = owner.post(f"{BASE}/trucks", json={"name": "ZZTEST_TRUCK", "mileage": 1000})
        assert r.status_code == 200
        TestFleet.tid = r.json()["id"]

    def test_get_trucks(self, owner):
        assert owner.get(f"{BASE}/trucks").status_code == 200

    def test_assignments(self, owner):
        r = owner.post(f"{BASE}/assignments", json={
            "date": TODAY, "truck_id": TestFleet.tid, "driver_name": "ZZTEST_DRIVER"})
        assert r.status_code == 200
        rows = owner.get(f"{BASE}/assignments", params={"date": TODAY}).json()
        assert any(a["truck_id"] == TestFleet.tid for a in rows)

    def test_fleet_alerts(self, owner):
        r = owner.get(f"{BASE}/fleet/alerts")
        assert r.status_code == 200 and "count" in r.json()

    def test_maintenance(self, owner):
        r = owner.post(f"{BASE}/maintenance", json={
            "truck_id": TestFleet.tid, "truck_name": "ZZTEST_TRUCK",
            "service_type": "oil", "parts_cost": 20, "labor_cost": 30,
            "date": TODAY, "mileage": 1050, "notes": "ZZTEST"})
        assert r.status_code == 200
        TestFleet.mid = r.json()["id"]
        rows = owner.get(f"{BASE}/maintenance", params={"truck_id": TestFleet.tid}).json()
        assert any(m["id"] == TestFleet.mid for m in rows)

    def test_dispatcher_maint_delete_403(self, dispatcher):
        s, _ = dispatcher
        r = s.delete(f"{BASE}/maintenance/{TestFleet.mid}")
        assert r.status_code == 403

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/maintenance/{TestFleet.mid}")
        owner.delete(f"{BASE}/trucks/{TestFleet.tid}")


# ---------- storage ----------
class TestStorage:
    sid = None

    def test_add(self, owner):
        r = owner.post(f"{BASE}/storage", json={
            "vehicle": "ZZTEST Sedan", "plate": "ZZT-001", "entry_date": TODAY,
            "daily_rate": 25.0, "owner_name": "", "notes": "ZZTEST"})
        assert r.status_code == 200
        TestStorage.sid = r.json()["id"]

    def test_get(self, owner):
        r = owner.get(f"{BASE}/storage")
        assert r.status_code == 200
        assert "rows" in r.json()

    def test_patch(self, owner):
        r = owner.patch(f"{BASE}/storage/{TestStorage.sid}", json={"status": "released"})
        assert r.status_code == 200

    def test_delete(self, owner):
        assert owner.delete(f"{BASE}/storage/{TestStorage.sid}").status_code == 200


# ---------- safety inspections ----------
class TestSafety:
    iid = None

    def test_add(self, owner):
        r = owner.post(f"{BASE}/inspections", json={
            "driver_name": "ZZTEST_DRIVER", "truck_id": "", "truck_name": "",
            "items": {"Lights & signals": True, "Brakes": True, "Tires & wheels": False},
            "notes": "ZZTEST"})
        assert r.status_code == 200
        d = r.json()
        assert d["passed"] is False and "Tires & wheels" in d["failed_items"]
        TestSafety.iid = d["id"]

    def test_get(self, owner):
        r = owner.get(f"{BASE}/inspections")
        assert r.status_code == 200
        assert "items" in r.json()

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/inspections/{TestSafety.iid}")


# ---------- finance owner-only ----------
class TestFinance:
    xid = None

    def test_add_expense(self, owner):
        r = owner.post(f"{BASE}/expenses", json={
            "category": "other", "description": "ZZTEST", "amount": 12.5, "date": TODAY})
        assert r.status_code == 200
        TestFinance.xid = r.json()["id"]

    def test_expenses_dispatcher_403(self, dispatcher):
        s, _ = dispatcher
        assert s.get(f"{BASE}/expenses").status_code == 403

    def test_payroll_dispatcher_403(self, dispatcher):
        s, _ = dispatcher
        r = s.get(f"{BASE}/payroll", params={"date_from": WEEK_AGO, "date_to": TODAY})
        assert r.status_code == 403

    def test_payroll_owner(self, owner):
        r = owner.get(f"{BASE}/payroll", params={"date_from": WEEK_AGO, "date_to": TODAY})
        assert r.status_code == 200
        assert "rows" in r.json()

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/expenses/{TestFinance.xid}")


# ---------- complaints ----------
class TestComplaints:
    cid = None

    def test_add(self, owner):
        r = owner.post(f"{BASE}/complaints", json={
            "kind": "complaint", "driver_name": "ZZTEST_DRIVER",
            "customer_name": "ZZTEST", "notes": "ZZTEST"})
        assert r.status_code == 200
        TestComplaints.cid = r.json()["id"]

    def test_get(self, owner):
        assert owner.get(f"{BASE}/complaints").status_code == 200

    def test_patch(self, owner):
        r = owner.patch(f"{BASE}/complaints/{TestComplaints.cid}", json={"status": "resolved"})
        assert r.status_code == 200
        assert r.json()["status"] == "resolved"

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/complaints/{TestComplaints.cid}")


# ---------- reminders ----------
class TestReminders:
    rid = None

    def test_add(self, owner):
        r = owner.post(f"{BASE}/reminders", json={
            "category": "ZZTEST", "text": "ZZTEST reminder", "active": True})
        assert r.status_code == 200
        TestReminders.rid = r.json()["id"]

    def test_dispatcher_add_403(self, dispatcher):
        s, _ = dispatcher
        r = s.post(f"{BASE}/reminders", json={"category": "x", "text": "y", "active": True})
        assert r.status_code == 403

    def test_get(self, owner):
        assert owner.get(f"{BASE}/reminders").status_code == 200

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/reminders/{TestReminders.rid}")


# ---------- scorecard ----------
class TestScorecard:
    def test_save_and_get(self, owner):
        r = owner.post(f"{BASE}/scorecard", json={
            "driver_name": "ZZTEST_DRIVER", "aaa_survey_score": 88.5,
            "response_time_min": 15, "on_time_pct": 92, "damage_claims": 0,
            "cleanliness_score": 5, "notes": "ZZTEST"})
        assert r.status_code == 200
        g = owner.get(f"{BASE}/scorecard", params={"date_from": WEEK_AGO, "date_to": TODAY})
        assert g.status_code == 200
        assert "rows" in g.json() and "company_aaa" in g.json()

    def test_dispatcher_save_403(self, dispatcher):
        s, _ = dispatcher
        r = s.post(f"{BASE}/scorecard", json={"driver_name": "x"})
        assert r.status_code == 403


# ---------- training ----------
class TestTraining:
    tid = None

    def test_checklist(self, owner):
        r = owner.get(f"{BASE}/training/checklist")
        assert r.status_code == 200
        assert isinstance(r.json(), list) and len(r.json()) > 0

    def test_add_trainee(self, owner):
        r = owner.post(f"{BASE}/training", json={"name": "ZZTEST_TRAINEE", "phone": "", "start_date": TODAY})
        assert r.status_code == 200
        TestTraining.tid = r.json()["id"]

    def test_trainee_detail_route(self, owner):
        # /training/{tid} must resolve even though /training/checklist exists
        r = owner.get(f"{BASE}/training/{TestTraining.tid}")
        assert r.status_code == 200
        assert "trainee" in r.json() and "items" in r.json()

    def test_mark_item(self, owner):
        r = owner.post(f"{BASE}/training/{TestTraining.tid}/mark", json={
            "item_id": "0", "category": "orientation", "text": "sample",
            "done": True, "trainer": "", "notes": ""})
        assert r.status_code == 200
        # verify progress reflected
        det = owner.get(f"{BASE}/training/{TestTraining.tid}").json()
        assert det["done"] >= 1

    def test_dispatcher_delete_trainee_403(self, dispatcher):
        s, _ = dispatcher
        r = s.delete(f"{BASE}/training/{TestTraining.tid}")
        assert r.status_code == 403

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/training/{TestTraining.tid}")


# ---------- fuel ----------
class TestFuel:
    fid = None
    src_id = None

    def test_add_source(self, owner):
        r = owner.post(f"{BASE}/fuel/sources", json={
            "kind": "station", "name": "ZZTEST Shell", "capacity": 0})
        assert r.status_code == 200
        TestFuel.src_id = r.json()["id"]

    def test_dispatcher_src_403(self, dispatcher):
        s, _ = dispatcher
        r = s.post(f"{BASE}/fuel/sources", json={"kind": "station", "name": "x"})
        assert r.status_code == 403

    def test_add_log(self, owner):
        r = owner.post(f"{BASE}/fuel", json={
            "date": TODAY, "kind": "fill", "source": "ZZTEST Shell",
            "fuel_type": "diesel", "gallons": 20, "cost": 80.0,
            "truck_id": "", "truck_name": "", "odometer": 0})
        assert r.status_code == 200
        TestFuel.fid = r.json()["id"]

    def test_summary(self, owner):
        r = owner.get(f"{BASE}/fuel/summary", params={"date_from": WEEK_AGO, "date_to": TODAY})
        assert r.status_code == 200
        d = r.json()
        assert "tank" in d and "trucks" in d and "gallons_period" in d

    def test_cleanup(self, owner):
        owner.delete(f"{BASE}/fuel/{TestFuel.fid}")
        owner.delete(f"{BASE}/fuel/sources/{TestFuel.src_id}")


# ---------- CRM (customers + lookup route ordering) ----------
class TestCRM:
    cid = None
    phone = "555-987-6543"

    def test_add(self, owner):
        r = owner.post(f"{BASE}/customers", json={
            "name": "ZZTEST_CUST", "phone": TestCRM.phone, "ctype": "customer", "notes": "ZZTEST"})
        assert r.status_code == 200
        TestCRM.cid = r.json()["id"]

    def test_get_all(self, owner):
        rows = owner.get(f"{BASE}/customers").json()
        assert any(c["id"] == TestCRM.cid for c in rows)

    def test_lookup_route_order(self, owner):
        # Must resolve to /customers/lookup, NOT /customers/{cid}
        r = owner.get(f"{BASE}/customers/lookup", params={"phone": TestCRM.phone})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["customer"] is not None
        assert d["customer"]["id"] == TestCRM.cid
        assert "stats" in d and set(d["stats"].keys()) == {"calls", "total_spent", "last_call"}

    def test_lookup_no_match(self, owner):
        r = owner.get(f"{BASE}/customers/lookup", params={"phone": "999-000-0000"})
        assert r.status_code == 200
        assert r.json()["customer"] is None

    def test_customer_detail(self, owner):
        r = owner.get(f"{BASE}/customers/{TestCRM.cid}")
        assert r.status_code == 200
        d = r.json()
        assert d["customer"]["id"] == TestCRM.cid and "history" in d and "stats" in d

    def test_cleanup(self, owner):
        assert owner.delete(f"{BASE}/customers/{TestCRM.cid}").status_code == 200
        r = owner.get(f"{BASE}/customers/{TestCRM.cid}")
        assert r.status_code == 404


# ---------- settings ----------
class TestSettings:
    original = None

    def test_get(self, owner):
        r = owner.get(f"{BASE}/settings")
        assert r.status_code == 200
        d = r.json()
        for k in ("sales_tax_pct", "card_fee_pct", "deadhead_rate"):
            assert k in d
        TestSettings.original = d

    def test_dispatcher_put_403(self, dispatcher):
        s, _ = dispatcher
        r = s.put(f"{BASE}/settings", json={"card_fee_pct": 0.05})
        assert r.status_code == 403

    def test_put_and_restore(self, owner):
        r = owner.put(f"{BASE}/settings", json={"card_fee_pct": 0.05})
        assert r.status_code == 200
        assert r.json()["card_fee_pct"] == 0.05
        # restore
        owner.put(f"{BASE}/settings", json={"card_fee_pct": TestSettings.original.get("card_fee_pct", 0.04)})


# ---------- ai (owner-only, single call) ----------
class TestAI:
    def test_dispatcher_403(self, dispatcher):
        s, _ = dispatcher
        r = s.post(f"{BASE}/ai/ask", json={"question": "hi"})
        assert r.status_code == 403

    def test_owner_ask_once(self, owner):
        r = owner.post(f"{BASE}/ai/ask", json={"question": "In one short sentence, what is total sales today?"}, timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "answer" in d and len(d["answer"]) > 0
        assert "session_id" in d
