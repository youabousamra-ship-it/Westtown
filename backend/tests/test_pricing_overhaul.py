"""
Backend regression tests for the Dynamic Pricing & Fee Overhaul (Batch 8).

Covers:
- POST /api/entries: itemized fields -> backend computes deadhead_amount,
  subtotal, tax_amount, amount
- Battery entries: legacy amount-only path (no base, no add-ons, no tax)
- GET /api/summary: card_fee_total, card_charged_total driven by settings.card_fee_pct
- GET /api/settings: defaults (0.06 / 0.04 / 3.5) and PUT /api/settings owner update
- entry_public GET /api/entries includes new fields
- Regression: driver totals + Sheet totals still computed correctly
"""
import os
import uuid
import pytest
import requests
from datetime import datetime, timezone

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"

OWNER_PIN = "9298"
MARKER = "ZZTEST"
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


# ------------------------- fixtures -------------------------
@pytest.fixture(scope="module")
def owner_token():
    r = requests.post(f"{API}/auth/login", json={"pin": OWNER_PIN}, timeout=15)
    assert r.status_code == 200, f"Owner login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def h(owner_token):
    return {"Authorization": f"Bearer {owner_token}"}


@pytest.fixture(scope="module")
def cleanup(h):
    """Track created entries and restore settings after tests."""
    created_entries = []
    original_settings = None
    try:
        r = requests.get(f"{API}/settings", headers=h, timeout=15)
        if r.status_code == 200:
            original_settings = r.json()
    except Exception:
        pass
    yield created_entries
    # teardown: delete test entries
    for eid in created_entries:
        try:
            requests.delete(f"{API}/entries/{eid}", headers=h, timeout=10)
        except Exception:
            pass
    # restore settings.card_fee_pct if we changed it
    if original_settings:
        requests.put(
            f"{API}/settings",
            headers=h,
            json={
                "card_fee_pct": float(original_settings.get("card_fee_pct") or 0.04),
                "sales_tax_pct": float(original_settings.get("sales_tax_pct") or 0.06),
                "deadhead_rate": float(original_settings.get("deadhead_rate") or 3.5),
            },
            timeout=10,
        )


# ------------------------- settings -------------------------
class TestSettings:
    def test_get_settings_defaults(self, h):
        r = requests.get(f"{API}/settings", headers=h, timeout=15)
        assert r.status_code == 200
        s = r.json()
        # Should have all three keys (or fall back to defaults)
        assert float(s.get("sales_tax_pct") or 0.06) == pytest.approx(0.06)
        assert float(s.get("card_fee_pct") or 0.04) == pytest.approx(0.04)
        assert float(s.get("deadhead_rate") or 3.5) == pytest.approx(3.5)

    def test_put_settings_updates_card_fee(self, h):
        # bump to 5%
        r = requests.put(f"{API}/settings", headers=h, json={"card_fee_pct": 0.05}, timeout=15)
        assert r.status_code == 200
        assert float(r.json()["card_fee_pct"]) == pytest.approx(0.05)
        # verify GET reflects the change
        g = requests.get(f"{API}/settings", headers=h, timeout=15).json()
        assert float(g["card_fee_pct"]) == pytest.approx(0.05)
        # reset to 4%
        requests.put(f"{API}/settings", headers=h, json={"card_fee_pct": 0.04}, timeout=15)


# ------------------------- entries: pricing math -------------------------
class TestEntryPricing:
    def test_itemized_cash_call_computes_amount(self, h, cleanup):
        """base 100 + equip 20 + truck 50 + plug 15 + 10mi*3.5=35 => sub 220; tax on => 13.2 => total 233.2"""
        payload = {
            "driver_name": f"{MARKER}_DRIVER_PRICE",
            "base_amount": 100,
            "extra_equipment": 20,
            "second_truck": 50,
            "tire_plug": 15,
            "deadhead_miles": 10,
            "tax_applied": True,
            "service": "Towing",
            "provider": f"{MARKER}_PROV",
            "customer_phone": "5551110001",
            "ticket": f"{MARKER}_T1",
            "entry_type": "cash_call",
            "date": TODAY,
            "shift": "day",
        }
        r = requests.post(f"{API}/entries", headers=h, json=payload, timeout=15)
        assert r.status_code == 200, r.text
        e = r.json()
        cleanup.append(e["id"])
        assert e["base_amount"] == 100
        assert e["deadhead_miles"] == 10
        assert e["deadhead_amount"] == pytest.approx(35.0)
        assert e["tax_applied"] is True
        assert e["tax_amount"] == pytest.approx(13.20, abs=0.01)
        assert e["amount"] == pytest.approx(233.20, abs=0.01)
        # verify persistence via GET
        g = requests.get(f"{API}/entries", headers=h, params={"date": TODAY}, timeout=15)
        assert g.status_code == 200
        found = next((x for x in g.json() if x["id"] == e["id"]), None)
        assert found is not None
        for k in ("base_amount", "extra_equipment", "second_truck", "tire_plug",
                  "deadhead_miles", "deadhead_amount", "tax_applied", "tax_amount"):
            assert k in found, f"entry_public missing field: {k}"
        assert found["amount"] == pytest.approx(233.20, abs=0.01)

    def test_itemized_cash_call_tax_off(self, h, cleanup):
        """No tax toggle => amount == subtotal, tax_amount == 0"""
        payload = {
            "driver_name": f"{MARKER}_DRIVER_NOTAX",
            "base_amount": 200,
            "extra_equipment": 0,
            "second_truck": 0,
            "tire_plug": 0,
            "deadhead_miles": 4,
            "tax_applied": False,
            "service": "Winch Out",
            "date": TODAY,
            "shift": "day",
            "entry_type": "cash_call",
        }
        r = requests.post(f"{API}/entries", headers=h, json=payload, timeout=15)
        assert r.status_code == 200, r.text
        e = r.json()
        cleanup.append(e["id"])
        assert e["deadhead_amount"] == pytest.approx(14.0)   # 4 * 3.5
        assert e["tax_amount"] == 0
        assert e["amount"] == pytest.approx(214.0)

    def test_battery_entry_amount_only(self, h, cleanup):
        """Battery: no base_amount sent -> base defaults to amount; no add-ons/tax."""
        payload = {
            "driver_name": f"{MARKER}_DRIVER_BAT",
            "amount": 129.99,
            "service": "Battery",
            "entry_type": "battery",
            "date": TODAY,
            "shift": "day",
        }
        r = requests.post(f"{API}/entries", headers=h, json=payload, timeout=15)
        assert r.status_code == 200, r.text
        e = r.json()
        cleanup.append(e["id"])
        assert e["amount"] == pytest.approx(129.99)
        assert e["base_amount"] == pytest.approx(129.99)
        assert e["tax_amount"] == 0
        assert e["deadhead_amount"] == 0
        assert e["tax_applied"] is False


