# Westtown Towing — Cash Sheet (Native Expo App)

## Original Problem Statement
Rebuild the "Westtown Towing" cash-sheet tracker as a native Expo app for iOS + Android,
matching the GitHub repo design (black + amber theme), screens, and flows. Reuse the existing
backend as-is at https://tow-payment-tracker.emergent.host/api (do NOT rebuild). PIN login
(POST /api/auth/login → access_token; send as Authorization: Bearer). Works online AND offline.

## Architecture
- Frontend: Expo Router (SDK 54), React Native, TypeScript.
- Backend: EXTERNAL, reused as-is (FastAPI, Bearer/JWT PIN auth). No local backend used.
- API base via `EXPO_PUBLIC_API_URL` in frontend/.env.
- Auth token stored in secure storage (`@/src/utils/storage` secure*), sent as Bearer.
- Offline: GET responses cached; mutations queued + replayed on reconnect (NetInfo), with
  temp-id → real-id remapping for offline-created entries. Optimistic UI on the Sheet.
- State: AuthContext, NetContext, LedgerContext, ToastContext.
- Fonts: Archivo (display) + JetBrains Mono (numbers) via expo-font. Icons: lucide-react-native.
- Keyboard: react-native-keyboard-controller.

## Design
Black (#000) surfaces + amber (#F59E0B) accents, sharp/0-radius corners, mono numbers, 56pt tap
targets. Payment colors: cash=green, card=blue, check=purple, unmarked=red, battery=amber.

## Implemented (2026-07-16)
- PIN keypad login (+ register/pending flows). Auth persistence via /auth/me.
- Dashboard "Sheet": date nav, shift tabs (Full Day / Day / Evening / Night), unmarked banner,
  entries list with inline quick-mark (cash/card/check/cancel), turned-in toggle, inline amount
  edit, delete, +4% card fee note. Shift totals + driver balances + sales-by-source + payouts.
- Guided Cash Call wizard (driver → amount w/ service quick-fill → service → source → phone →
  ticket → payment) and 3-step Battery Sale.
- Charge a Driver (equipment/damage) modal; Cash Payout (loan/supplies/other) modal.
- Manage Lists modal (providers/services/equipment add/delete).
- Owner tabs: Payday report (with CSV native share + settle), Driver Bills/Balances (expandable
  ledger, add payment/charge), Team = Employee directory (+ profile: balance, lifetime sales,
  call history) & Staff management (add/approve/remove, PIN = last 4 of phone).
- Offline read cache + write queue + auto-sync on reconnect; online/offline/sync banner.

## Verified
- Login (PIN 9298) → dashboard against live backend.
- Cash Call create → mark cash → owes/turn-in → totals update → delete cleanup (E2E, live).

## Backlog / Next
- P1: Native date picker on dashboard (currently prev/next/today).
- P1: Pull richer offline recompute of shift totals from optimistic entries.
- P2: Haptics on quick-mark; skeleton loaders.
- Note: Offline queue behavior best validated on a device build (Expo Go / EAS), not web.

## Test Credentials
See /app/memory/test_credentials.md (Owner PINs 9298 / 2626). Use "ZZTEST" marker + cleanup.

## Expansion — Fleet/Ops modules (2026-07-17)
Backend is now the LOCAL FastAPI/Mongo (`/app/backend/server.py`), single-company (westtown).
Added and tested (31/31 backend + full frontend E2E, iteration_4):
- **Fleet extended**: engine_hours, assigned_driver, insurance/registration/DOT/next-service expiry
  dates. `GET /fleet/alerts` flags oil-due-by-mileage + docs expired/expiring ≤30d. Fleet screen
  shows alert badges; add/edit form has all new fields.
- **Maintenance** (`/maintenance` GET/POST/DELETE): oil/tires/repair/parts w/ parts+labor cost,
  mechanic, notes, receipt photo. Auto-creates a linked expense (source="maintenance",
  maintenance_id) that feeds P&L and is cascade-deleted with the record. Costs hidden from
  dispatchers. In Fleet screen SERVICE panel (Maintenance tab = all users, Expenses tab = owner).
- **Owner Dashboard aggregations** (`/analytics`): revenue by driver, revenue by call type,
  unturned-cash total, trucks-needing-attention count, P&L profit margin. Shown in Analytics screen
  (attention banner taps through to Fleet).
- **Storage Yard** (`/storage`): intake (location/row-space, daily_rate, reason, entry photo),
  auto days_stored + accrued_fee, lien status workflow, release. Screen: ON LOT/ALL filter,
  accruing total, lien pills, release/delete.
- **Safety & Compliance** (`/inspections`): 10-item daily truck checklist, pass/fail + failed_items.
  Screen: truck picker, tap-to-fail checklist, history.

### Backlog / Next
- CRM (repeat customers, dealers, body shops, police agencies, customer history).
- AI queries ("How profitable was Truck 12?") — needs integration_expert + LLM (model TBD by user).
- Emergent push notifications for reminders (needs deploy + iOS/Android build to test).
- Refactor: split server.py into per-domain routers.

## Expansion Batch 2 & 3 (2026-07-17) — tested & passing (iteration_5, iteration_6)
- Custom date-range sales + P&L (Analytics Custom chip; monthly buckets when range >92 days).
- Driver Reminders (/reminders, seeded 34/17 categories): editable screen + daily AAA bar (goal 90%).
- Punch-in prompt: clocking an employee IN pops a truck-check + AAA modal w/ Start Inspection.
- Driver Scorecard (/scorecard): weekly auto metrics (calls/revenue/complaints/inspections) + owner
  manual metrics (AAA %, on-time %, response, damage, cleanliness); company AAA vs 90% goal.
- Today's Snapshot owner card on Dashboard (/dashboard/snapshot): revenue, calls, unturned cash,
  on-the-clock, trucks needing attention, open complaints.
- Fuel Management (/fuel*): on-site 1000-gal diesel tank (gauge + low<25% alert) + station accounts
  (Amoco N Ballenger gas, Amoco W Court diesel, Marathon N Saginaw diesel). Deliveries + truck fills,
  per-truck MPG, fuel-theft anomaly flags; deliveries/station-paid fills feed P&L (cascade-delete).
- New Driver Training (/training): 28-item one-on-one checklist (7 categories), per-trainee progress
  %, trainer+date stamps, MARK GRADUATED. Owner-only delete.

## Expansion Batch 4 (2026-07-17) — tested & passing (iteration_7)
- **CRM** (/customers): retail customers + dealer/body_shop/police/aaa accounts; search by name/phone;
  per-customer tow history + total spent (matched on customer_phone digits); owner-only delete.
- **AI Assistant** (/ai/ask, owner-only): Claude Sonnet 4.6 via emergentintegrations + EMERGENT_LLM_KEY.
  Answers grounded on live business-data JSON (month sales/expenses/profit, revenue by driver, unpaid/
  unturned cash, driver balances, trucks+alerts+month costs, storage, diesel tank). Chat screen w/
  suggested prompts. Q&A stored in ai_chats.
- Note: AI uses the Emergent universal key (balance top-up via Profile → Universal Key).

### Reminders / notifications
- **On-device daily reminders** (expo-notifications, local — no Firebase/server), fully editable in
  Company Settings: add/remove reminders, edit each label/message/time (12h + AM/PM), enable per-row.
  Defaults: 7 AM truck-check + AAA (schedule-aware) and end-of-shift at 5/7/9 PM + 1 AM. Config
  persisted in storage (reminders_config); schedules are idempotent (cancel-all then reschedule).
- **Schedule-aware morning reminder**: fires only on weekdays a driver is scheduled (WEEKLY triggers
  built from GET /schedule/active-weekdays, which reads employees' weekly schedule). Per-reminder
  "Only on scheduled work days" toggle. Falls back to daily if the schedule can't be fetched (offline).
- Lib: src/lib/notifications.ts. expo-notifications plugin in app.json.
  NOTE: reminders only FIRE on a real dev/production BUILD — not Expo Go or web preview (config UI works everywhere).
- Weekly AAA scorecard: DONE via native Share/Export button on the Scorecard screen.
- (Deferred) Emergent server push (broadcast to phones) — needs google-services.json + deploy/build.

## Expansion Batch 5 (2026-07-17) — Dynamic Pricing & Fee Overhaul (tested, iteration_8)
- **Cash Call wizard "How much?" step** now itemizes: editable SERVICE PRICE (base) + service quick-fill,
  ADD-ONS with typed $ amounts (Extra Equipment, 2nd Truck, Tire Plug), Deadhead miles (# × $/mi auto),
  and an optional 6% MI Sales Tax toggle. Live Subtotal / Tax / TOTAL box; payment step shows total +
  internal breakdown. Battery mode keeps the simple single-amount input.
- **Backend** (`server.py`): `EntryIn` accepts base_amount, extra_equipment, second_truck, tire_plug,
  deadhead_miles, tax_applied. POST /entries computes deadhead_amount = miles×deadhead_rate, subtotal,
  tax_amount (subtotal×sales_tax_pct when tax_applied), and authoritative `amount` = subtotal+tax.
  entry_public returns all breakdown fields. Dashboard/P&L unchanged (still read `amount`).
- **Settings-driven rates**: settings now hold sales_tax_pct (0.06), card_fee_pct (0.04), deadhead_rate (3.5).
  /summary card fee math uses card_fee_pct (was hardcoded 0.04). Owner edits all three in Company Settings →
  PRICING & FEES. Pre-existing settings docs fall back to defaults (no migration needed).
  Wizard reads rates live via SettingsContext (single source of truth).

## Batch 6 (2026-07-17) — Analytics tax/fee breakdown + CRM-in-wizard
- **P1 Analytics/Dashboard tax & fees**: /analytics and /summary now return tax_collected, addons_total,
  deadhead_total, card_fee_total (tax/add-ons are rolled into total_sales but surfaced separately).
  Analytics screen shows a "TAX & FEES" panel when any are non-zero.
- **P2 CRM in wizard**: new GET /customers/lookup?phone= returns matching CRM customer + tow-history
  stats (calls, total_spent, last_call) + recent tows. Wizard phone step debounce-looks-up and shows a
  "Repeat customer" banner (name, type tag, prior tows, $ spent, last date, notes). Verified E2E.
- P3 (server.py router refactor): DONE. server.py (2047 lines) split into core.py (foundation:
  db/auth/helpers/models/shared functions/seed) + routers/*.py (20 per-domain routers: auth, entries,
  billing, reference, staff, employees, timeclock, fleet, storage, safety, analytics, finance,
  complaints, reminders, scorecard, training, fuel, crm, ai, settings). server.py now 60 lines (app +
  include_router + startup/shutdown). Behavior-neutral; 88/88 regression tests pass (iteration_9).
  NOTE: routers use `from core import *` (core defines __all__ incl. underscore helpers). ai.py needs
  its own `import os` (stdlib not exported by core). Backup: none — server.py.bak removed after verify.

## Batch 7 (2026-07-18) — Per-call card fee + Battery separation + Offline sync fix
- **Per-call card fee**: Entry now has `card_fee` (bool, default True). Wizard payment step has an "Add 4%
  card fee" toggle (default ON); CallRow lets you tap the fee line to waive/re-add on existing card calls.
  /summary + /analytics compute card_fee_total only over CARD entries where card_fee != false; legacy
  entries (missing field) default to fee ON. Rate from settings.card_fee_pct. Tested 8/8 + E2E.
- **Battery separation**: Sheet has a type filter (All / Cash Calls / Batteries) filtering the list + count;
  battery kept as its own 'BATTERY SALES' subtotal in SummaryPanel and still counted in overall sales.
- **Offline sync fix**: queue now drains on app mount / when online / on foreground (was only on
  offline->online transition). Added a "SYNC NOW" button to the dashboard sync bar.
- KNOWN non-blocking web-only warning: RN-web "Unexpected text node" on some screens (no red screen,
  functionality unaffected; ignore per web-only warning guidance).

## Batch 8 (2026-07-18) — Editable driver/service on existing calls + native-crash fix
- **Reassign driver / change service after ring-up**: PATCH /entries/{id} now accepts `driver_name` and
  `service`. On the Sheet, tap the driver name (CallRow driver-edit) or the service line (service-edit) to
  edit inline — text input + quick-pick chips of known drivers/services. Empty driver_name is ignored.
  Driver balances/summary re-attribute to the reassigned driver. Tested 10/10 backend + 7/7 E2E.
- **FIXED native-crash bug**: CallRow meta used `{(e.customer_phone || e.ticket) && <Text/>}`; when both
  empty, `'' && <Text/>` leaked an empty string text node into a <View> (RN "Unexpected text node" — web
  warning, but crashes native builds). Fixed with a ternary (`? <Text/> : null`). Verified 0 errors
  (was ~24). GUARD: avoid `string && <JSX/>` — use `cond ? <JSX/> : null` or `!!string &&`.

## Batch 9 (2026-07-21) — Driver reassignment audit trail
- On reassigning a call's driver, a reason prompt appears (chips: Truck down / Unavailable / Closer unit /
  Shift change, or free text, or Skip). PATCH /entries/{id} accepts `reassign_reason`; backend appends a
  `reassignments` record {from,to,reason,at,by} (uses find current doc + $push; no dup on same-driver;
  non-driver patches don't record). CallRow shows latest as '↔ from → to · reason (by)  +N more'.
  Verified 4/4 backend + frontend SAVE/SKIP/CANCEL + reload persistence, 0 text-node errors (iteration_16).
