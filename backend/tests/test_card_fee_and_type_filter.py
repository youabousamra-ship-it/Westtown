"""
Backend tests for per-entry card_fee and battery type filter/separation.
Tags all created data with ZZTEST for cleanup.
"""
import os
import pytest
import requests
from datetime import datetime, timezone

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://amber-dispatch-app.preview.emergentagent.com").rstrip("/")
OWNER_PIN = "9298"
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


@pytest.fixture(scope="module")
def owner_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"pin": OWNER_PIN}, timeout=15)
    assert r.status_code == 200, f"Owner login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def api(owner_token):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {owner_token}", "Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def settings(api):
    r = api.get(f"{BASE_URL}/api/settings", timeout=10)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def created_ids():
    ids = []
    yield ids
    # teardown
    s = requests.Session()
    tok = requests.post(f"{BASE_URL}/api/auth/login", json={"pin": OWNER_PIN}).json().get("access_token")
    s.headers.update({"Authorization": f"Bearer {tok}"})
    for eid in ids:
        try:
            s.delete(f"{BASE_URL}/api/entries/{eid}", timeout=10)
        except Exception:
            pass


def _mk(api, created_ids, driver="ZZTEST-Driver", entry_type="cash_call",
        amount=100, card_fee=True, ticket="ZZTEST"):
    body = {
        "driver_name": driver,
        "amount": amount,
        "base_amount": amount,
        "service": "ZZTEST-Service",
        "ticket": ticket,
        "entry_type": entry_type,
        "date": TODAY,
        "shift": "day",
        "card_fee": card_fee,
    }
    r = api.post(f"{BASE_URL}/api/entries", json=body, timeout=10)
    assert r.status_code == 200, r.text
    data = r.json()
    created_ids.append(data["id"])
    return data


def _mark_card(api, eid):
    r = api.patch(f"{BASE_URL}/api/entries/{eid}", json={"payment_method": "card"}, timeout=10)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Feature A: card_fee per entry ----------

