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
