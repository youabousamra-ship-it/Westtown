"""Tests for reassignment AUDIT TRAIL on PATCH /entries/{id}.

Feature: when the driver_name is changed via PATCH, record a history entry
{from, to, reason, at, by} in `reassignments`. Empty reason allowed. Patching
the same driver again must NOT add a new record. Non-driver PATCHes must NOT
touch the reassignments list. entry_public should return `reassignments`.
"""
import os
import pytest
import requests
from datetime import datetime, timezone

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
PIN = "9298"


def _server_today(H):
    # Use whatever the backend considers "today" by picking one recent entry
    # or fall back to UTC-based today. Feature spec says server today=2026-07-21
    # in this preview, but code uses UTC now; we'll just use UTC today.
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


@pytest.fixture(scope="module")
def H():
    r = requests.post(f"{BASE}/api/auth/login", json={"pin": PIN}, timeout=15)
    assert r.status_code == 200, r.text
    tok = r.json()["access_token"]
    owner_name = r.json()["user"]["name"]
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json",
            "X-Owner-Name": owner_name}


@pytest.fixture(scope="module")
def owner_name(H):
    return H.get("X-Owner-Name", "Owner 1")


@pytest.fixture(scope="module")
def today(H):
    return _server_today(H)


def _cleanup(H, today):
    try:
        rows = requests.get(f"{BASE}/api/entries",
                            headers=H, params={"date": today, "shift": "all"},
                            timeout=15).json()
        for e in rows:
            if (e.get("driver_name") or "").startswith("ZZTEST_") or \
               any((r.get("from", "").startswith("ZZTEST_") or r.get("to", "").startswith("ZZTEST_"))
                   for r in (e.get("reassignments") or [])):
                requests.delete(f"{BASE}/api/entries/{e['id']}", headers=H, timeout=15)
    except Exception:
        pass


# ---------- Core audit trail flow ----------
class TestReassignmentAuditTrail:
    """Full lifecycle matching the review-request scenario."""

    def test_full_audit_trail_lifecycle(self, H, owner_name, today):
        # Step 1: create cash call ZZTEST_Ron $100
        body = {
            "driver_name": "ZZTEST_Ron", "amount": 100, "base_amount": 100,
            "service": "Towing", "entry_type": "cash_call",
            "date": today, "shift": "day",
        }
        r = requests.post(f"{BASE}/api/entries", headers=H, json=body, timeout=15)
        assert r.status_code == 200, r.text
        e = r.json()
        eid = e["id"]

        try:
            assert e["driver_name"] == "ZZTEST_Ron"
            # Newly-created entry: reassignments should be missing or empty list
            assert not e.get("reassignments")

            # Step 2: PATCH to ZZTEST_Mike with reason "Truck down"
            r2 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"driver_name": "ZZTEST_Mike",
                                      "reassign_reason": "Truck down"}, timeout=15)
            assert r2.status_code == 200, r2.text
            d2 = r2.json()
            assert d2["driver_name"] == "ZZTEST_Mike"
            ra = d2.get("reassignments") or []
            assert len(ra) == 1, f"expected 1 reassignment, got {ra}"
            rec = ra[0]
            assert rec["from"] == "ZZTEST_Ron"
            assert rec["to"] == "ZZTEST_Mike"
            assert rec["reason"] == "Truck down"
            assert rec["by"] == owner_name
            # `at` should be an ISO datetime string
            assert isinstance(rec.get("at"), str) and "T" in rec["at"]
            # sanity: parseable
            datetime.fromisoformat(rec["at"].replace("Z", "+00:00"))

            # Step 3: PATCH again to ZZTEST_Alex with EMPTY reason → still records
            r3 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"driver_name": "ZZTEST_Alex",
                                      "reassign_reason": ""}, timeout=15)
            assert r3.status_code == 200, r3.text
            d3 = r3.json()
            assert d3["driver_name"] == "ZZTEST_Alex"
            ra = d3.get("reassignments") or []
            assert len(ra) == 2, f"expected 2 reassignments, got {len(ra)}"
            rec2 = ra[1]
            assert rec2["from"] == "ZZTEST_Mike"
            assert rec2["to"] == "ZZTEST_Alex"
            assert rec2["reason"] == "", f"expected empty reason, got {rec2['reason']!r}"
            assert rec2["by"] == owner_name

            # Step 4: PATCH SAME driver again → NO new record
            r4 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"driver_name": "ZZTEST_Alex"}, timeout=15)
            assert r4.status_code == 200, r4.text
            d4 = r4.json()
            assert d4["driver_name"] == "ZZTEST_Alex"
            ra = d4.get("reassignments") or []
            assert len(ra) == 2, f"same-driver patch should NOT add a record, got {len(ra)}"

            # Step 5: GET /entries returns the entry with reassignments preserved
            listing = requests.get(f"{BASE}/api/entries", headers=H,
                                   params={"date": today, "shift": "all"},
                                   timeout=15).json()
            match = [e for e in listing if e["id"] == eid]
            assert match, "entry missing from GET /entries"
            gra = match[0].get("reassignments") or []
            assert len(gra) == 2
            assert gra[0]["from"] == "ZZTEST_Ron" and gra[0]["to"] == "ZZTEST_Mike"
            assert gra[1]["from"] == "ZZTEST_Mike" and gra[1]["to"] == "ZZTEST_Alex"

        finally:
            requests.delete(f"{BASE}/api/entries/{eid}", headers=H, timeout=15)


