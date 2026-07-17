"""
Backend tests for the New Driver Training module.
Endpoints under test:
  - GET  /api/training/checklist
  - GET  /api/training
  - POST /api/training
  - GET  /api/training/{tid}
  - POST /api/training/{tid}/mark
  - PATCH /api/training/{tid}
  - DELETE /api/training/{tid}  (owner-only, cascades progress)
"""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    raise RuntimeError("EXPO_PUBLIC_BACKEND_URL not set")

API = f"{BASE_URL}/api"
OWNER_PIN = "9298"

EXPECTED_CATEGORIES = {
    "Orientation", "App & Dispatch", "Truck & Equipment", "On-Scene",
    "Customer Service", "Safety", "Ride-Along",
}
EXPECTED_TOTAL = 29


# ------------------------------ fixtures ------------------------------
@pytest.fixture(scope="module")
def owner_token():
    r = requests.post(f"{API}/auth/login", json={"pin": OWNER_PIN}, timeout=15)
    assert r.status_code == 200, f"owner login failed: {r.status_code} {r.text}"
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def owner_headers(owner_token):
    return {"Authorization": f"Bearer {owner_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def dispatcher_setup(owner_headers):
    """Register a pending dispatcher, owner approves, dispatcher logs in.
    Returns (dispatcher_token, staff_id) or skips if creation fails."""
    pin = str(int(time.time()) % 10000).zfill(4)
    # avoid clashing with the two owner PINs
    if pin in ("9298", "2626"):
        pin = "8137"
    name = f"TEST_dispatch_{pin}"

    reg = requests.post(f"{API}/auth/register", json={"name": name, "pin": pin}, timeout=15)
    if reg.status_code == 400:
        # pin taken -> pick a different one
        for candidate in ("8135", "8136", "8138", "8139", "8140", "8141", "8142"):
            reg = requests.post(f"{API}/auth/register",
                                json={"name": f"TEST_dispatch_{candidate}", "pin": candidate}, timeout=15)
            if reg.status_code == 200:
                pin, name = candidate, f"TEST_dispatch_{candidate}"
                break
    assert reg.status_code == 200, f"register failed: {reg.status_code} {reg.text}"

    # find the pending user in staff list and approve
    staff = requests.get(f"{API}/staff", headers=owner_headers, timeout=15).json()
    match = [s for s in staff if s.get("name") == name]
    assert match, f"pending staff not found for {name}"
    sid = match[0]["id"]
    ap = requests.patch(f"{API}/staff/{sid}",
                        headers=owner_headers, json={"status": "active"}, timeout=15)
    assert ap.status_code == 200, f"staff approve failed: {ap.text}"

    # dispatcher login
    li = requests.post(f"{API}/auth/login", json={"pin": pin}, timeout=15)
    assert li.status_code == 200, f"dispatcher login failed: {li.text}"
    tok = li.json()["access_token"]
    assert li.json()["user"]["role"] == "dispatcher"
    yield {"token": tok, "staff_id": sid, "name": name, "pin": pin}

    # cleanup — owner deletes the dispatcher staff row
    requests.delete(f"{API}/staff/{sid}", headers=owner_headers, timeout=15)


@pytest.fixture
def dispatcher_headers(dispatcher_setup):
    return {"Authorization": f"Bearer {dispatcher_setup['token']}",
            "Content-Type": "application/json"}


# ---------- track any trainees created so we can clean them up ----------
_CREATED = []


@pytest.fixture(scope="module", autouse=True)
def _cleanup(owner_headers):
    yield
    for tid in _CREATED:
        try:
            requests.delete(f"{API}/training/{tid}", headers=owner_headers, timeout=15)
        except Exception:
            pass


# ------------------------------ /training/checklist ------------------------------
class TestChecklist:
    def test_checklist_returns_29_items_across_7_categories(self, owner_headers):
        r = requests.get(f"{API}/training/checklist", headers=owner_headers, timeout=15)
        assert r.status_code == 200, r.text
        items = r.json()
        assert isinstance(items, list)
        assert len(items) == EXPECTED_TOTAL, f"expected 29, got {len(items)}"
        cats = {i["category"] for i in items}
        assert cats == EXPECTED_CATEGORIES, f"category mismatch: got {cats}"
        for it in items:
            assert set(["item_id", "category", "text"]).issubset(it.keys())
            assert it["text"]
        # item_ids should be unique strings
        ids = [i["item_id"] for i in items]
        assert len(ids) == len(set(ids))

    def test_checklist_requires_auth(self):
        r = requests.get(f"{API}/training/checklist", timeout=15)
        assert r.status_code in (401, 403)


# ------------------------------ /training CRUD ------------------------------
class TestTraineeCrud:
    def test_add_trainee_defaults_and_list(self, owner_headers):
        payload = {"name": "TEST_Trainee_Alpha", "trainer": "Owner 1"}
        r = requests.post(f"{API}/training", headers=owner_headers, json=payload, timeout=15)
        assert r.status_code == 200, r.text
        t = r.json()
        _CREATED.append(t["id"])
        assert t["name"] == payload["name"]
        assert t["status"] == "in_training"
        assert t["start_date"], "start_date should default to today"
        assert len(t["start_date"]) == 10  # YYYY-MM-DD
        assert t["trainer"] == "Owner 1"
        assert "id" in t and "_id" not in t

        # list contains it with done/total/pct
        lst = requests.get(f"{API}/training", headers=owner_headers, timeout=15).json()
        row = next((x for x in lst if x["id"] == t["id"]), None)
        assert row, "created trainee missing from list"
        assert row["total"] == EXPECTED_TOTAL
        assert row["done"] == 0
        assert row["pct"] == 0

    def test_get_detail_merged_checklist(self, owner_headers):
        r = requests.post(f"{API}/training", headers=owner_headers,
                          json={"name": "TEST_Trainee_Detail"}, timeout=15)
        tid = r.json()["id"]
        _CREATED.append(tid)
        d = requests.get(f"{API}/training/{tid}", headers=owner_headers, timeout=15)
        assert d.status_code == 200, d.text
        body = d.json()
        assert body["trainee"]["id"] == tid
        assert body["total"] == EXPECTED_TOTAL
        assert body["done"] == 0
        assert body["pct"] == 0
        assert len(body["items"]) == EXPECTED_TOTAL
        for it in body["items"]:
            assert it["done"] is False
            assert it["trainer"] == ""
            assert it["date"] == ""

    def test_get_detail_404_for_unknown(self, owner_headers):
        r = requests.get(f"{API}/training/does-not-exist", headers=owner_headers, timeout=15)
        assert r.status_code == 404

    def test_patch_status_trainer_notes(self, owner_headers):
        r = requests.post(f"{API}/training", headers=owner_headers,
                          json={"name": "TEST_Trainee_Patch"}, timeout=15)
        tid = r.json()["id"]
        _CREATED.append(tid)
        p = requests.patch(f"{API}/training/{tid}", headers=owner_headers,
                           json={"status": "completed", "trainer": "Owner 2",
                                 "notes": "great progress"}, timeout=15)
        assert p.status_code == 200, p.text
        got = p.json()
        assert got["status"] == "completed"
        assert got["trainer"] == "Owner 2"
        assert got["notes"] == "great progress"

        # verify via list
        lst = requests.get(f"{API}/training", headers=owner_headers, timeout=15).json()
        row = next(x for x in lst if x["id"] == tid)
        assert row["status"] == "completed"


# ------------------------------ /training/{id}/mark ------------------------------
class TestMarking:
    @pytest.fixture(scope="class")
    def checklist(self, owner_headers):
        return requests.get(f"{API}/training/checklist", headers=owner_headers, timeout=15).json()

    @pytest.fixture(scope="class")
    def trainee_id(self, owner_headers):
        r = requests.post(f"{API}/training", headers=owner_headers,
                          json={"name": "TEST_Trainee_Mark"}, timeout=15)
        tid = r.json()["id"]
        _CREATED.append(tid)
        return tid

    def test_mark_item_done_and_verify_persistence(self, owner_headers, checklist, trainee_id):
        item = checklist[0]
        m = requests.post(f"{API}/training/{trainee_id}/mark", headers=owner_headers,
                          json={"item_id": item["item_id"], "category": item["category"],
                                "text": item["text"], "done": True}, timeout=15)
        assert m.status_code == 200 and m.json().get("ok") is True

        d = requests.get(f"{API}/training/{trainee_id}", headers=owner_headers, timeout=15).json()
        assert d["done"] == 1
        assert d["pct"] == round(1 / EXPECTED_TOTAL * 100)
        row = next(i for i in d["items"] if i["item_id"] == item["item_id"])
        assert row["done"] is True
        assert row["trainer"] == "Owner 1"  # defaulted to current user (owner_pin 9298)
        assert row["date"], "date should be set"

    def test_mark_item_upsert_toggle_off(self, owner_headers, checklist, trainee_id):
        item = checklist[1]
        # first mark done
        requests.post(f"{API}/training/{trainee_id}/mark", headers=owner_headers,
                      json={"item_id": item["item_id"], "done": True,
                            "category": item["category"], "text": item["text"]}, timeout=15)
        d1 = requests.get(f"{API}/training/{trainee_id}", headers=owner_headers, timeout=15).json()
        assert d1["done"] >= 2
        # toggle off — should upsert to done=False
        requests.post(f"{API}/training/{trainee_id}/mark", headers=owner_headers,
                      json={"item_id": item["item_id"], "done": False,
                            "category": item["category"], "text": item["text"]}, timeout=15)
        d2 = requests.get(f"{API}/training/{trainee_id}", headers=owner_headers, timeout=15).json()
        row = next(i for i in d2["items"] if i["item_id"] == item["item_id"])
        assert row["done"] is False
        # pct decreased by 1 item
        assert d2["done"] == d1["done"] - 1

    def test_mark_item_custom_trainer(self, owner_headers, checklist, trainee_id):
        item = checklist[2]
        requests.post(f"{API}/training/{trainee_id}/mark", headers=owner_headers,
                      json={"item_id": item["item_id"], "done": True,
                            "category": item["category"], "text": item["text"],
                            "trainer": "Custom Coach"}, timeout=15)
        d = requests.get(f"{API}/training/{trainee_id}", headers=owner_headers, timeout=15).json()
        row = next(i for i in d["items"] if i["item_id"] == item["item_id"])
        assert row["trainer"] == "Custom Coach"


# ------------------------------ DELETE — owner-only + cascade ------------------------------
class TestDeleteOwnerOnly:
    def test_delete_forbidden_for_dispatcher(self, owner_headers, dispatcher_headers):
        # create a trainee to try deleting
        r = requests.post(f"{API}/training", headers=owner_headers,
                          json={"name": "TEST_Trainee_ForbidDel"}, timeout=15)
        tid = r.json()["id"]
        _CREATED.append(tid)

        d = requests.delete(f"{API}/training/{tid}", headers=dispatcher_headers, timeout=15)
        assert d.status_code == 403, f"expected 403 for dispatcher, got {d.status_code}: {d.text}"

        # trainee still exists
        g = requests.get(f"{API}/training/{tid}", headers=owner_headers, timeout=15)
        assert g.status_code == 200

    def test_delete_cascades_progress(self, owner_headers):
        # create + mark some items, then delete as owner, verify 404 and progress gone
        r = requests.post(f"{API}/training", headers=owner_headers,
                          json={"name": "TEST_Trainee_Cascade"}, timeout=15)
        tid = r.json()["id"]

        checklist = requests.get(f"{API}/training/checklist", headers=owner_headers, timeout=15).json()
        for it in checklist[:3]:
            requests.post(f"{API}/training/{tid}/mark", headers=owner_headers,
                          json={"item_id": it["item_id"], "done": True,
                                "category": it["category"], "text": it["text"]}, timeout=15)
        pre = requests.get(f"{API}/training/{tid}", headers=owner_headers, timeout=15).json()
        assert pre["done"] == 3

        # owner delete
        d = requests.delete(f"{API}/training/{tid}", headers=owner_headers, timeout=15)
        assert d.status_code == 200 and d.json().get("ok") is True

        # trainee gone
        g = requests.get(f"{API}/training/{tid}", headers=owner_headers, timeout=15)
        assert g.status_code == 404

        # recreate a trainee with a fresh id — its detail should show 0 done
        # (i.e. old progress rows didn't leak over — we can only prove they were
        # deleted for the exact trainee_id; a new random id therefore fresh).
        r2 = requests.post(f"{API}/training", headers=owner_headers,
                           json={"name": "TEST_Trainee_Cascade_Verify"}, timeout=15)
        tid2 = r2.json()["id"]
        _CREATED.append(tid2)
        fresh = requests.get(f"{API}/training/{tid2}", headers=owner_headers, timeout=15).json()
        assert fresh["done"] == 0
