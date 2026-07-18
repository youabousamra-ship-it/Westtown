"""Tests for PATCH /entries/{id} driver reassignment and service change.
Feature: dispatcher can reassign driver and change service on existing entry
without re-ringing. Empty driver_name must be ignored.
"""
import os
import pytest
import requests
from datetime import datetime, timezone

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
PIN = "9298"
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


@pytest.fixture(scope="module")
def token():
    r = requests.post(f"{BASE}/api/auth/login", json={"pin": PIN}, timeout=15)
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def H(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def entry_id(H):
    # Create cash call entry with ZZTEST_Ron, $100 cash, Towing
    body = {
        "driver_name": "ZZTEST_Ron",
        "amount": 100,
        "base_amount": 100,
        "service": "Towing",
        "entry_type": "cash_call",
        "date": TODAY,
        "shift": "day",
    }
    r = requests.post(f"{BASE}/api/entries", headers=H, json=body, timeout=15)
    assert r.status_code == 200, r.text
    eid = r.json()["id"]
    # mark cash + not turned in
    r2 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                        json={"payment_method": "cash"}, timeout=15)
    assert r2.status_code == 200
    yield eid
    # cleanup
    requests.delete(f"{BASE}/api/entries/{eid}", headers=H, timeout=15)


# ---------- Driver reassign ----------
class TestReassignDriver:
    def test_patch_driver_name_updates(self, H, entry_id):
        r = requests.patch(f"{BASE}/api/entries/{entry_id}", headers=H,
                           json={"driver_name": "ZZTEST_Mike"}, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["driver_name"] == "ZZTEST_Mike"
        # amount and service unchanged
        assert data["amount"] == 100
        assert data["service"] == "Towing"

    def test_get_reflects_change(self, H, entry_id):
        r = requests.get(f"{BASE}/api/entries", headers=H,
                         params={"date": TODAY, "shift": "all"}, timeout=15)
        assert r.status_code == 200
        rows = r.json()
        match = [e for e in rows if e["id"] == entry_id]
        assert match and match[0]["driver_name"] == "ZZTEST_Mike"

    def test_empty_driver_ignored(self, H, entry_id):
        # PATCH empty driver — should NOT wipe existing
        r = requests.patch(f"{BASE}/api/entries/{entry_id}", headers=H,
                           json={"driver_name": "   "}, timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data["driver_name"] == "ZZTEST_Mike", "empty driver should be ignored"

    def test_empty_string_driver_ignored(self, H, entry_id):
        r = requests.patch(f"{BASE}/api/entries/{entry_id}", headers=H,
                           json={"driver_name": ""}, timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data["driver_name"] == "ZZTEST_Mike"


# ---------- Service change ----------
class TestChangeService:
    def test_patch_service_updates(self, H, entry_id):
        r = requests.patch(f"{BASE}/api/entries/{entry_id}", headers=H,
                           json={"service": "Tire Change"}, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["service"] == "Tire Change"
        # driver unchanged (still ZZTEST_Mike from prior tests)
        assert data["driver_name"] == "ZZTEST_Mike"
        assert data["amount"] == 100

    def test_service_persists_on_get(self, H, entry_id):
        r = requests.get(f"{BASE}/api/entries", headers=H,
                         params={"date": TODAY, "shift": "all"}, timeout=15)
        rows = r.json()
        match = [e for e in rows if e["id"] == entry_id]
        assert match and match[0]["service"] == "Tire Change"

    def test_service_can_be_cleared_or_reset(self, H, entry_id):
        r = requests.patch(f"{BASE}/api/entries/{entry_id}", headers=H,
                           json={"service": "Jump Start"}, timeout=15)
        assert r.status_code == 200
        assert r.json()["service"] == "Jump Start"


# ---------- Summary regression: sale follows reassigned driver ----------
class TestSummaryFollowsReassignedDriver:
    def test_summary_attributes_to_new_driver(self, H, entry_id):
        # After reassign to ZZTEST_Mike (cash, not turned in), summary should
        # credit ZZTEST_Mike, not ZZTEST_Ron.
        r = requests.get(f"{BASE}/api/summary", headers=H,
                         params={"date": TODAY, "shift": "all"}, timeout=15)
        assert r.status_code == 200
        drivers = {d["driver_name"]: d for d in r.json()["drivers"]}
        assert "ZZTEST_Mike" in drivers, f"ZZTEST_Mike missing: {list(drivers.keys())}"
        assert drivers["ZZTEST_Mike"]["sales"] >= 100
        assert drivers["ZZTEST_Mike"]["owes"] >= 100
        # ZZTEST_Ron should not have this entry anymore
        if "ZZTEST_Ron" in drivers:
            # Nothing was created for Ron other than this entry — should be gone
            assert drivers["ZZTEST_Ron"]["sales"] == 0 or "ZZTEST_Ron" not in drivers


# ---------- Combined patch ----------
class TestCombinedPatch:
    def test_both_driver_and_service_at_once(self, H):
        # Create a fresh entry, patch driver+service together
        body = {
            "driver_name": "ZZTEST_Alpha", "amount": 50, "base_amount": 50,
            "service": "Lockout", "entry_type": "cash_call",
            "date": TODAY, "shift": "day",
        }
        r = requests.post(f"{BASE}/api/entries", headers=H, json=body, timeout=15)
        eid = r.json()["id"]
        try:
            r2 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"driver_name": "ZZTEST_Bravo",
                                      "service": "Fuel Delivery"}, timeout=15)
            assert r2.status_code == 200
            d = r2.json()
            assert d["driver_name"] == "ZZTEST_Bravo"
            assert d["service"] == "Fuel Delivery"
            assert d["amount"] == 50
        finally:
            requests.delete(f"{BASE}/api/entries/{eid}", headers=H, timeout=15)


# ---------- Regression: other PATCH fields still work after this change ----------
class TestPatchRegression:
    def test_amount_payment_turnin_still_work(self, H):
        body = {
            "driver_name": "ZZTEST_Reg", "amount": 80, "base_amount": 80,
            "service": "Towing", "entry_type": "cash_call",
            "date": TODAY, "shift": "day",
        }
        r = requests.post(f"{BASE}/api/entries", headers=H, json=body, timeout=15)
        eid = r.json()["id"]
        try:
            # amount edit
            r1 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"amount": 125}, timeout=15)
            assert r1.status_code == 200 and r1.json()["amount"] == 125
            # card + card_fee waive
            r2 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"payment_method": "card"}, timeout=15)
            assert r2.json()["payment_method"] == "card"
            r3 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"card_fee": False}, timeout=15)
            assert r3.json()["card_fee"] is False
            # reopen
            r4 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"status": "open"}, timeout=15)
            assert r4.json()["status"] == "open"
            assert r4.json()["payment_method"] is None
            # cash + turn in
            requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                           json={"payment_method": "cash"}, timeout=15)
            r5 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"turned_in": True}, timeout=15)
            assert r5.json()["turned_in"] is True
        finally:
            requests.delete(f"{BASE}/api/entries/{eid}", headers=H, timeout=15)


# ---------- Cleanup module-level ----------
def teardown_module(module):
    try:
        r = requests.post(f"{BASE}/api/auth/login", json={"pin": PIN}, timeout=15)
        H = {"Authorization": f"Bearer {r.json()['access_token']}"}
        rows = requests.get(f"{BASE}/api/entries", headers=H,
                            params={"date": TODAY, "shift": "all"}, timeout=15).json()
        for e in rows:
            if (e.get("driver_name") or "").startswith("ZZTEST_"):
                requests.delete(f"{BASE}/api/entries/{e['id']}", headers=H, timeout=15)
    except Exception:
        pass