# ---------- Non-driver PATCHes must NOT add records ----------
class TestNonDriverPatchesDoNotTouchHistory:
    def test_non_driver_patches_no_history(self, H, today):
        body = {
            "driver_name": "ZZTEST_Solo", "amount": 60, "base_amount": 60,
            "service": "Towing", "entry_type": "cash_call",
            "date": today, "shift": "day",
        }
        r = requests.post(f"{BASE}/api/entries", headers=H, json=body, timeout=15)
        eid = r.json()["id"]
        try:
            # amount change
            r1 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"amount": 88.5}, timeout=15)
            assert r1.status_code == 200
            assert not (r1.json().get("reassignments") or []), \
                "amount PATCH must not add reassignment"
            # payment_method
            r2 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"payment_method": "card"}, timeout=15)
            assert r2.status_code == 200
            assert not (r2.json().get("reassignments") or [])
            # service change
            r3 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"service": "Lockout"}, timeout=15)
            assert r3.status_code == 200
            assert not (r3.json().get("reassignments") or [])
            # card_fee toggle
            r4 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                json={"card_fee": False}, timeout=15)
            assert r4.status_code == 200
            assert not (r4.json().get("reassignments") or [])
        finally:
            requests.delete(f"{BASE}/api/entries/{eid}", headers=H, timeout=15)


# ---------- Empty / whitespace driver name should NOT add record ----------
class TestEmptyDriverNoRecord:
    def test_empty_driver_no_record(self, H, today):
        body = {
            "driver_name": "ZZTEST_Keep", "amount": 40, "base_amount": 40,
            "service": "Towing", "entry_type": "cash_call",
            "date": today, "shift": "day",
        }
        r = requests.post(f"{BASE}/api/entries", headers=H, json=body, timeout=15)
        eid = r.json()["id"]
        try:
            for name in ("", "   "):
                r1 = requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                                    json={"driver_name": name,
                                          "reassign_reason": "should-be-ignored"},
                                    timeout=15)
                assert r1.status_code == 200
                d = r1.json()
                assert d["driver_name"] == "ZZTEST_Keep"
                assert not (d.get("reassignments") or [])
        finally:
            requests.delete(f"{BASE}/api/entries/{eid}", headers=H, timeout=15)


# ---------- Summary/balances follow the CURRENT driver ----------
class TestSummaryFollowsCurrentDriver:
    def test_owed_follows_new_driver(self, H, today):
        body = {
            "driver_name": "ZZTEST_A", "amount": 120, "base_amount": 120,
            "service": "Towing", "entry_type": "cash_call",
            "date": today, "shift": "day",
        }
        r = requests.post(f"{BASE}/api/entries", headers=H, json=body, timeout=15)
        eid = r.json()["id"]
        try:
            requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                           json={"payment_method": "cash"}, timeout=15)
            requests.patch(f"{BASE}/api/entries/{eid}", headers=H,
                           json={"driver_name": "ZZTEST_B",
                                 "reassign_reason": "Closer unit"}, timeout=15)
            summ = requests.get(f"{BASE}/api/summary", headers=H,
                                params={"date": today, "shift": "all"},
                                timeout=15).json()
            drivers = {d["driver_name"]: d for d in summ["drivers"]}
            assert "ZZTEST_B" in drivers
            assert drivers["ZZTEST_B"]["sales"] >= 120
            assert drivers["ZZTEST_B"]["owes"] >= 120
            if "ZZTEST_A" in drivers:
                # A must not still be credited for this entry
                assert drivers["ZZTEST_A"]["sales"] == 0 or "ZZTEST_A" not in drivers
        finally:
            requests.delete(f"{BASE}/api/entries/{eid}", headers=H, timeout=15)


def teardown_module(module):
    try:
        r = requests.post(f"{BASE}/api/auth/login", json={"pin": PIN}, timeout=15)
        tok = r.json()["access_token"]
        H = {"Authorization": f"Bearer {tok}"}
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        _cleanup(H, today)
    except Exception:
        pass
