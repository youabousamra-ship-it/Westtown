"""Backend tests for the confidentiality/agreement + wizard/battery/soft-void/security round."""
import os
import random
import string
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://amber-dispatch-app.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

OWNER_PIN = "9298"


def _rand_pin(existing):
    while True:
        p = "".join(random.choice(string.digits) for _ in range(4))
        if p not in existing and p not in ("9298", "2626"):
            return p


@pytest.fixture(scope="module")
def owner_headers():
    r = requests.post(f"{API}/auth/login", json={"pin": OWNER_PIN}, timeout=10)
    assert r.status_code == 200, f"Owner login failed: {r.status_code} {r.text}"
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def dispatcher_headers(owner_headers):
    # Create a dispatcher via register, approve as owner, then login.
    pin = _rand_pin({"9298", "2626"})
    reg = requests.post(f"{API}/auth/register", json={
        "first_name": "Test", "last_name": "Disp",
        "email": "t@example.com", "phone": "5555550100",
        "address": "1 Test Way", "agreed": True, "pin": pin,
    }, timeout=10)
    assert reg.status_code == 200, reg.text
    # Find pending user id
    staff = requests.get(f"{API}/staff", headers=owner_headers, timeout=10).json()
    pending = [u for u in staff if u.get("status") == "pending" and u.get("first_name") == "Test"]
    assert pending, f"pending dispatcher not found in staff list: {staff}"
    uid = pending[-1]["id"]
    ap = requests.patch(f"{API}/staff/{uid}", headers=owner_headers,
                        json={"status": "active"}, timeout=10)
    assert ap.status_code == 200, ap.text
    lg = requests.post(f"{API}/auth/login", json={"pin": pin}, timeout=10)
    assert lg.status_code == 200, lg.text
    return {"Authorization": f"Bearer {lg.json()['access_token']}"}


# ============ (A) Register / Confidentiality agreement ============
class TestRegisterAgreement:
    def test_register_without_agreement_returns_400(self):
        pin = _rand_pin({"9298", "2626"})
        r = requests.post(f"{API}/auth/register", json={
            "first_name": "NoAgree", "last_name": "User", "email": "n@a.com",
            "phone": "5555550001", "address": "X", "agreed": False, "pin": pin,
        }, timeout=10)
        assert r.status_code == 400
        assert "confidential" in r.text.lower() or "agree" in r.text.lower()

    def test_register_success_creates_pending(self, owner_headers):
        pin = _rand_pin({"9298", "2626"})
        r = requests.post(f"{API}/auth/register", json={
            "first_name": "Agree", "last_name": "User", "email": "a@a.com",
            "phone": "5555550002", "address": "Y", "agreed": True, "pin": pin,
        }, timeout=10)
        assert r.status_code == 200, r.text
        assert r.json().get("pending") is True
        # Cannot login until approved
        lg = requests.post(f"{API}/auth/login", json={"pin": pin}, timeout=10)
        assert lg.status_code == 403
        # Verify captured fields via staff list
        staff = requests.get(f"{API}/staff", headers=owner_headers, timeout=10).json()
        m = [u for u in staff if u.get("first_name") == "Agree" and u.get("last_name") == "User"]
        assert m, "created pending user not found"
        u = m[-1]
        assert u.get("email") == "a@a.com"
        assert u.get("phone") == "5555550002"
        assert u.get("address") == "Y"
        assert u.get("agreed_confidentiality") is True


