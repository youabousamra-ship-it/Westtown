"""
Batch 4: CRM (customers & accounts) + AI Assistant endpoint tests.
Rules:
- Do only ONE successful /ai/ask call (LLM costs money).
- The dispatcher-403 check for /ai/ask must NOT trigger a model call
  (auth check happens before the LLM). We simply assert the 403 status.
- Cleanup created customers/entries/users at the end.
"""
import os
import random
import string
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://amber-dispatch-app.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

OWNER_PIN = "9298"
TEST_TAG = "TEST_CRM_"


def _rand_pin(existing: set) -> str:
    while True:
        p = "".join(random.choices(string.digits, k=4))
        if p not in existing and p not in {"9298", "2626"}:
            existing.add(p)
            return p


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def owner_token(session):
    r = session.post(f"{API}/auth/login", json={"pin": OWNER_PIN})
    assert r.status_code == 200, f"Owner login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "access_token" in data and data["user"]["role"] == "owner"
    return data["access_token"]


@pytest.fixture(scope="module")
def owner_h(owner_token):
    return {"Authorization": f"Bearer {owner_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def dispatcher(session, owner_h):
    """Create a dispatcher account, activate it via owner PATCH, then login."""
    used = {"9298", "2626"}
    pin = _rand_pin(used)
    name = f"{TEST_TAG}Dispatcher_{pin}"
    r = session.post(f"{API}/auth/register", json={"name": name, "pin": pin})
    assert r.status_code == 200, f"Register failed: {r.status_code} {r.text}"
    # find the newly created staff id
    r = session.get(f"{API}/staff", headers=owner_h)
    assert r.status_code == 200
    match = [u for u in r.json() if u.get("name") == name]
    assert match, "New dispatcher not visible in /staff"
    sid = match[0]["id"]
    # approve
    r = session.patch(f"{API}/staff/{sid}", headers=owner_h, json={"status": "active"})
    assert r.status_code == 200, f"Activate failed: {r.text}"
    # login
    r = session.post(f"{API}/auth/login", json={"pin": pin})
    assert r.status_code == 200, f"Dispatcher login failed: {r.text}"
    d = r.json()
    assert d["user"]["role"] == "dispatcher"
    return {"id": sid, "name": name, "pin": pin, "token": d["access_token"],
            "h": {"Authorization": f"Bearer {d['access_token']}", "Content-Type": "application/json"}}


@pytest.fixture(scope="module")
def created(session, owner_h, dispatcher):
    """Container for cleanup ids."""
    bag = {"customers": [], "entries": [], "staff": [dispatcher["id"]]}
    yield bag
    # cleanup
    for eid in bag["entries"]:
        try:
            session.delete(f"{API}/entries/{eid}", headers=owner_h)
        except Exception:
            pass
    for cid in bag["customers"]:
        try:
            session.delete(f"{API}/customers/{cid}", headers=owner_h)
        except Exception:
            pass
    for sid in bag["staff"]:
        try:
            session.delete(f"{API}/staff/{sid}", headers=owner_h)
        except Exception:
            pass


# ---------------- CRM tests ----------------

class TestCustomersCRUD:
    def test_create_customer_each_type(self, session, owner_h, created):
        specs = [
            ("retail", f"{TEST_TAG}John Retail", "810-555-1234", ["2015 Honda Civic"]),
            ("dealer", f"{TEST_TAG}ABC Dealership", "810-555-2222", []),
            ("body_shop", f"{TEST_TAG}Best Body Shop", "810-555-3333", []),
            ("police", f"{TEST_TAG}Flint PD", "810-555-4444", []),
            ("aaa", f"{TEST_TAG}AAA West", "810-555-5555", []),
        ]
        for ctype, name, phone, vehicles in specs:
            r = session.post(f"{API}/customers", headers=owner_h, json={
                "name": name, "ctype": ctype, "phone": phone, "email": "", "address": "",
                "contact_person": "", "notes": "", "vehicles": vehicles,
            })
            assert r.status_code == 200, f"Create {ctype} failed: {r.text}"
            body = r.json()
            assert body["name"] == name
            assert body["ctype"] == ctype
            assert body["phone"] == phone
            assert body["vehicles"] == vehicles
            assert "id" in body
            assert "_id" not in body
            created["customers"].append(body["id"])

    def test_list_all_and_filter_by_type(self, session, owner_h):
        r = session.get(f"{API}/customers", headers=owner_h, params={"ctype": "all"})
        assert r.status_code == 200
        rows = r.json()
        assert isinstance(rows, list)
        # each row must have computed stats
        for row in rows:
            assert "calls" in row and "total_spent" in row and "last_call" in row
            assert isinstance(row["calls"], int)
            assert isinstance(row["total_spent"], (int, float))

        r = session.get(f"{API}/customers", headers=owner_h, params={"ctype": "dealer"})
        assert r.status_code == 200
        assert all(x["ctype"] == "dealer" for x in r.json())

        r = session.get(f"{API}/customers", headers=owner_h, params={"ctype": "police"})
        assert r.status_code == 200
        assert all(x["ctype"] == "police" for x in r.json())

    def test_search_by_name_and_phone_digits(self, session, owner_h):
        # search by name substring
        r = session.get(f"{API}/customers", headers=owner_h, params={"q": "retail"})
        assert r.status_code == 200
        names = [x["name"].lower() for x in r.json()]
        assert any("retail" in n for n in names)
        # search by phone digits, formatted input
        r = session.get(f"{API}/customers", headers=owner_h, params={"q": "(810) 555-1234"})
        assert r.status_code == 200
        rows = r.json()
        assert any("555-1234" in (x.get("phone") or "") or "5551234" in (x.get("phone") or "").replace("-", "")
                   for x in rows), f"phone search returned: {[x.get('phone') for x in rows]}"

    def test_history_linking_via_phone_digits(self, session, owner_h, created):
        # Create a paid entry with digits-only phone that matches "810-555-1234"
        from datetime import date
        today = date.today().isoformat()
        r = session.post(f"{API}/entries", headers=owner_h, json={
            "driver_name": f"{TEST_TAG}Driver",
            "amount": 125.50,
            "service": "tow",
            "provider": "",
            "customer_phone": "8105551234",
            "ticket": "TCRM001",
            "entry_type": "cash_call",
            "date": today,
            "shift": "day",
        })
        assert r.status_code == 200, f"Create entry failed: {r.text}"
        entry = r.json()
        eid = entry["id"]
        created["entries"].append(eid)
        # mark paid (turned_in=True to be safe; entries with status != canceled count in history)
        r = session.patch(f"{API}/entries/{eid}", headers=owner_h,
                          json={"payment_method": "cash", "turned_in": True})
        assert r.status_code == 200
        assert r.json()["status"] == "paid"

        # find retail customer id
        retail = [c for c in created["customers"]]
        # fetch detail for John Retail (phone 810-555-1234)
        r = session.get(f"{API}/customers", headers=owner_h, params={"q": "John Retail"})
        assert r.status_code == 200
        rows = [x for x in r.json() if "John Retail" in x["name"]]
        assert rows, "John Retail customer not found"
        cid = rows[0]["id"]

        # list should show calls>=1 and total_spent>=125.5
        r = session.get(f"{API}/customers", headers=owner_h, params={"ctype": "retail"})
        assert r.status_code == 200
        rlist = [x for x in r.json() if x["id"] == cid]
        assert rlist and rlist[0]["calls"] >= 1
        assert rlist[0]["total_spent"] >= 125.50 - 0.01

        # detail returns customer + history + stats
        r = session.get(f"{API}/customers/{cid}", headers=owner_h)
        assert r.status_code == 200
        d = r.json()
        assert d["customer"]["id"] == cid
        assert d["stats"]["calls"] >= 1
        assert d["stats"]["total_spent"] >= 125.50 - 0.01
        assert d["stats"]["last_call"] == today
        assert any(h["id"] == eid for h in d["history"]), "created entry not in customer history"

    def test_patch_customer_updates_vehicles_and_fields(self, session, owner_h, created):
        cid = created["customers"][0]
        r = session.patch(f"{API}/customers/{cid}", headers=owner_h, json={
            "name": f"{TEST_TAG}John Retail",
            "ctype": "retail",
            "phone": "810-555-1234",
            "email": "john@example.com",
            "address": "1 Main St",
            "contact_person": "John",
            "notes": "VIP",
            "vehicles": ["2015 Honda Civic", "2020 Ford F-150"],
        })
        assert r.status_code == 200
        # GET to verify persistence
        r = session.get(f"{API}/customers/{cid}", headers=owner_h)
        assert r.status_code == 200
        c = r.json()["customer"]
        assert c["email"] == "john@example.com"
        assert c["address"] == "1 Main St"
        assert c["notes"] == "VIP"
        assert c["vehicles"] == ["2015 Honda Civic", "2020 Ford F-150"]

    def test_delete_dispatcher_forbidden(self, session, dispatcher, created):
        cid = created["customers"][-1]  # AAA West
        r = session.delete(f"{API}/customers/{cid}", headers=dispatcher["h"])
        assert r.status_code == 403, f"expected 403, got {r.status_code}: {r.text}"
        # confirm still present
        r = session.get(f"{API}/customers/{cid}",
                        headers={"Authorization": f"Bearer {dispatcher['token']}"})
        assert r.status_code == 200

    def test_delete_owner_success(self, session, owner_h, created):
        # delete the last customer (AAA West)
        cid = created["customers"].pop()
        r = session.delete(f"{API}/customers/{cid}", headers=owner_h)
        assert r.status_code == 200
        # verify 404 on GET
        r = session.get(f"{API}/customers/{cid}", headers=owner_h)
        assert r.status_code == 404


# ---------------- AI Assistant tests ----------------

class TestAiAssistant:
    def test_dispatcher_forbidden_no_llm(self, session, dispatcher):
        """403 check happens BEFORE the model call — no LLM cost incurred."""
        r = session.post(f"{API}/ai/ask", headers=dispatcher["h"],
                         json={"question": "Should not reach LLM"})
        assert r.status_code == 403, f"expected 403, got {r.status_code}: {r.text}"

    def test_owner_ask_returns_answer(self, session, owner_h):
        """ONE and only one real LLM call."""
        r = session.post(f"{API}/ai/ask", headers=owner_h,
                         json={"question": "What were our total sales this month? Answer in one short sentence."},
                         timeout=90)
        assert r.status_code == 200, f"AI ask failed: {r.status_code} {r.text}"
        data = r.json()
        assert "answer" in data and isinstance(data["answer"], str) and len(data["answer"].strip()) > 0
        assert "session_id" in data and isinstance(data["session_id"], str) and len(data["session_id"]) > 0
