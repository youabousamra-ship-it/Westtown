# Westtown Towing — Native Mobile App Brief

Hand this to the **Mobile Agent** (Expo / React Native) to rebuild the existing web app
as a native iOS + Android app. Copy the "Prompt to paste" section below into the Mobile Agent.

---

## Prompt to paste into the Mobile Agent

> Rebuild my "Westtown Towing" cash-sheet tracker as a native Expo (React Native) app for
> iOS + Android. Reference my existing GitHub repo for the design, screens, and flows — match
> the current look and behavior.
>
> IMPORTANT — reuse the existing backend as-is, do NOT rebuild it:
> - API base URL: https://tow-payment-tracker.emergent.host/api
> - Auth: PIN-based login. `POST /api/auth/login` with body `{"pin":"1234"}` returns
>   `{ "access_token": "<JWT>", "user": {...} }`. Store the token and send it on every request
>   as `Authorization: Bearer <access_token>` (do NOT rely on browser cookies — native apps
>   use the Bearer header, which this API already supports). Token is valid 7 days.
> - Owner test PINs: 9298 (Owner 1), 2626 (Owner 2).
>
> Recreate these screens natively (match the black + amber theme):
> 1. PIN login keypad (4-digit) → on success go to dashboard
> 2. Dashboard: shift tabs (Full Day / Day 7a–5p / Evening 5p–1a / Night 1a–7a), date nav,
>    entries table, unmarked-calls banner
> 3. Guided Cash Call wizard: driver → amount (service price buttons) → service → source →
>    phone → ticket → payment (Cash / Card / Check / mark-later). Plus a short Battery Sale flow.
> 4. Mark payment on an entry (cash/card/check/canceled), "turned in" toggle, inline amount edit
> 5. Friday Payday report (owner-only) with CSV/share export
> 6. Driver Balances (owner-only) — charges − payments = balance, expandable ledger
> 7. Employee Directory (owner-only) — list + profile (balance, lifetime sales, call history)
> 8. Cash Payouts + Equipment/Damage charges

---

## Design reference
- Theme: solid black surfaces + amber (#f59e0b) accents; bold display headings, mono for numbers.
- Sharp / squared corners (no rounded pills), high-contrast, dispatcher-friendly big tap targets.
- Icons: lucide (lucide-react-native for Expo).

## Key API endpoints (all under /api, all require Bearer token except register/login)
- POST /auth/register, POST /auth/login, GET /auth/me, POST /auth/logout
- GET/POST /entries, PATCH /entries/{id}, DELETE /entries/{id}
- GET /summary?date=&shift=
- GET /payday?date_from=&date_to=  (owner only)
- GET /balances  (owner only)
- GET /employees, GET /employees/profile?name=  (owner only)
- GET/POST/DELETE /providers, /services, /equipment
- GET/POST /charges, POST /charges/settle, GET/POST/DELETE /payouts
- GET /staff, POST /staff, PATCH /staff/{id}, DELETE /staff/{id}  (owner only)
- GET /driver-names

## Data notes
- 4% credit-card fee is computed server-side (see /summary card_fee_total / card_charged_total).
- Shifts: day (7a–5p), evening (5p–1a), night (1a–7a).
- Amounts are numbers; format as currency in the UI.

## App Store submission checklist (after the native build)
- Apple Developer account ($99/yr) + Google Play Developer account ($25 one-time)
- App icons + screenshots + metadata
- Expo EAS Build → submit to App Store / Play Store
