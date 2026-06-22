# Flint Towing — Cash Sheet (PRD)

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

## Backlog / Next
- P1: End-of-shift "close shift" lock that blocks closing while UNMARKED calls remain.
- P1: Per-driver payday report (date range) — total owed vs turned in.
- P2: Role-gated admin reports / weekly & monthly rollups + CSV export.
- P2: Password complexity on register; secure cookies in production.
- P2: Search/filter by driver name.
