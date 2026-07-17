"""Batch-2 features: custom analytics, reminders, scorecard, dashboard snapshot, fuel management."""
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://amber-dispatch-app.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


def H(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


def d(days):
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%d")


@pytest.fixture(scope="session")
def owner_token():
    r = requests.post(f"{API}/auth/login", json={"pin": "9298"}, timeout=15)
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def dispatcher(owner_token):
    oh = H(owner_token)
    pin = str(1000 + (uuid.uuid4().int % 8000))
    for _ in range(6):
        r = requests.post(f"{API}/staff",
                          json={"name": f"TEST_disp2_{pin}", "pin": pin, "role": "dispatcher"},
                          headers=oh)
        if r.status_code == 200:
            break
        pin = str(1000 + (uuid.uuid4().int % 8000))
    assert r.status_code == 200, r.text
    sid = r.json()["id"]
    tok = requests.post(f"{API}/auth/login", json={"pin": pin}).json()["access_token"]
    yield {"token": tok, "id": sid, "pin": pin}
    requests.delete(f"{API}/staff/{sid}", headers=oh)


# ---------------- Analytics custom range ----------------
class TestAnalyticsCustom:
    def test_custom_short_range_returns_per_day_series(self, owner_token):
        h = H(owner_token)
        df, dt = d(-6), TODAY  # 7 days -> per-day buckets
        r = requests.get(f"{API}/analytics", params={"period": "custom", "date_from": df, "date_to": dt},
                         headers=h)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["from"] == df and j["to"] == dt
        # per-day buckets: 7 entries
        assert len(j["series"]) == 7
        # required extension keys still present
        for k in ("by_driver", "by_service", "fleet_attention"):
            assert k in j
        assert "unpaid_total" in j["totals"]

    def test_custom_long_range_returns_monthly_buckets(self, owner_token):
        h = H(owner_token)
        df, dt = d(-120), TODAY  # >92 days -> monthly
        r = requests.get(f"{API}/analytics", params={"period": "custom", "date_from": df, "date_to": dt},
                         headers=h)
        assert r.status_code == 200
        j = r.json()
        # Should be <=5 monthly buckets, definitely not 121 per-day rows
        assert 3 <= len(j["series"]) <= 6, f"unexpected series len {len(j['series'])}"

    def test_custom_reversed_dates_are_swapped(self, owner_token):
        h = H(owner_token)
        df, dt = TODAY, d(-3)  # reversed
        r = requests.get(f"{API}/analytics", params={"period": "custom", "date_from": df, "date_to": dt},
                         headers=h)
        assert r.status_code == 200
        j = r.json()
        assert j["from"] <= j["to"]


# ---------------- Reminders ----------------
class TestReminders:
    def test_get_seeded_35_reminders(self, owner_token):
        r = requests.get(f"{API}/reminders", headers=H(owner_token))
        assert r.status_code == 200
        rows = r.json()
        assert isinstance(rows, list)
        assert len(rows) >= 35, f"expected >=35 seeded reminders, got {len(rows)}"
        cats = {row["category"] for row in rows}
        assert len(cats) >= 17, f"expected >=17 categories, got {len(cats)}: {cats}"
        # AAA present
        assert any("AAA" in c for c in cats)

    def test_owner_can_crud_reminder(self, owner_token):
        h = H(owner_token)
        r = requests.post(f"{API}/reminders",
                          json={"category": "TEST_CAT", "text": "TEST_reminder", "active": True},
                          headers=h)
        assert r.status_code == 200
        rid = r.json()["id"]
        assert r.json()["category"] == "TEST_CAT"

        # patch
        r = requests.patch(f"{API}/reminders/{rid}", json={"active": False, "text": "TEST_edit"}, headers=h)
        assert r.status_code == 200
        assert r.json()["active"] is False
        assert r.json()["text"] == "TEST_edit"

        # delete + verify gone
        r = requests.delete(f"{API}/reminders/{rid}", headers=h)
        assert r.status_code == 200
        rows = requests.get(f"{API}/reminders", headers=h).json()
        assert not any(x["id"] == rid for x in rows)

    def test_dispatcher_403_on_write(self, owner_token, dispatcher):
        dh = H(dispatcher["token"])
        # GET allowed
        r = requests.get(f"{API}/reminders", headers=dh)
        assert r.status_code == 200
        # POST forbidden
        r = requests.post(f"{API}/reminders", json={"category": "X", "text": "y"}, headers=dh)
        assert r.status_code == 403
        # Need a real id to test patch/delete forbidden
        oh = H(owner_token)
        rid = requests.post(f"{API}/reminders", json={"category": "TEST_CAT2", "text": "TEST"},
                            headers=oh).json()["id"]
        try:
            assert requests.patch(f"{API}/reminders/{rid}", json={"active": False}, headers=dh).status_code == 403
            assert requests.delete(f"{API}/reminders/{rid}", headers=dh).status_code == 403
        finally:
            requests.delete(f"{API}/reminders/{rid}", headers=oh)


# ---------------- Scorecard ----------------
class TestScorecard:
    def test_owner_post_and_get_scorecard(self, owner_token):
        h = H(owner_token)
        df, dt = d(-7), TODAY
        # save manual score
        payload = {"driver_name": "TEST_SCOREDRV", "date": TODAY,
                   "aaa_survey_score": 92, "on_time_pct": 95,
                   "response_time_min": 15, "damage_claims": 0,
                   "cleanliness_score": 88, "notes": "TEST_notes"}
        r = requests.post(f"{API}/scorecard", json=payload, headers=h)
        assert r.status_code == 200
        # also seed an entry so driver appears
        e = requests.post(f"{API}/entries", json={"driver_name": "TEST_SCOREDRV", "amount": 200,
                                                   "service": "Towing", "date": TODAY,
                                                   "entry_type": "cash_call"}, headers=h).json()
        try:
            r = requests.get(f"{API}/scorecard", params={"date_from": df, "date_to": dt}, headers=h)
            assert r.status_code == 200, r.text
            j = r.json()
            assert j["from"] == df and j["to"] == dt
            assert j["aaa_goal"] == 90
            assert "company_aaa" in j and "rows" in j
            row = next((x for x in j["rows"] if x["driver_name"] == "TEST_SCOREDRV"), None)
            assert row is not None, f"row not found in {[r['driver_name'] for r in j['rows']]}"
            assert row["aaa_survey_score"] == 92
            assert row["on_time_pct"] == 95
            assert row["revenue"] == 200
            assert row["calls"] == 1
        finally:
            requests.delete(f"{API}/entries/{e['id']}", headers=h)

    def test_dispatcher_can_get_but_not_post(self, owner_token, dispatcher):
        dh = H(dispatcher["token"])
        # GET allowed
        r = requests.get(f"{API}/scorecard", params={"date_from": d(-7), "date_to": TODAY}, headers=dh)
        assert r.status_code == 200
        # POST forbidden
        r = requests.post(f"{API}/scorecard",
                          json={"driver_name": "X", "aaa_survey_score": 80},
                          headers=dh)
        assert r.status_code == 403


# ---------------- Dashboard snapshot ----------------
class TestSnapshot:
    def test_snapshot_returns_expected_keys(self, owner_token):
        r = requests.get(f"{API}/dashboard/snapshot", headers=H(owner_token))
        assert r.status_code == 200
        j = r.json()
        for k in ("date", "sales", "calls", "unturned_cash", "fleet_attention",
                  "open_complaints", "clocked_in", "vehicles_on_lot"):
            assert k in j, f"snapshot missing {k}"
        assert isinstance(j["calls"], int)
        assert isinstance(j["sales"], (int, float))

    def test_snapshot_available_to_dispatcher(self, dispatcher):
        # dashboard snapshot uses get_current_user -> any auth OK
        r = requests.get(f"{API}/dashboard/snapshot", headers=H(dispatcher["token"]))
        assert r.status_code == 200


# ---------------- Fuel Management ----------------
class TestFuel:
    def test_seeded_fuel_sources(self, owner_token):
        r = requests.get(f"{API}/fuel/sources", headers=H(owner_token))
        assert r.status_code == 200
        srcs = r.json()
        names = {s["name"] for s in srcs}
        assert "On-site Tank" in names
        tank = next(s for s in srcs if s["name"] == "On-site Tank")
        assert tank["kind"] == "tank"
        assert tank["fuel_type"] == "diesel"
        assert tank["capacity"] == 1000

    def test_delivery_raises_tank_level_fill_lowers(self, owner_token):
        h = H(owner_token)
        # snapshot before
        before = requests.get(f"{API}/fuel/summary", headers=h).json()["tank"]["level"]

        # create a temp truck
        truck = requests.post(f"{API}/trucks", json={"name": f"TEST_FT_{uuid.uuid4().hex[:4]}"},
                              headers=h).json()
        tid = truck["id"]

        # delivery: +200 diesel into On-site Tank
        r_del = requests.post(f"{API}/fuel", json={
            "kind": "delivery", "source": "On-site Tank", "fuel_type": "diesel",
            "gallons": 200, "cost": 700, "date": TODAY,
        }, headers=h)
        assert r_del.status_code == 200
        delivery_id = r_del.json()["id"]

        # truck fill of 40 from tank at odometer 100
        r_f1 = requests.post(f"{API}/fuel", json={
            "kind": "fill", "source": "On-site Tank", "fuel_type": "diesel",
            "gallons": 40, "odometer": 100, "cost": 0, "date": TODAY,
            "truck_id": tid, "truck_name": truck["name"],
        }, headers=h)
        f1_id = r_f1.json()["id"]
        # second fill for MPG
        r_f2 = requests.post(f"{API}/fuel", json={
            "kind": "fill", "source": "On-site Tank", "fuel_type": "diesel",
            "gallons": 40, "odometer": 700, "cost": 0, "date": TODAY,
            "truck_id": tid, "truck_name": truck["name"],
        }, headers=h)
        f2_id = r_f2.json()["id"]

        try:
            summ = requests.get(f"{API}/fuel/summary", headers=h).json()
            expected_level_delta = 200 - 40 - 40
            # level should be greater than before by (delta) up to capacity cap
            assert summ["tank"]["capacity"] == 1000
            assert summ["tank"]["level"] >= min(1000, before + expected_level_delta) - 0.5
            assert summ["tank"]["pct"] > 0
            # low flag consistent
            assert summ["tank"]["low"] == (summ["tank"]["level"] < 1000 * 0.25)

            # MPG (600 miles / 40 gal on the 2nd fill) = 15.0
            mine = next((t for t in summ["trucks"] if t["truck_id"] == tid), None)
            assert mine is not None, "truck missing from summary.trucks"
            assert mine["mpg"] == 15.0
            assert mine["gallons"] == 80.0

            # delivery created an expense
            exps = requests.get(f"{API}/expenses",
                                params={"date_from": TODAY, "date_to": TODAY},
                                headers=h).json()
            del_exp = next((e for e in exps if e.get("source") == "fuel" and e.get("fuel_id") == delivery_id), None)
            assert del_exp is not None, "delivery did not create an expense"
            assert del_exp["amount"] == 700
            assert del_exp["category"] == "diesel"

            # fill from tank (cost=0) should NOT create expense
            fill_exp = [e for e in exps if e.get("source") == "fuel" and e.get("fuel_id") in (f1_id, f2_id)]
            assert fill_exp == [], f"tank fill should not create expense: {fill_exp}"
        finally:
            # cascade: delete fuel logs -> expense should also go away
            requests.delete(f"{API}/fuel/{delivery_id}", headers=h)
            exps = requests.get(f"{API}/expenses",
                                params={"date_from": TODAY, "date_to": TODAY},
                                headers=h).json()
            leftover = [e for e in exps if e.get("fuel_id") == delivery_id]
            assert leftover == [], f"expense not cascade-deleted: {leftover}"
            requests.delete(f"{API}/fuel/{f1_id}", headers=h)
            requests.delete(f"{API}/fuel/{f2_id}", headers=h)
            requests.delete(f"{API}/trucks/{tid}", headers=h)

    def test_station_paid_fill_creates_expense(self, owner_token):
        h = H(owner_token)
        truck = requests.post(f"{API}/trucks", json={"name": f"TEST_ST_{uuid.uuid4().hex[:4]}"},
                              headers=h).json()
        tid = truck["id"]
        r = requests.post(f"{API}/fuel", json={
            "kind": "fill", "source": "Amoco - W Court St", "fuel_type": "diesel",
            "gallons": 30, "cost": 120, "odometer": 5000, "date": TODAY,
            "truck_id": tid, "truck_name": truck["name"],
        }, headers=h)
        assert r.status_code == 200
        fid = r.json()["id"]
        try:
            exps = requests.get(f"{API}/expenses", params={"date_from": TODAY, "date_to": TODAY,
                                                            "truck_id": tid}, headers=h).json()
            hit = next((e for e in exps if e.get("source") == "fuel" and e.get("fuel_id") == fid), None)
            assert hit is not None
            assert hit["amount"] == 120
            assert hit["category"] == "diesel"
        finally:
            requests.delete(f"{API}/fuel/{fid}", headers=h)
            requests.delete(f"{API}/trucks/{tid}", headers=h)

    def test_theft_anomaly_detected(self, owner_token):
        h = H(owner_token)
        truck = requests.post(f"{API}/trucks", json={"name": f"TEST_AN_{uuid.uuid4().hex[:4]}"},
                              headers=h).json()
        tid = truck["id"]
        # 3 fills ~30gal then a big 80gal fill -> avg would push anomaly
        fills = []
        try:
            for i, (g, odo) in enumerate([(30, 100), (30, 400), (30, 700), (80, 1000)]):
                r = requests.post(f"{API}/fuel", json={
                    "kind": "fill", "source": "On-site Tank", "fuel_type": "diesel",
                    "gallons": g, "cost": 0, "odometer": odo, "date": TODAY,
                    "truck_id": tid, "truck_name": truck["name"],
                }, headers=h)
                fills.append(r.json()["id"])
            summ = requests.get(f"{API}/fuel/summary", headers=h).json()
            hit = [a for a in summ["anomalies"] if a["truck_name"] == truck["name"]]
            assert hit, f"expected anomaly for {truck['name']}: {summ['anomalies']}"
            assert hit[0]["gallons"] == 80.0
        finally:
            for fid in fills:
                requests.delete(f"{API}/fuel/{fid}", headers=h)
            requests.delete(f"{API}/trucks/{tid}", headers=h)

    def test_fuel_source_and_fuel_delete_owner_only(self, owner_token, dispatcher):
        oh = H(owner_token)
        dh = H(dispatcher["token"])
        # dispatcher cannot POST fuel source
        r = requests.post(f"{API}/fuel/sources",
                          json={"name": "TEST_SRC", "kind": "station", "fuel_type": "gas"},
                          headers=dh)
        assert r.status_code == 403
        # owner creates one
        r = requests.post(f"{API}/fuel/sources",
                          json={"name": f"TEST_SRC_{uuid.uuid4().hex[:4]}", "kind": "station", "fuel_type": "gas"},
                          headers=oh)
        assert r.status_code == 200
        src_id = r.json()["id"]
        # dispatcher cannot delete
        assert requests.delete(f"{API}/fuel/sources/{src_id}", headers=dh).status_code == 403
        assert requests.delete(f"{API}/fuel/sources/{src_id}", headers=oh).status_code == 200

        # dispatcher can add a fuel log (POST /fuel is not owner-only)
        r = requests.post(f"{API}/fuel", json={
            "kind": "fill", "source": "Amoco - W Court St", "fuel_type": "diesel",
            "gallons": 10, "cost": 40, "date": TODAY,
        }, headers=dh)
        assert r.status_code == 200
        fid = r.json()["id"]
        # dispatcher cannot delete fuel log
        assert requests.delete(f"{API}/fuel/{fid}", headers=dh).status_code == 403
        assert requests.delete(f"{API}/fuel/{fid}", headers=oh).status_code == 200
