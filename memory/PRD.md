# Westtown Towing — Cash Sheet (PRD)

## Company
Westtown Towing · 3830 Corunna Rd, Flint, MI 48532 · 810-237-1100

## Original Problem Statement
A digital replacement for Flint Towing's paper cash sheet. Dispatchers log each driver cash call when the phone rings (driver name + cash amount + customer phone + source). Later they mark each call as Cash, Credit Card, Check, or Canceled. The core pain: dispatchers forget to mark calls, so credit-card/canceled calls get mistaken for cash, causing payday fights with drivers. The app must make marking fast and impossible to forget, track who owes what, and keep year-long history.

## Architecture
- **Frontend**: React (CRA + craco), TailwindCSS, shadcn/ui, lucide-react, sonner. Theme: Swiss/high-contrast light, Chivo + IBM Plex fonts.
- **Backend**: FastAPI, all routes under `/api`. JWT email/password auth (bcrypt), httpOnly cookie + Bearer token.
- **DB**: MongoDB (collections: users, entries, providers). UUID string ids for entries/providers.
- **Note**: craco.config.js patched to bridge webpack-dev-server v5 schema (onAfterSetupMiddleware/https) since react-scripts targets v4.

## User Personas
- **Dispatcher**: logs calls live, marks payments, tracks turn-ins during a shift.
- **Admin/Office (seeded)**: same powers; reviews historical days and balances.

## Core Requirements (static)
- Log cash call: driver, amount, customer phone, provider/source.
- Mark payment: Cash / Card / Check / Canceled (one tap). Default = OPEN/UNMARKED.
- Cash payment => driver OWES until "Turned In".
- Battery sales tracked separately (driver + amount).
- 3 shifts (day 7-17, evening 17-1, night 1-7) + Full Day view.
- Editable providers list (presets seeded).
- Historical date navigation.
- Persistent UNMARKED badge + red warning banner until resolved.
- Summary: totals, cash/card/check, owed, turned-in, battery, per-driver balances, sales by source.

## Implemented (2026-06-22)
- JWT auth (login/register/me/logout), seeded admin, idempotent seed.
- Entries CRUD + PATCH marking logic; providers CRUD; summary aggregation.
- Full dashboard UI: Quick Add, shift tabs, date nav, entries table with one-tap marking + turn-in, summary panel, providers dialog, unmarked banner.
- Tested: 15/15 backend, 12/12 frontend flows pass.

## Iteration 2 (2026-06-22) — PIN auth + roles + card fee
- Login is PIN-only (4 digits). Owners seeded: 9409 (Owner 1), 3110 (Owner 2), role "owner". Dispatchers self-register name+PIN.
- Owner-only Staff management (add/edit/delete; last-owner demotion guard).
- 4% credit card fee shown on card rows and summary (computed, not stored).
- Optional Ticket/Call # field on each call.
- Tested: 19/19 backend, all frontend flows pass.

## Iteration 3 (2026-06-22) — services, editable amount, reminders
- Editable amount inline on any row (for distance/priority/accident pricing).
- Service selector with seeded starting prices (Towing 65, Winch-out 80, Tire Change 50, Jump Start 50, Air Delivery 50, Fuel-Gas 55, Fuel-Diesel 175, Roadside 50, Accident Tow 150); auto-fills amount, stays editable; managed via Services dialog.
- 30-minute reminder modal to close out UNMARKED calls (auto every 30 min + "Review & mark now" button) with one-tap Cash/Card/Check/Cancel; optional browser notification.
- Mobile/tablet friendly; a11y dialog descriptions.
- Rebranded to Westtown Towing with address/phone on login.
- Tested: 25/25 backend, 13/13 frontend flows pass.

## Iteration 4 (2026-06-22) — payday report + driver charges
- One-click Payday report per driver (date range): cash owed vs turned in + equipment & damage charges + Net Owed, with CSV export.
- Charge a Driver dialog for equipment (Jump Box, Lockout Kit, Jack, Four-Way, Uniforms, Chains, Straps, Bridle) and damages; equipment presets manageable with prices.
- Tested: 100% backend + frontend.

