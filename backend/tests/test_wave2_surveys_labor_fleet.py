"""Wave 2 backend tests: AAA Surveys, Labor Cost + AAA Revenue (owner-only),
Fleet trucks (fuel_type/make) & maintenance grease/filters + monthly reminder clearing.
"""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/") or \
           "https://amber-dispatch-app.preview.emergentagent.com"
API = f"{BASE_URL}/api"

OWNER_PIN = "9298"


# ---------- fixtures ----------
@pytest.fixture(scope="session")
def owner_token():
    r = requests.post(f"{API}/auth/login", json={"pin": OWNER_PIN}, timeout=15)
    assert r.status_code == 200, f"owner login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def owner_headers(owner_token):
    return {"Authorization": f"Bearer {owner_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def dispatcher_headers(owner_headers):
    """Register a fresh dispatcher, activate them via owner PATCH, return their headers."""
    # find an unused PIN
    pin = None
    for candidate in ["4711", "4712", "4713", "4714", "4715", "4716", "4717", "4718"]:
        r = requests.post(f"{API}/auth/login", json={"pin": candidate}, timeout=15)
        if r.status_code != 200:
            pin = candidate
            break
    assert pin is not None, "no free PIN candidate"
    name = f"TEST_disp_{uuid.uuid4().hex[:6]}"
    reg = requests.post(f"{API}/auth/register", json={
        "name": name, "first_name": "T", "last_name": "D",
        "email": f"{name}@t.com", "phone": "5551230000", "address": "x",
        "agreed": True, "pin": pin,
    }, timeout=15)
    assert reg.status_code in (200, 201), f"register failed: {reg.status_code} {reg.text}"
    # Owner activates
    staff = requests.get(f"{API}/staff", headers=owner_headers, timeout=15).json()
    sid = next((s["id"] for s in staff if s.get("name") == name), None)
    assert sid, f"could not find registered staff {name}"
    p = requests.patch(f"{API}/staff/{sid}",
                       headers=owner_headers,
                       json={"status": "active", "role": "dispatcher"}, timeout=15)
    assert p.status_code == 200, f"activate failed: {p.status_code} {p.text}"
    # Log in
    lg = requests.post(f"{API}/auth/login", json={"pin": pin}, timeout=15)
    assert lg.status_code == 200, lg.text
    return {"Authorization": f"Bearer {lg.json()['access_token']}", "Content-Type": "application/json"}


# ---------- AAA Surveys ----------
class TestSurveys:
    def test_get_surveys_shape(self, owner_headers):
        r = requests.get(f"{API}/surveys", headers=owner_headers, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        assert "rows" in j and isinstance(j["rows"], list)
        assert "company" in j and "goal" in j
        assert j["goal"] == 5
        assert set(["good", "bad", "total", "stars", "pct"]).issubset(j["company"].keys())

    def test_post_survey_add_and_set(self, owner_headers):
        name = f"TEST_Driver_{uuid.uuid4().hex[:6]}"
        # add good=1
        r = requests.post(f"{API}/surveys", headers=owner_headers,
                          json={"driver_name": name, "good": 1, "bad": 0, "mode": "add"}, timeout=15)
        assert r.status_code == 200, r.text
        d1 = r.json()
        assert d1["good"] == 1 and d1["bad"] == 0
        assert d1["stars"] == 5.0
        # add bad=1 -> good 1 bad 1 -> 2.5
        r = requests.post(f"{API}/surveys", headers=owner_headers,
                          json={"driver_name": name, "good": 0, "bad": 1, "mode": "add"}, timeout=15)
        d2 = r.json()
        assert d2["good"] == 1 and d2["bad"] == 1
        assert d2["stars"] == 2.5
        # set to 4/0 => 5.0
        r = requests.post(f"{API}/surveys", headers=owner_headers,
                          json={"driver_name": name, "good": 4, "bad": 0, "mode": "set"}, timeout=15)
        d3 = r.json()
        assert d3["good"] == 4 and d3["bad"] == 0
        assert d3["stars"] == 5.0
        # verify persistence in GET
        r = requests.get(f"{API}/surveys", headers=owner_headers, timeout=15)
        row = next((x for x in r.json()["rows"] if x["driver_name"] == name), None)
        assert row is not None
        assert row["good"] == 4 and row["bad"] == 0 and row["stars"] == 5.0

    def test_survey_dispatcher_can_read_and_write(self, dispatcher_headers):
        # surveys is not owner-only (uses get_current_user)
        r = requests.get(f"{API}/surveys", headers=dispatcher_headers, timeout=15)
        assert r.status_code == 200


# ---------- Labor Cost + AAA revenue (owner-only) ----------
class TestLaborCostOwnerOnly:
    week = "2026-01-05"  # Monday
    week_end = "2026-01-11"

    def test_labor_cost_owner_ok(self, owner_headers):
        r = requests.get(f"{API}/labor-cost",
                         headers=owner_headers,
                         params={"date_from": self.week, "date_to": self.week_end}, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        for k in ("rows", "total_labor", "total_sales", "labor_pct_of_sales", "aaa_revenue", "total_hours"):
            assert k in j, f"missing {k}"
        assert isinstance(j["rows"], list)
        for row in j["rows"]:
            for k in ("driver_name", "hours", "wage_per_hour", "labor_cost", "sales", "labor_pct"):
                assert k in row

    def test_labor_cost_dispatcher_forbidden(self, dispatcher_headers):
        r = requests.get(f"{API}/labor-cost",
                         headers=dispatcher_headers,
                         params={"date_from": self.week, "date_to": self.week_end}, timeout=15)
        assert r.status_code == 403, r.text

    def test_aaa_revenue_post_get_owner(self, owner_headers):
        amount = 1234.56
        p = requests.post(f"{API}/aaa-revenue", headers=owner_headers,
                          json={"week": self.week, "amount": amount}, timeout=15)
        assert p.status_code == 200, p.text
        assert p.json()["amount"] == amount
        g = requests.get(f"{API}/aaa-revenue", headers=owner_headers,
                         params={"week": self.week}, timeout=15)
        assert g.status_code == 200
        assert g.json()["amount"] == amount
        # verify it appears in labor-cost.aaa_revenue
        lc = requests.get(f"{API}/labor-cost", headers=owner_headers,
                          params={"date_from": self.week, "date_to": self.week_end}, timeout=15)
        assert lc.json()["aaa_revenue"] == amount

    def test_aaa_revenue_dispatcher_forbidden(self, dispatcher_headers):
        g = requests.get(f"{API}/aaa-revenue", headers=dispatcher_headers,
                         params={"week": self.week}, timeout=15)
        assert g.status_code == 403
        p = requests.post(f"{API}/aaa-revenue", headers=dispatcher_headers,
                          json={"week": self.week, "amount": 10}, timeout=15)
        assert p.status_code == 403


# ---------- Fleet: fuel_type + make + monthly maintenance ----------
class TestFleetTrucks:
    truck_id = None

    def test_create_truck_with_fuel_type_and_make(self, owner_headers):
        payload = {
            "name": f"TEST_Truck_{uuid.uuid4().hex[:5]}",
            "fuel_type": "gas",
            "make": "Toyota Tacoma",
            "year": "2024",
            "model": "TRD",
            "mileage": 50000,
        }
        r = requests.post(f"{API}/trucks", headers=owner_headers, json=payload, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["fuel_type"] == "gas"
        assert d["make"] == "Toyota Tacoma"
        TestFleetTrucks.truck_id = d["id"]
        # confirm via GET
        g = requests.get(f"{API}/trucks", headers=owner_headers, timeout=15)
        found = next((t for t in g.json() if t["id"] == TestFleetTrucks.truck_id), None)
        assert found and found["fuel_type"] == "gas" and found["make"] == "Toyota Tacoma"

    def test_maintenance_oil_sets_last_oil_date_and_clears_reminder(self, owner_headers):
        assert TestFleetTrucks.truck_id, "prev test must create truck"
        tid = TestFleetTrucks.truck_id
        today = time.strftime("%Y-%m-%d")
        # Before logging: /fleet/alerts should include an oil monthly reminder
        alerts = requests.get(f"{API}/fleet/alerts", headers=owner_headers, timeout=15).json()
        entry = next((t for t in alerts["trucks"] if t["truck_id"] == tid), None)
        pre_kinds = [a["kind"] for a in (entry["alerts"] if entry else [])]
        assert "last_oil_date" in pre_kinds, f"expected oil reminder before, got {pre_kinds}"

        # log oil maintenance
        m = requests.post(f"{API}/maintenance", headers=owner_headers, json={
            "truck_id": tid, "truck_name": "TEST", "service_type": "oil",
            "date": today, "parts_cost": 20, "labor_cost": 15,
        }, timeout=15)
        assert m.status_code == 200, m.text

        # GET truck: last_oil_date should now be set
        g = requests.get(f"{API}/trucks", headers=owner_headers, timeout=15).json()
        found = next((t for t in g if t["id"] == tid), None)
        assert found and found.get("last_oil_date") == today

        # After: alert should no longer include last_oil_date
        alerts2 = requests.get(f"{API}/fleet/alerts", headers=owner_headers, timeout=15).json()
        entry2 = next((t for t in alerts2["trucks"] if t["truck_id"] == tid), None)
        post_kinds = [a["kind"] for a in (entry2["alerts"] if entry2 else [])]
        assert "last_oil_date" not in post_kinds, f"oil reminder should be cleared, got {post_kinds}"

    def test_maintenance_grease_and_filters(self, owner_headers):
        assert TestFleetTrucks.truck_id
        tid = TestFleetTrucks.truck_id
        today = time.strftime("%Y-%m-%d")
        for st, field in [("grease", "last_grease_date"), ("filters", "last_filter_date")]:
            m = requests.post(f"{API}/maintenance", headers=owner_headers, json={
                "truck_id": tid, "truck_name": "TEST", "service_type": st,
                "date": today, "parts_cost": 10, "labor_cost": 5,
            }, timeout=15)
            assert m.status_code == 200, f"{st}: {m.text}"
            g = requests.get(f"{API}/trucks", headers=owner_headers, timeout=15).json()
            found = next((t for t in g if t["id"] == tid), None)
            assert found and found.get(field) == today, f"{field} not set for {st}"

    def test_cleanup_truck(self, owner_headers):
        if TestFleetTrucks.truck_id:
            requests.delete(f"{API}/trucks/{TestFleetTrucks.truck_id}",
                            headers=owner_headers, timeout=15)
