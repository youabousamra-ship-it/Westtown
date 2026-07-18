"""
Regression tests for the behavior-neutral DB-side filter optimization in
core._customer_history():
    entries with customer_phone in ("", None) are now excluded at the Mongo layer
    ({'customer_phone': {'$nin': ['', None]}}) instead of being fetched then filtered
    in Python.

Endpoints exercised:
    GET  /api/customers/lookup?phone=...
    POST /api/customers  +  GET /api/customers/{cid}
    GET  /api/summary?date=...
    GET  /api/analytics?period=day&date=...
    POST /api/entries  (with & without customer_phone)

All ZZTEST_* seed data cleaned in teardown.
"""
import os
from datetime import datetime, timezone, timedelta

import pytest
import requests

# ------------- base url -------------
BASE = os.environ.get("EXPO_PUBLIC_BACKEND_URL")
if not BASE:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                BASE = line.split("=", 1)[1].strip().strip('"')
                break
BASE = (BASE or "").rstrip("/")
assert BASE, "EXPO_PUBLIC_BACKEND_URL not resolvable"
API = f"{BASE}/api"

TODAY = datetime.now(timezone.utc).date().isoformat()
PAST_DATE = (datetime.now(timezone.utc).date() - timedelta(days=3)).isoformat()

# Two ZZTEST customers-worth of phones
PHONE_STORED = "810-555-1212"   # same customer, stored formatted
PHONE_QUERY = "8105551212"      # normalized (digits only)
PHONE_OTHER = "313-555-9876"    # different customer
PHONE_UNUSED = "9995551234"     # no entries at all

DRIVER = "ZZTEST_DRIVER_CH"

_created = {"entries": [], "customers": []}


@pytest.fixture(scope="module")
def H():
    r = requests.post(f"{API}/auth/login", json={"pin": "9298"}, timeout=15)
    assert r.status_code == 200, r.text
    tok = r.json()["access_token"]
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


@pytest.fixture(scope="module", autouse=True)
def _cleanup(H):
    yield
    for eid in _created["entries"]:
        requests.delete(f"{API}/entries/{eid}", headers=H, timeout=15)
    for cid in _created["customers"]:
        requests.delete(f"{API}/customers/{cid}", headers=H, timeout=15)


def _mk_entry(H, phone, amount, date, ticket):
    body = {
        "driver_name": DRIVER,
        "base_amount": amount,
        "service": "Towing", "provider": "Private",
        "customer_phone": phone,
        "ticket": ticket, "entry_type": "cash_call",
        "date": date, "shift": "day",
    }
    r = requests.post(f"{API}/entries", headers=H, json=body, timeout=15)
    assert r.status_code == 200, r.text
    j = r.json()
    _created["entries"].append(j["id"])
    return j


# --------------------------------------------------------------------------
# Seed dataset once for the module
# --------------------------------------------------------------------------
@pytest.fixture(scope="module")
def seeded(H):
    # Two entries for the SAME customer (different dates)
    e1 = _mk_entry(H, PHONE_STORED, 125.0, TODAY, "ZZTEST_CH_1")   # today
    e2 = _mk_entry(H, PHONE_STORED, 275.5, PAST_DATE, "ZZTEST_CH_2")  # past
    # One entry for a DIFFERENT customer phone
    e3 = _mk_entry(H, PHONE_OTHER, 90.0, TODAY, "ZZTEST_CH_3")
    # One entry with NO phone (should be excluded from customer history everywhere)
    e4 = _mk_entry(H, "", 60.0, TODAY, "ZZTEST_CH_4")
    return {"e1": e1, "e2": e2, "e3": e3, "e4": e4}