# ============ (D) Battery groups ============
class TestBatteryGroups:
    def test_seed_has_21_groups(self, owner_headers):
        r = requests.get(f"{API}/battery-groups", headers=owner_headers, timeout=10)
        assert r.status_code == 200
        assert len(r.json()) >= 21

    def test_add_rename_delete(self, owner_headers):
        add = requests.post(f"{API}/battery-groups", headers=owner_headers,
                            json={"name": "TEST_GRP_NEW"}, timeout=10)
        assert add.status_code == 200, add.text
        gid = add.json()["id"]
        # rename
        rn = requests.patch(f"{API}/battery-groups/{gid}", headers=owner_headers,
                            json={"name": "TEST_GRP_RENAMED"}, timeout=10)
        assert rn.status_code == 200
        got = [g for g in requests.get(f"{API}/battery-groups", headers=owner_headers).json() if g["id"] == gid]
        assert got and got[0]["name"] == "TEST_GRP_RENAMED"
        # delete
        d = requests.delete(f"{API}/battery-groups/{gid}", headers=owner_headers, timeout=10)
        assert d.status_code == 200
        gone = [g for g in requests.get(f"{API}/battery-groups", headers=owner_headers).json() if g["id"] == gid]
        assert gone == []


# ============ (B) Customer upsert with sms_opt_in ============
class TestCustomerUpsert:
    def test_cash_call_creates_customer(self, owner_headers):
        phone = f"555100{random.randint(1000, 9999)}"
        payload = {
            "driver_name": "TestDriverX", "amount": 100, "base_amount": 100,
            "service": "Tow", "provider": "Cash", "entry_type": "cash_call",
            "date": "2026-01-01", "shift": "day",
            "customer_name": "TEST_John Doe", "customer_phone": phone,
            "customer_email": "john@example.com", "sms_opt_in": True,
        }
        r = requests.post(f"{API}/entries", headers=owner_headers, json=payload, timeout=10)
        assert r.status_code == 200, r.text
        # Look up via /api/customers
        cust = requests.get(f"{API}/customers", headers=owner_headers, timeout=10)
        assert cust.status_code == 200
        m = [c for c in cust.json() if c.get("phone") == phone]
        assert m, f"customer with phone {phone} not upserted"
        c = m[-1]
        assert c.get("name") == "TEST_John Doe"
        assert c.get("email") == "john@example.com"
        assert c.get("sms_opt_in") is True


# ============ (E) Soft void ============
class TestSoftVoid:
    def test_delete_soft_voids_entry(self, owner_headers, dispatcher_headers):
        payload = {
            "driver_name": "TestDriverVOID", "amount": 55, "base_amount": 55,
            "service": "Tow", "provider": "Cash", "entry_type": "cash_call",
            "date": "2026-01-02", "shift": "day",
        }
        r = requests.post(f"{API}/entries", headers=owner_headers, json=payload, timeout=10)
        assert r.status_code == 200, r.text
        eid = r.json()["id"]
        # summary before
        s1 = requests.get(f"{API}/summary", headers=owner_headers,
                          params={"date": "2026-01-02"}, timeout=10).json()
        pre = s1["totals"]["total_sales"]
        # delete (soft-void) with a reason
        d = requests.delete(f"{API}/entries/{eid}?reason=wrong+entry", headers=owner_headers, timeout=10)
        assert d.status_code == 200
        # Not in normal listing
        rows = requests.get(f"{API}/entries", headers=owner_headers,
                            params={"date": "2026-01-02"}, timeout=10).json()
        assert not any(e.get("id") == eid for e in rows)
        # Appears in voided listing with voided_by/at
        voided = requests.get(f"{API}/entries/voided", headers=owner_headers, timeout=10)
        assert voided.status_code == 200, voided.text
        vm = [e for e in voided.json() if e.get("id") == eid]
        assert vm, "voided entry missing from /entries/voided"
        v = vm[0]
        assert v.get("voided_by")
        assert v.get("voided_at")
        # summary totals now exclude
        s2 = requests.get(f"{API}/summary", headers=owner_headers,
                          params={"date": "2026-01-02"}, timeout=10).json()
        assert round(s2["totals"]["total_sales"], 2) == round(pre - 55, 2)

    def test_voided_endpoint_is_owner_only(self, dispatcher_headers):
        r = requests.get(f"{API}/entries/voided", headers=dispatcher_headers, timeout=10)
        assert r.status_code == 403


