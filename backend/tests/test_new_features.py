"""Tests for new features: fleet alerts, maintenance, storage yard, inspections, analytics extensions."""
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://amber-dispatch-app.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")
TOMORROW = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
YESTERDAY = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")
IN_20_DAYS = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d")
PAST_DATE = (datetime.now(timezone.utc) - timedelta(days=5)).strftime("%Y-%m-%d")


def H(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def owner_token():
    r = requests.post(f"{API}/auth/login", json={"pin": "9298"}, timeout=15)
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def dispatcher():
    o = requests.post(f"{API}/auth/login", json={"pin": "9298"}).json()["access_token"]
    h = H(o)
    pin = str(1000 + (uuid.uuid4().int % 8000))
    for _ in range(5):
        r = requests.post(f"{API}/staff", json={"name": f"TEST_dispnew_{pin}", "pin": pin, "role": "dispatcher"}, headers=h)
        if r.status_code == 200:
            break
        pin = str(1000 + (uuid.uuid4().int % 8000))
    assert r.status_code == 200, r.text
    sid = r.json()["id"]
    tok = requests.post(f"{API}/auth/login", json={"pin": pin}).json()["access_token"]
    yield {"token": tok, "id": sid}
    requests.delete(f"{API}/staff/{sid}", headers=h)


# ---------- TRUCKS: new fields ----------
class TestTruckExtendedFields:
    def test_truck_saves_new_fields(self, owner_token):
        h = H(owner_token)
        payload = {
            "name": f"TEST_TR_{uuid.uuid4().hex[:5]}",
            "engine_hours": 4500.5,
            "assigned_driver": "TestDriver",
            "insurance_expiry": IN_20_DAYS,
            "registration_expiry": TOMORROW,
            "dot_expiry": PAST_DATE,
            "next_service_date": IN_20_DAYS,
            "mileage": 90000,
            "oil_change_due_mileage": 85000,
        }
        r = requests.post(f"{API}/trucks", json=payload, headers=h)
        assert r.status_code == 200
        tid = r.json()["id"]
        # verify GET returns fields
        rows = requests.get(f"{API}/trucks", headers=h).json()
        got = next(t for t in rows if t["id"] == tid)
        assert got["engine_hours"] == 4500.5
        assert got["assigned_driver"] == "TestDriver"
        assert got["insurance_expiry"] == IN_20_DAYS
        assert got["dot_expiry"] == PAST_DATE
        # patch
        payload["engine_hours"] = 5000
        r = requests.patch(f"{API}/trucks/{tid}", json=payload, headers=h)
        assert r.status_code == 200 and r.json()["engine_hours"] == 5000
        # cleanup
        requests.delete(f"{API}/trucks/{tid}", headers=h)


# ---------- FLEET ALERTS ----------
class TestFleetAlerts:
    def test_alerts_include_oil_due_and_expiring_docs(self, owner_token):
        h = H(owner_token)
        payload = {
            "name": f"TEST_AL_{uuid.uuid4().hex[:5]}",
            "mileage": 90000,
            "oil_change_due_mileage": 85000,  # exceeded -> oil due
            "insurance_expiry": IN_20_DAYS,   # soon (<=30)
            "dot_expiry": PAST_DATE,          # expired
        }
        r = requests.post(f"{API}/trucks", json=payload, headers=h)
        tid = r.json()["id"]
        try:
            j = requests.get(f"{API}/fleet/alerts", headers=h).json()
            assert "count" in j and "trucks" in j
            mine = next((t for t in j["trucks"] if t["truck_id"] == tid), None)
            assert mine is not None, "Expected truck to have alerts"
            kinds = {(a["kind"], a["level"]) for a in mine["alerts"]}
            assert ("oil", "due") in kinds
            assert any(k == "insurance_expiry" and lvl == "soon" for k, lvl in kinds)
            assert any(k == "dot_expiry" and lvl == "expired" for k, lvl in kinds)
        finally:
            requests.delete(f"{API}/trucks/{tid}", headers=h)


# ---------- MAINTENANCE ----------
class TestMaintenance:
    def test_maintenance_creates_expense_and_updates_truck(self, owner_token):
        h = H(owner_token)
        # create truck
        truck = requests.post(f"{API}/trucks", json={"name": f"TEST_MT_{uuid.uuid4().hex[:4]}",
                                                     "mileage": 100000}, headers=h).json()
        tid = truck["id"]
        try:
            payload = {
                "truck_id": tid, "truck_name": truck["name"], "service_type": "oil",
                "date": TODAY, "mileage": 100500, "parts_cost": 30.0, "labor_cost": 20.0,
                "mechanic": "Bob", "notes": "regular oil change",
                "next_service_date": IN_20_DAYS,
            }
            r = requests.post(f"{API}/maintenance", json=payload, headers=h)
            assert r.status_code == 200, r.text
            m = r.json()
            mid = m["id"]
            assert m["total_cost"] == 50.0

            # expense auto-created
            exps = requests.get(f"{API}/expenses?date_from={TODAY}&date_to={TODAY}&truck_id={tid}", headers=h).json()
            assert any(e.get("source") == "maintenance" and e["amount"] == 50.0 and e["category"] == "oil" for e in exps), exps

            # truck updated
            t = next(x for x in requests.get(f"{API}/trucks", headers=h).json() if x["id"] == tid)
            assert t["last_service_date"] == TODAY
            assert t["mileage"] == 100500
            assert t["next_service_date"] == IN_20_DAYS

            # GET list
            lst = requests.get(f"{API}/maintenance?truck_id={tid}", headers=h).json()
            assert any(x["id"] == mid for x in lst)
            # owner sees costs
            row = next(x for x in lst if x["id"] == mid)
            assert row.get("parts_cost") == 30.0 and row.get("total_cost") == 50.0

            # cleanup maintenance
            r = requests.delete(f"{API}/maintenance/{mid}", headers=h)
            assert r.status_code == 200
            # cleanup expense manually (auto-created not auto-deleted)
            for e in exps:
                if e.get("source") == "maintenance":
                    requests.delete(f"{API}/expenses/{e['id']}", headers=h)
        finally:
            requests.delete(f"{API}/trucks/{tid}", headers=h)

    def test_dispatcher_cannot_see_costs(self, owner_token, dispatcher):
        oh = H(owner_token)
        truck = requests.post(f"{API}/trucks", json={"name": f"TEST_MTd_{uuid.uuid4().hex[:4]}"}, headers=oh).json()
        tid = truck["id"]
        m = requests.post(f"{API}/maintenance", json={"truck_id": tid, "truck_name": truck["name"],
                                                      "service_type": "tires", "date": TODAY,
                                                      "parts_cost": 200, "labor_cost": 50}, headers=oh).json()
        mid = m["id"]
        try:
            # dispatcher listing -> costs stripped
            lst = requests.get(f"{API}/maintenance?truck_id={tid}", headers=H(dispatcher["token"])).json()
            row = next(x for x in lst if x["id"] == mid)
            assert "parts_cost" not in row
            assert "labor_cost" not in row
            assert "total_cost" not in row
            # expenses -> 403 for dispatcher
            r = requests.get(f"{API}/expenses", headers=H(dispatcher["token"]))
            assert r.status_code == 403
        finally:
            requests.delete(f"{API}/maintenance/{mid}", headers=oh)
            # cleanup auto expense
            exps = requests.get(f"{API}/expenses?truck_id={tid}", headers=oh).json()
            for e in exps:
                requests.delete(f"{API}/expenses/{e['id']}", headers=oh)
            requests.delete(f"{API}/trucks/{tid}", headers=oh)

    def test_delete_maintenance_owner_only(self, owner_token, dispatcher):
        oh = H(owner_token)
        truck = requests.post(f"{API}/trucks", json={"name": f"TEST_MTdel_{uuid.uuid4().hex[:4]}"}, headers=oh).json()
        m = requests.post(f"{API}/maintenance", json={"truck_id": truck["id"], "truck_name": truck["name"],
                                                      "service_type": "repair", "date": TODAY,
                                                      "parts_cost": 10, "labor_cost": 5}, headers=oh).json()
        r = requests.delete(f"{API}/maintenance/{m['id']}", headers=H(dispatcher["token"]))
        assert r.status_code == 403
        requests.delete(f"{API}/maintenance/{m['id']}", headers=oh)
        for e in requests.get(f"{API}/expenses?truck_id={truck['id']}", headers=oh).json():
            requests.delete(f"{API}/expenses/{e['id']}", headers=oh)
        requests.delete(f"{API}/trucks/{truck['id']}", headers=oh)


# ---------- STORAGE YARD ----------
class TestStorage:
    def test_storage_lifecycle(self, owner_token):
        h = H(owner_token)
        # store 5 days ago
        five_ago = (datetime.now(timezone.utc) - timedelta(days=5)).strftime("%Y-%m-%d")
        payload = {"vehicle": "TEST_Honda", "plate": "ABC123", "vin": "1HGB", "location": "A1",
                   "entry_date": five_ago, "daily_rate": 25.0, "owner_name": "Joe",
                   "reason": "impound", "lien_status": "none"}
        r = requests.post(f"{API}/storage", json=payload, headers=h)
        assert r.status_code == 200
        s = r.json()
        sid = s["id"]
        try:
            # days_stored: 5 days elapsed + 1 (still stored) = 6
            assert s["days_stored"] >= 5
            assert s["accrued_fee"] == round(s["days_stored"] * 25.0, 2)

            # list w/ stored_count + accruing_total
            lst = requests.get(f"{API}/storage", headers=h).json()
            assert "stored_count" in lst and "accruing_total" in lst
            assert lst["stored_count"] >= 1
            assert lst["accruing_total"] >= s["accrued_fee"]

            # lien status update
            r = requests.patch(f"{API}/storage/{sid}", json={"lien_status": "notice_sent"}, headers=h)
            assert r.status_code == 200 and r.json()["lien_status"] == "notice_sent"

            # release
            r = requests.patch(f"{API}/storage/{sid}", json={"status": "released"}, headers=h)
            assert r.status_code == 200
            rel = r.json()
            assert rel["status"] == "released"
            assert rel["release_date"]  # non-empty
        finally:
            requests.delete(f"{API}/storage/{sid}", headers=h)

    def test_storage_delete_owner_only(self, owner_token, dispatcher):
        oh = H(owner_token)
        s = requests.post(f"{API}/storage", json={"vehicle": "TEST_D", "entry_date": TODAY,
                                                   "daily_rate": 10}, headers=oh).json()
        r = requests.delete(f"{API}/storage/{s['id']}", headers=H(dispatcher["token"]))
        assert r.status_code == 403
        requests.delete(f"{API}/storage/{s['id']}", headers=oh)


# ---------- SAFETY INSPECTIONS ----------
class TestInspections:
    def test_inspection_pass(self, owner_token):
        h = H(owner_token)
        items = {"Lights & signals": True, "Brakes": True, "Tires & wheels": True, "Horn": True,
                 "Mirrors": True, "Winch & cables": True, "Straps & chains": True,
                 "Fluid levels": True, "Emergency kit": True, "Clean cab": True}
        r = requests.post(f"{API}/inspections", json={"truck_name": "TEST_T", "driver_name": "TEST_D",
                                                       "date": TODAY, "items": items}, headers=h)
        assert r.status_code == 200
        j = r.json()
        assert j["passed"] is True
        assert j["failed_items"] == []
        requests.delete(f"{API}/inspections/{j['id']}", headers=h)

    def test_inspection_fail(self, owner_token):
        h = H(owner_token)
        items = {"Lights & signals": True, "Brakes": False, "Tires & wheels": True, "Horn": False,
                 "Mirrors": True, "Winch & cables": True, "Straps & chains": True,
                 "Fluid levels": True, "Emergency kit": True, "Clean cab": True}
        r = requests.post(f"{API}/inspections", json={"truck_name": "TEST_T2", "driver_name": "TEST_D",
                                                       "date": TODAY, "items": items}, headers=h)
        assert r.status_code == 200
        j = r.json()
        assert j["passed"] is False
        assert set(j["failed_items"]) == {"Brakes", "Horn"}
        # list has items key
        lst = requests.get(f"{API}/inspections?date_from={TODAY}&date_to={TODAY}", headers=h).json()
        assert "items" in lst and len(lst["items"]) == 10
        assert any(r["id"] == j["id"] for r in lst["rows"])
        requests.delete(f"{API}/inspections/{j['id']}", headers=h)


# ---------- ANALYTICS extensions ----------
class TestAnalyticsExtras:
    def test_analytics_new_panels_and_pnl(self, owner_token):
        h = H(owner_token)
        # create an entry to seed data
        e = requests.post(f"{API}/entries", json={"driver_name": "TEST_AN", "amount": 100,
                                                   "service": "Towing", "date": TODAY,
                                                   "entry_type": "cash_call"}, headers=h).json()
        requests.patch(f"{API}/entries/{e['id']}", json={"payment_method": "cash"}, headers=h)
        try:
            j = requests.get(f"{API}/analytics?period=month&date={TODAY}", headers=h).json()
            assert "by_driver" in j and isinstance(j["by_driver"], list)
            assert "by_service" in j and isinstance(j["by_service"], list)
            assert "unpaid_total" in j["totals"]
            assert "fleet_attention" in j
            assert j["pnl"] is not None
            assert "profit_margin" in j["pnl"]
            # verify our TEST_AN driver appears
            assert any(d["driver_name"] == "TEST_AN" for d in j["by_driver"])
            # verify Towing appears in by_service
            assert any(s["service"] == "Towing" for s in j["by_service"])
        finally:
            requests.delete(f"{API}/entries/{e['id']}", headers=h)