# ------------------------- summary card fee -------------------------
class TestSummaryCardFee:
    def test_card_fee_math_default_4pct(self, h, cleanup):
        # Ensure card_fee_pct = 0.04
        requests.put(f"{API}/settings", headers=h, json={"card_fee_pct": 0.04}, timeout=10)
        # Create a cash_call, mark payment=card
        payload = {
            "driver_name": f"{MARKER}_DRIVER_CARD",
            "base_amount": 100,
            "tax_applied": False,
            "date": TODAY,
            "shift": "day",
            "entry_type": "cash_call",
            "service": "Towing",
        }
        r = requests.post(f"{API}/entries", headers=h, json=payload, timeout=15)
        assert r.status_code == 200
        e = r.json()
        cleanup.append(e["id"])
        assert e["amount"] == pytest.approx(100.0)
        # mark as card
        p = requests.patch(f"{API}/entries/{e['id']}", headers=h,
                           json={"payment_method": "card"}, timeout=15)
        assert p.status_code == 200
        # summary should include this in card_total; verify card_fee = 4% & charged = 1.04x
        s = requests.get(f"{API}/summary", headers=h,
                         params={"date": TODAY, "shift": "day"}, timeout=15).json()
        card_total = float(s["totals"]["card_total"])
        assert card_total >= 100.0
        assert float(s["totals"]["card_fee_total"]) == pytest.approx(round(card_total * 0.04, 2), abs=0.01)
        assert float(s["totals"]["card_charged_total"]) == pytest.approx(round(card_total * 1.04, 2), abs=0.01)

    def test_card_fee_math_after_settings_change(self, h, cleanup):
        # change card_fee_pct to 5% and verify summary reflects it
        requests.put(f"{API}/settings", headers=h, json={"card_fee_pct": 0.05}, timeout=10)
        s = requests.get(f"{API}/summary", headers=h,
                         params={"date": TODAY, "shift": "day"}, timeout=15).json()
        card_total = float(s["totals"]["card_total"])
        assert float(s["totals"]["card_fee_total"]) == pytest.approx(round(card_total * 0.05, 2), abs=0.01)
        assert float(s["totals"]["card_charged_total"]) == pytest.approx(round(card_total * 1.05, 2), abs=0.01)
        # reset
        requests.put(f"{API}/settings", headers=h, json={"card_fee_pct": 0.04}, timeout=10)


# ------------------------- regression: driver totals & Sheet -------------------------
class TestRegression:
    def test_driver_totals_and_sheet_totals(self, h, cleanup):
        """Create a cash entry marked cash-collected, verify driver sales and owed_total in summary."""
        driver = f"{MARKER}_DRIVER_REG_{uuid.uuid4().hex[:6]}"
        payload = {
            "driver_name": driver,
            "base_amount": 50,
            "extra_equipment": 25,
            "tax_applied": False,
            "date": TODAY,
            "shift": "day",
            "entry_type": "cash_call",
            "service": "Lockout",
        }
        r = requests.post(f"{API}/entries", headers=h, json=payload, timeout=15)
        assert r.status_code == 200
        e = r.json()
        cleanup.append(e["id"])
        assert e["amount"] == pytest.approx(75.0)
        # mark as cash (not turned in)
        pr = requests.patch(f"{API}/entries/{e['id']}", headers=h,
                            json={"payment_method": "cash"}, timeout=15)
        assert pr.status_code == 200
        s = requests.get(f"{API}/summary", headers=h,
                         params={"date": TODAY, "shift": "day"}, timeout=15).json()
        drow = next((d for d in s["drivers"] if d["driver_name"] == driver), None)
        assert drow is not None, f"driver {driver} not in summary.drivers"
        assert drow["sales"] == pytest.approx(75.0)
        assert drow["owes"] == pytest.approx(75.0)
        # cash_total should include this too
        assert float(s["totals"]["cash_total"]) >= 75.0
        assert float(s["totals"]["owed_total"]) >= 75.0

    def test_entries_list_returns_new_fields(self, h):
        r = requests.get(f"{API}/entries", headers=h, params={"date": TODAY}, timeout=15)
        assert r.status_code == 200
        rows = r.json()
        # any test-created ZZTEST row should carry new fields
        marker_rows = [x for x in rows if str(x.get("driver_name", "")).startswith(MARKER)]
        assert marker_rows, "No ZZTEST rows returned by /entries"
        for row in marker_rows:
            for k in ("base_amount", "extra_equipment", "second_truck", "tire_plug",
                      "deadhead_miles", "deadhead_amount", "tax_applied", "tax_amount"):
                assert k in row, f"Row missing new field {k}: {row}"