# ============ (H) Drivers rename / merge / delete ============
class TestDrivers:
    def test_rename_updates_entries(self, owner_headers):
        # Seed entry with driver A_OLD
        p = {"driver_name": "A_OLD", "amount": 10, "base_amount": 10,
             "service": "Tow", "provider": "Cash", "entry_type": "cash_call",
             "date": "2026-01-03", "shift": "day"}
        requests.post(f"{API}/entries", headers=owner_headers, json=p, timeout=10)
        r = requests.post(f"{API}/drivers/rename", headers=owner_headers,
                          json={"from_name": "A_OLD", "to_name": "A_NEW"}, timeout=10)
        assert r.status_code == 200, r.text
        rows = requests.get(f"{API}/entries", headers=owner_headers,
                            params={"date": "2026-01-03"}, timeout=10).json()
        assert any(e["driver_name"] == "A_NEW" for e in rows)
        assert not any(e["driver_name"] == "A_OLD" for e in rows)

    def test_merge_moves_entries(self, owner_headers):
        p1 = {"driver_name": "DUPE_A", "amount": 11, "base_amount": 11,
              "service": "Tow", "provider": "Cash", "entry_type": "cash_call",
              "date": "2026-01-04", "shift": "day"}
        p2 = {"driver_name": "DUPE_B", "amount": 22, "base_amount": 22,
              "service": "Tow", "provider": "Cash", "entry_type": "cash_call",
              "date": "2026-01-04", "shift": "day"}
        requests.post(f"{API}/entries", headers=owner_headers, json=p1)
        requests.post(f"{API}/entries", headers=owner_headers, json=p2)
        r = requests.post(f"{API}/drivers/merge", headers=owner_headers,
                          json={"from_name": "DUPE_A", "to_name": "DUPE_B"}, timeout=10)
        assert r.status_code == 200
        rows = requests.get(f"{API}/entries", headers=owner_headers,
                            params={"date": "2026-01-04"}, timeout=10).json()
        assert not any(e["driver_name"] == "DUPE_A" for e in rows)
        b = [e for e in rows if e["driver_name"] == "DUPE_B"]
        assert len(b) >= 2

    def test_delete_blocks_when_active_calls(self, owner_headers):
        p = {"driver_name": "BLOCK_ME", "amount": 5, "base_amount": 5,
             "service": "Tow", "provider": "Cash", "entry_type": "cash_call",
             "date": "2026-01-05", "shift": "day"}
        requests.post(f"{API}/entries", headers=owner_headers, json=p)
        r = requests.delete(f"{API}/drivers/BLOCK_ME", headers=owner_headers, timeout=10)
        assert r.status_code == 400
        assert "call" in r.text.lower()


# ============ Services rename ============
class TestServicesRename:
    def test_service_rename(self, owner_headers):
        s = requests.post(f"{API}/services", headers=owner_headers,
                          json={"name": "TEST_svc", "price": 5}, timeout=10)
        assert s.status_code == 200, s.text
        sid = s.json()["id"]
        r = requests.patch(f"{API}/services/{sid}", headers=owner_headers,
                           json={"name": "TEST_svc_renamed", "price": 5}, timeout=10)
        assert r.status_code == 200
        got = [x for x in requests.get(f"{API}/services", headers=owner_headers).json() if x["id"] == sid]
        assert got and got[0]["name"] == "TEST_svc_renamed"


# ============ (F) Security ============
class TestSecurity:
    def test_owner_can_read_events_and_summary(self, owner_headers):
        s = requests.get(f"{API}/security/summary", headers=owner_headers, timeout=10)
        assert s.status_code == 200
        for k in ("unresolved", "critical"):
            assert k in s.json()
        e = requests.get(f"{API}/security/events", headers=owner_headers, timeout=10)
        assert e.status_code == 200
        assert isinstance(e.json(), list)

    def test_dispatcher_forbidden_on_events(self, dispatcher_headers):
        r = requests.get(f"{API}/security/events", headers=dispatcher_headers, timeout=10)
        assert r.status_code == 403