## Iteration 5 (2026-06-22) — owner PINs, approvals, balances, payouts
- Owner PINs changed to 9298 / 2626 (old 9409/3110 retired on startup).
- Dispatcher self-register now requires OWNER APPROVAL (pending status; cannot log in until approved).
- Owner-only Driver Bills/Balances: running balance (equipment+damages+loans − payments); record Friday payments to subtract or add charges. Payday + Balances are owner-only.
- Cash Payout button: employee loan (adds to driver balance), supplies, or other; "Cash Paid Out" panel with delete.
- Tested: 100% after fixes.

## Iteration 6 (2026-06-22) — easy employee add
- Staff dialog captures Name + Cell phone; PIN auto-fills from the last 4 digits of the phone (editable). Phone shown in staff list. Payday endpoint tightened to owner-only.
- Tested: 64/64 backend pytest, frontend critical flows 100%.

## Iteration 7 (2026-06-22) — employee directory & profiles
- Owner-only "Employees" directory: list of staff with phone, role, current bill balance and call count.
- Tap a name -> profile: click-to-call phone, Bill Balance, Lifetime Sales, Cash Not Turned In, bill ledger, and full cash-call history.
- Backend: GET /api/employees, GET /api/employees/profile (owner-only); balances refactored into shared helper.
- Tested: 69/69 backend pytest, frontend flows 100%.

## Iteration 8 (2026-06-22) — guided Call Wizard
- Replaced the all-at-once Quick Add form with a step-by-step wizard launched by big "Cash Call" / "Battery Sale" buttons.
- Cash Call steps: Driver → Amount (with service price buttons) → Service → Source → Phone → Ticket → Payment. Driver step offers tap-buttons of known names; optional steps skippable; final step marks Cash/Card/Check or "add unmarked".
- Battery: shorter Driver → Amount → Payment flow.
- Backend: GET /api/driver-names powers the name buttons.
- Tested: 75/75 backend pytest, frontend flows 100%.

## Iteration 11 (2026-06-08) — Progressive Web App (PWA)
- App is now installable ("Add to Home Screen") as a standalone app named "Westtown Towing" (short name "Cash POS").
- Added public/manifest.json (standalone display, amber theme #f59e0b, black bg), app icons (192/512 + maskable), apple-touch-icon, favicon.
- Added public/service-worker.js (network-first app-shell caching; /api/ calls always hit network to keep data live) registered in src/index.js.
- Updated public/index.html PWA meta tags + title. Verified: manifest loads, SW registers, app renders. NOTE: changes are in PREVIEW — user must click Deploy to push live.

## Iteration 12 (2026-06-08) — code-quality refactor (behavior-preserving)
- Backend server.py: split high-complexity `payday()`, `summary()`, `_driver_balances()`, `update_staff()` into small helpers + added type hints. `CARD_FEE_RATE=0.04` named constant. Verified 29/29 pytest, identical math.
- Frontend: extracted Dashboard data-fetching + all mutations into new `hooks/useLedger.js` (Dashboard 397→307 lines); extracted CallWizard step rendering into `components/WizardStepBody.jsx` (CallWizard 351→160 lines). Removed dead `addEntry`.
- Tests: `is True/False` → `== True/False`; `random.randint` → `secrets.randbelow` in test files.
- HELD (false positives, would break app): server.py `is not None` (correct idiom); React exhaustive-deps additions (the 30-min reminder effect intentionally uses a ref + `[]` — adding deps recreates the interval); logger.js console is dev-only guarded. BalancesDialog/DirectoryDialog splits deferred (cohesive JSX, lower priority).
- Verified iteration_12: 29/29 backend + all frontend flows, zero regression.

## Backlog / Next
- P1: Driver login so drivers mark their own calls (deferred per owner).
- P2: Login currently treats any unknown PIN as register — consider distinguishing.
- P2: Weekly/monthly owner rollup reports.
- P2: Split server.py into routers (>800 lines); secure cookies in production.