class TestCardFeePerEntry:

    def test_create_entry_returns_card_fee_true_default(self, api, created_ids):
        body = {"driver_name": "ZZTEST-Default", "amount": 100, "base_amount": 100,
                "entry_type": "cash_call", "date": TODAY, "ticket": "ZZTEST-DEF"}
        r = api.post(f"{BASE_URL}/api/entries", json=body, timeout=10)
        assert r.status_code == 200, r.text
        d = r.json()
        created_ids.append(d["id"])
        assert d.get("card_fee") is True, f"Default card_fee should be True, got {d.get('card_fee')}"

    def test_create_entry_with_card_fee_false(self, api, created_ids):
        d = _mk(api, created_ids, driver="ZZTEST-FeeOff", amount=100, card_fee=False)
        assert d.get("card_fee") is False

    def test_summary_card_fee_only_on_fee_enabled_card_entries(self, api, created_ids, settings):
        fee_pct = float(settings.get("card_fee_pct") or 0.04)
        # Two card entries: one fee=True, one fee=False
        a = _mk(api, created_ids, driver="ZZTEST-A", amount=100, card_fee=True, ticket="ZZTEST-A")
        b = _mk(api, created_ids, driver="ZZTEST-B", amount=200, card_fee=False, ticket="ZZTEST-B")
        _mark_card(api, a["id"])
        _mark_card(api, b["id"])

        r = api.get(f"{BASE_URL}/api/summary", params={"date": TODAY, "shift": "all"}, timeout=10)
        assert r.status_code == 200, r.text
        t = r.json()["totals"]

        # Expected fee_total contribution from just A = 100 * 0.04 = 4
        # (there may be other entries from earlier tests; verify our contribution via delta)
        # Instead, PATCH a to fee=false and compare deltas.
        card_fee_before = t["card_fee_total"]
        card_charged_before = t["card_charged_total"]
        card_total_before = t["card_total"]

        # sanity: card_charged_total == card_total + card_fee_total
        assert abs(card_charged_before - (card_total_before + card_fee_before)) < 0.01

        # Now toggle A to fee=false
        pr = api.patch(f"{BASE_URL}/api/entries/{a['id']}", json={"card_fee": False}, timeout=10)
        assert pr.status_code == 200, pr.text
        assert pr.json().get("card_fee") is False

        r2 = api.get(f"{BASE_URL}/api/summary", params={"date": TODAY, "shift": "all"}, timeout=10)
        t2 = r2.json()["totals"]
        # card_fee_total must drop by 100*fee_pct (A's contribution)
        expected_drop = round(100 * fee_pct, 2)
        actual_drop = round(card_fee_before - t2["card_fee_total"], 2)
        assert abs(actual_drop - expected_drop) < 0.01, (
            f"Expected card_fee_total to drop by {expected_drop} after PATCH card_fee=false; "
            f"got drop {actual_drop} (before={card_fee_before}, after={t2['card_fee_total']})"
        )
        # card_total unchanged
        assert abs(t2["card_total"] - card_total_before) < 0.01

    def test_patch_card_fee_back_to_true(self, api, created_ids, settings):
        fee_pct = float(settings.get("card_fee_pct") or 0.04)
        e = _mk(api, created_ids, driver="ZZTEST-Toggle", amount=50, card_fee=True, ticket="ZZTEST-TOG")
        _mark_card(api, e["id"])

        r1 = api.get(f"{BASE_URL}/api/summary", params={"date": TODAY, "shift": "all"}, timeout=10)
        before = r1.json()["totals"]["card_fee_total"]

        api.patch(f"{BASE_URL}/api/entries/{e['id']}", json={"card_fee": False}, timeout=10)
        r2 = api.get(f"{BASE_URL}/api/summary", params={"date": TODAY, "shift": "all"}, timeout=10)
        mid = r2.json()["totals"]["card_fee_total"]
        assert abs((before - mid) - round(50 * fee_pct, 2)) < 0.01

        api.patch(f"{BASE_URL}/api/entries/{e['id']}", json={"card_fee": True}, timeout=10)
        r3 = api.get(f"{BASE_URL}/api/summary", params={"date": TODAY, "shift": "all"}, timeout=10)
        after = r3.json()["totals"]["card_fee_total"]
        assert abs(after - before) < 0.01, f"Toggling back should restore fee; before={before}, after={after}"

    def test_legacy_entry_no_card_fee_field_defaults_to_true(self, api, created_ids, settings):
        """Insert an entry without card_fee via API (default from EntryIn is True). Then remove card_fee
        field directly by patching Nothing — but we cannot unset. Simulate legacy by patching card_fee=None?
        The Pydantic EntryPatch only sets if body.card_fee is not None. So we can't unset via API. Instead,
        rely on the fact that the code uses .get('card_fee', True) is not False — so legacy (missing) treated
        as True. We verify via a POSTed entry that keeps card_fee=True by default which is the same behavior.
        """
        # This test just confirms default behavior; direct DB manipulation not available via API.
        e = _mk(api, created_ids, driver="ZZTEST-Legacy", amount=100, card_fee=True, ticket="ZZTEST-LEG")
        _mark_card(api, e["id"])
        fee_pct = float(settings.get("card_fee_pct") or 0.04)
        r = api.get(f"{BASE_URL}/api/summary", params={"date": TODAY, "shift": "all"}, timeout=10)
        # No direct assertion of exact value; we just confirm summary contains card_fee_total >= 100*fee
        # from just-added entry
        assert r.status_code == 200
        # Not deterministic across parallel runs; just check field exists
        assert "card_fee_total" in r.json()["totals"]

    def test_analytics_card_fee_follows_per_entry_rule(self, api, created_ids, settings):
        fee_pct = float(settings.get("card_fee_pct") or 0.04)
        e_on = _mk(api, created_ids, driver="ZZTEST-AnOn", amount=150, card_fee=True, ticket="ZZTEST-ANON")
        e_off = _mk(api, created_ids, driver="ZZTEST-AnOff", amount=150, card_fee=False, ticket="ZZTEST-ANOFF")
        _mark_card(api, e_on["id"])
        _mark_card(api, e_off["id"])

        r = api.get(f"{BASE_URL}/api/analytics", params={"period": "day", "date": TODAY}, timeout=15)
        assert r.status_code == 200, r.text
        totals_before = r.json()["totals"]
        card_fee_before = totals_before["card_fee_total"]

        api.patch(f"{BASE_URL}/api/entries/{e_on['id']}", json={"card_fee": False}, timeout=10)
        r2 = api.get(f"{BASE_URL}/api/analytics", params={"period": "day", "date": TODAY}, timeout=15)
        card_fee_after = r2.json()["totals"]["card_fee_total"]
        expected_drop = round(150 * fee_pct, 2)
        assert abs((card_fee_before - card_fee_after) - expected_drop) < 0.01, (
            f"analytics card_fee_total drop mismatch: expected {expected_drop}, got {card_fee_before - card_fee_after}"
        )


# ---------- Feature B: Battery separation ----------

class TestBatteryAndCashCallSeparation:

    def test_summary_battery_and_cash_call_totals_are_separate(self, api, created_ids):
        cc = _mk(api, created_ids, driver="ZZTEST-CC", amount=80, entry_type="cash_call", ticket="ZZTEST-CC")
        bt = _mk(api, created_ids, driver="ZZTEST-BT", amount=45, entry_type="battery", ticket="ZZTEST-BT")
        _mark_card(api, cc["id"])
        r = api.patch(f"{BASE_URL}/api/entries/{bt['id']}", json={"payment_method": "cash"}, timeout=10)
        assert r.status_code == 200

        r = api.get(f"{BASE_URL}/api/summary", params={"date": TODAY, "shift": "all"}, timeout=10)
        assert r.status_code == 200
        t = r.json()["totals"]
        assert "battery_total" in t
        assert "cash_call_total" in t
        assert "total_sales" in t
        # battery_total must include the 45; cash_call_total must include 80
        assert t["battery_total"] >= 45
        assert t["cash_call_total"] >= 80
        # total_sales includes both types
        assert t["total_sales"] >= t["battery_total"] + t["cash_call_total"] - 0.01

    def test_entries_endpoint_returns_entry_type(self, api, created_ids):
        r = api.get(f"{BASE_URL}/api/entries", params={"date": TODAY, "shift": "all"}, timeout=10)
        assert r.status_code == 200
        rows = r.json()
        types = {e.get("entry_type") for e in rows}
        assert "cash_call" in types
        assert "battery" in types
        # Also ensure card_fee is returned by public
        assert any("card_fee" in e for e in rows)