# --------------------------------------------------------------------------
# 1) /api/customers/lookup — happy path with two entries for same phone
# --------------------------------------------------------------------------
class TestCustomerLookup:
    def test_lookup_same_phone_two_calls(self, H, seeded):
        r = requests.get(f"{API}/customers/lookup", headers=H,
                         params={"phone": PHONE_QUERY}, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        stats = j["stats"]
        # stats.calls must equal 2 (only the two entries with matching phone)
        assert stats["calls"] == 2, f"expected 2 calls, got {stats}"
        # total_spent = 125 + 275.5 = 400.5 (server may have added card_fee; use recorded amounts)
        recorded_total = round(
            float(seeded["e1"]["amount"]) + float(seeded["e2"]["amount"]), 2
        )
        assert abs(stats["total_spent"] - recorded_total) < 0.05, \
            f"total_spent {stats['total_spent']} != sum recorded {recorded_total}"
        # last_call is the most recent date (today)
        assert stats["last_call"] == TODAY, f"last_call {stats['last_call']} != {TODAY}"
        # recent[] should reflect the entries (max 5, both included)
        recent_tickets = {e["ticket"] for e in j.get("recent", [])}
        assert "ZZTEST_CH_1" in recent_tickets and "ZZTEST_CH_2" in recent_tickets
        # the DIFFERENT-phone entry MUST NOT appear
        assert "ZZTEST_CH_3" not in recent_tickets
        # the NO-phone entry MUST NOT appear
        assert "ZZTEST_CH_4" not in recent_tickets

    def test_lookup_phone_format_normalization(self, H, seeded):
        """Query with a different formatted string; must still match stored value."""
        r = requests.get(f"{API}/customers/lookup", headers=H,
                         params={"phone": "(810) 555-1212"}, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json()["stats"]["calls"] == 2

    def test_lookup_unused_phone_returns_zero(self, H, seeded):
        r = requests.get(f"{API}/customers/lookup", headers=H,
                         params={"phone": PHONE_UNUSED}, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["stats"] == {"calls": 0, "total_spent": 0.0, "last_call": ""}
        assert j["recent"] == []
        assert j["customer"] is None

    def test_lookup_short_input_returns_empty(self, H):
        """Guard: <7 digits shortcuts to empty (routers/crm.py logic)."""
        r = requests.get(f"{API}/customers/lookup", headers=H,
                         params={"phone": "123"}, timeout=15)
        assert r.status_code == 200
        j = r.json()
        assert j["stats"]["calls"] == 0


# --------------------------------------------------------------------------
# 2) /api/customers/{cid} detail history reflects entries by phone
# --------------------------------------------------------------------------
class TestCustomerDetail:
    def test_customer_detail_history(self, H, seeded):
        # create a CRM customer sharing PHONE_STORED
        r = requests.post(f"{API}/customers", headers=H, json={
            "name": "ZZTEST Regular Customer",
            "ctype": "retail",
            "phone": PHONE_STORED,
        }, timeout=15)
        assert r.status_code == 200, r.text
        c = r.json()
        _created["customers"].append(c["id"])

        r = requests.get(f"{API}/customers/{c['id']}", headers=H, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["customer"]["id"] == c["id"]
        # stats: 2 entries, sum, last_call today
        assert j["stats"]["calls"] == 2, j["stats"]
        recorded_total = round(
            float(seeded["e1"]["amount"]) + float(seeded["e2"]["amount"]), 2
        )
        assert abs(j["stats"]["total_spent"] - recorded_total) < 0.05
        assert j["stats"]["last_call"] == TODAY
        # history contains our two entries and NOT the no-phone one
        tickets = {e["ticket"] for e in j.get("history", [])}
        assert "ZZTEST_CH_1" in tickets and "ZZTEST_CH_2" in tickets
        assert "ZZTEST_CH_4" not in tickets
        assert "ZZTEST_CH_3" not in tickets


# --------------------------------------------------------------------------
# 3) Regression: /summary and /analytics unaffected — no-phone entries still counted
# --------------------------------------------------------------------------
class TestSummaryAnalyticsRegression:
    def test_summary_includes_no_phone_entries(self, H, seeded):
        """Entries without customer_phone MUST still show up in /summary math."""
        r = requests.get(f"{API}/summary", headers=H,
                         params={"date": TODAY, "shift": "all"}, timeout=15)
        assert r.status_code == 200, r.text
        j = r.json()
        drivers = {d["driver_name"]: d for d in j.get("drivers", [])}
        assert DRIVER in drivers, f"{DRIVER} missing from /summary drivers"
        # today: e1 (with phone), e3 (different phone), e4 (NO phone) all under DRIVER
        min_expected = round(
            float(seeded["e1"]["amount"])
            + float(seeded["e3"]["amount"])
            + float(seeded["e4"]["amount"]), 2
        )
        assert drivers[DRIVER]["sales"] >= min_expected - 0.05, \
            f"/summary driver sales {drivers[DRIVER]['sales']} does not include no-phone entry (expected >= {min_expected})"

    def test_analytics_day_totals_include_no_phone(self, H, seeded):
        r = requests.get(f"{API}/analytics", headers=H,
                         params={"period": "day", "date": TODAY}, timeout=20)
        assert r.status_code == 200, r.text
        j = r.json()
        drivers = {d["driver_name"]: d for d in j.get("by_driver", [])}
        assert DRIVER in drivers, f"{DRIVER} missing from analytics by_driver"
        row = drivers[DRIVER]
        assert row["calls"] >= 3, f"expected >=3 calls for {DRIVER}, got {row['calls']}"
        min_expected = round(
            float(seeded["e1"]["amount"])
            + float(seeded["e3"]["amount"])
            + float(seeded["e4"]["amount"]), 2
        )
        assert row["sales"] >= min_expected - 0.05, \
            f"driver sales {row['sales']} does not include no-phone entry (expected >= {min_expected})"

    def test_analytics_month_includes_past_dated_entry(self, H, seeded):
        """The PAST_DATE entry should show up in month totals if the past date is in current month."""
        r = requests.get(f"{API}/analytics", headers=H,
                         params={"period": "month", "date": TODAY}, timeout=20)
        assert r.status_code == 200, r.text
        j = r.json()
        s = datetime.strptime(j["from"], "%Y-%m-%d").date()
        past = datetime.strptime(PAST_DATE, "%Y-%m-%d").date()
        if past >= s:
            # our driver's month calls should be >= 4 (e1, e2, e3, e4)
            drivers = {d["driver_name"]: d for d in j.get("by_driver", [])}
            assert DRIVER in drivers
            assert drivers[DRIVER]["calls"] >= 4
