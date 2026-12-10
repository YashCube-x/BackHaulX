# SUYASH.md — Frontend, Mobile App & UI/UX Changelog

**Developer:** Suyash  
**Owned Modules:** Module 5 (Web Shell & Design System), Module 6 (Customer/Seller Web), Module 8 (React Native Expo Driver App), Module 9 (Live Tracking `/track/[id]`) (Module 11 UI and Module 12 UI moved to Monika).

---

## Current Status
- **Active Phase (2026-12-09):** Landing redesigned to the reference layout (brand colors kept). Before that (2026-12-08): Landing redesign + Driver **PWA** (`/driver`) + 3D truck load planner (Three.js). PWA-first: `mobile/` (Expo) is paused. Earlier phases: Phase 1–2 — Modules 5 & 6 (`frontend/`) and Module 8 (`mobile/`) styled with Rapido-inspired Yellow & White aesthetic, Demo Mode ON by default, and verified against `API_CONTRACTS.md`.
- **Next Up:** (Modules 8 trip execution and 9 tracking done, PRs open) integration against live FastAPI + WebSocket endpoints.

---

## Change Log (Newest First)

### [2026-12-10] — Module 5: export shared `request()` helper (Fixes #110)
- What Changed: frontend/src/lib/api.ts — `request<T>(path, options)` is now exported (Bearer, or cookie + X-CSRF-Token; single-flight 401 refresh + one replay; typed ApiError; 204 returns undefined). No behaviour change for existing callers.
- Contract Impact: None
- Action needed: Monika: switch `/hub` (hubApi.ts) and `/invoice` (invoiceApi.ts) from raw fetch to `import { request } from "@/lib/api"` (blob/PDF downloads may keep fetch but must add credentials + CSRF); Suryansh: same for `/admin` (adminApi.ts, #76)

### [2026-12-10] — Module 5: landing page, ship image replaced with live-tracking art
- What Changed: frontend/src/components/landing/Art.tsx (ShipArt removed, new TrackArt), frontend/src/app/(site)/page.tsx (services card now "Live tracking & e-PoD", "Quick response" circle uses TrackArt)

### [2026-12-10] — Module 5/6/8: fix stuck leading "0" in number fields
- What Changed: new frontend/src/components/NumInput.tsx (keeps typed text locally); used in components/QuoteCalculator.tsx, components/ShipperPortalClient.tsx, app/driver/PageClient.tsx, app/driver/kyc/PageClient.tsx. Cause: numeric state made a cleared field show "0", so typing gave "05".
- Contract Impact: None
- Action needed: None

### [2026-12-10] — Module 6: e-PoD photo on Shipper Portal (Fixes #103)
- What Changed: frontend/src/lib/api.ts (`pod_photo_url?` on ConsignmentSummary, `assetUrl()` helper), frontend/src/components/shipper/LoadActions.tsx ("View e-PoD photo" link on DELIVERED/SETTLED loads, hidden when field absent)
- Contract Impact: Consumes additive `pod_photo_url` from contract PR #101 / backend PR #102 (both still open; UI is a no-op until they merge)
- Action needed: Suryansh: merge #101/#102; Monika: after merge, check a delivered load shows the photo link

### [2026-12-10] — Issues #44/#56: cookie-mode end-to-end verified against backend PR #48; 3 fixes
- What Changed: frontend/src/lib/api.ts only. (1) Cookie mode no longer writes access/refresh tokens to localStorage (user profile only). (2) In cookie mode `getAccessToken()` drops any stale Bearer token left from Bearer mode: the backend prefers the Authorization header over the cookie, so a stale token made every request 401 even with a valid HttpOnly cookie (reproduced in the browser). (3) `/auth/refresh` in cookie mode is sent with no body (`{}` returned 422 `refresh_token: Field required`).
- Verified (backend PR #48 on SQLite :8100 + frontend `NEXT_PUBLIC_AUTH_MODE=cookie`, Chromium): login sets 3 cookies + CORS credentials; no tokens in localStorage; shipper dashboard + `/disputes/my` 200 via cookie; page reload keeps session; POST without `X-CSRF-Token` → 403 CSRF_FAILED, with it passes; cookie refresh 200; logout then `/auth/me` 401. Bearer mode (default) untouched.
- Deployment note: cookies are `SameSite=Lax`, so cookie mode needs ONE origin (reverse proxy such as Caddy/nginx forwarding `/api` and `/ws` to FastAPI; Next.js rewrites do not proxy WebSockets). Cross-site hosts must stay on Bearer. `/admin` (adminApi.ts, Suryansh) still reads tokens from localStorage in Bearer mode; PR #91 covers its cookie-mode refresh.
- Contract Impact: None
- Action needed: Suryansh: consider making `RefreshRequest.refresh_token` optional so `{}` is accepted; Monika: add a cookie-mode login/refresh/logout case to e2e after #48 merges

### [2026-12-10] — Docs: defer Expo `mobile/` to Phase 2; Driver PWA is the V1 client (refs #55)
- What Changed: PRD.md (tech table, driver persona, fallback note), MODULES.md (Module 8 title, status, testing); all three logs
- Contract Impact: None
- Action needed: Suryansh and Monika: review/approve this shared-docs PR (it needs a second developer's approval)

### [2026-12-10] — Contract PR Update: Sandbox Payments, Worker Health & Notifications (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added Section 3E: `/payments/checkout/{order,verify}`, `/payments/payouts/{id}/retry`, `/admin/worker-health`, `/admin/notifications`); updated all 3 logs.
- Contract Impact: Additive & backward-compatible; existing Shipper/Driver flows unchanged.
- Action needed: None required immediately; optional future Shipper checkout modal can wire `/payments/checkout/{order,verify}`.

### [2026-12-10] — Contract PR Update: EXPIRED Consignment Lifecycle & Expiration Sweep (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added `EXPIRED` to `ConsignmentStatus` and `POST /api/v1/admin/consignments/expire-stale`); updated all 3 logs.
- Contract Impact: Additive enum (`EXPIRED`) and admin sweep endpoint; matches `StatusBadge.tsx` in PR #86.
- Action needed: None (already wired on frontend in PR #86).

### [2026-12-10] — QA bugs #70/#71/#78/#79/#80/#81 + EXPIRED status
- What Changed: components/QuoteCalculator.tsx (stack rate cards <420px, shrink-0 icon, wrap pill) #70; app/(site)/track/[id]/page.tsx (no nested main) #71; app/(site)/login/page.tsx (no "Create account" on ?as=staff) #78; components/Navbar.tsx (signed-out header on /login + /register again, mobile menu keeps site links when signed in) #79; components/ShipperPortalClient.tsx (aria-label/htmlFor on hubs + window inputs, clipboard failure message) #80; components/truck/TruckLoadView.tsx (mount 3D scene only near viewport) + TruckLoad3D.tsx (drop upstream THREE.Clock deprecation warning from @react-three/fiber) #81; lib/api.ts + components/StatusBadge.tsx (EXPIRED status, ahead of backend PR #62)
- Contract Impact: None (EXPIRED enum is added in advance of Suryansh's contract update)
- Action needed: Monika: retest #70, #71, #78, #79, #80, #81 (networkidle for #81 should now be lower); Suryansh: add EXPIRED to API_CONTRACTS.md

### [2026-12-10] — Issues #55/#56: auth-mode decision + mobile/ status
- What Changed: SUYASH.md only (decision record; no code change)
- Auth mode decision (#56): DEFAULT = Bearer (localStorage) for local dev and for any deployment where frontend and API are on different hosts (e.g. two `*.trycloudflare.com` subdomains): `SameSite=Lax` cookies are not sent cross-site, so cookie mode silently logs users out there. COOKIE MODE (`NEXT_PUBLIC_AUTH_MODE=cookie`) is recommended only for production behind ONE origin (Next.js rewrite/reverse proxy forwarding `/api` and `/ws` to FastAPI) where HttpOnly cookies + double-submit CSRF remove XSS token theft. Cross-site alternative is `SameSite=None; Secure` + CORS `allow_credentials` with an explicit origin list (backend change, Suryansh). Bearer path is unchanged and stays the fallback for mobile/non-browser clients.
- Not yet verified: cookie mode end-to-end (login, refresh, RoleGate, mutation, logout, upload) because backend PR #48 (`X-Auth-Mode: cookie`) is not on main. Verify after it merges, then close #44/#56
- mobile/ status (#55): proposal is to formally DEFER the Expo app (PWA `/driver` is the V1 driver client). `mobile/src/api/client.ts` + `types/contracts.ts` already track the live contract; screens/context are not at parity. Formal deferral needs a PRD.md/MODULES.md edit (shared files, all three logs) — not done here
- Contract Impact: None
- Action needed: Suryansh: confirm cookie/CORS settings for prod (single origin vs SameSite=None) and merge #48; Monika: add cookie-mode login/refresh/logout case to e2e after #48; Team: approve deferring mobile/ so Suyash can open the shared-docs PR

### [2026-12-10] — Contract PR Update: V2 Volumetric/Cargo, Curfews, Disputes/Ratings & Cookie/Geofence Security (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added `CargoCategory`, `DisputeReason`, `DisputeStatus`, `SettlementStatus.ON_HOLD`, volumetric/cargo fields on consignments/drivers/trips, `POST /api/v1/disputes`, `GET /api/v1/disputes/my`, `POST /api/v1/consignments/{id}/rate`, `/admin/disputes`, `/admin/audit-logs`, `/admin/consignments/{id}/geofence-override`, optional `override_code`, and `X-Auth-Mode: cookie` + `X-CSRF-Token`); updated all 3 logs.
- Contract Impact: Additive & backward-compatible; matches Suyash's PR #46 and Suryansh's `suryansh/v2-optimizer-disputes-security`.
- Action needed: Merge this contract PR first, then PR #34 and `suryansh/v2-optimizer-disputes-security`.

### [2026-12-10] — Issues #42/#43/#44: volumetric cargo, disputes + ratings, cookie auth, geofence override
- What Changed: frontend/src/lib/api.ts (cargo/volume types, disputes + rate endpoints, optional cookie/CSRF mode via NEXT_PUBLIC_AUTH_MODE=cookie, uploadFile 401 refresh, override_code); components/shipper/{CargoFields,LoadActions}.tsx + ShipperPortalClient.tsx; app/driver (KYC capacity_cbm, trip match volume + curfew toggle, RouteNotices, OtpSheet geofence override); mobile/src/api/client.ts (live API by default, refresh/logout/me, tracking_code type)
- Contract Impact: Uses endpoints from branch suryansh/v2-optimizer-disputes-security (POST /disputes, GET /disputes/my, POST /consignments/{id}/rate, volume_cbm/cargo_category, override_code). They are NOT in API_CONTRACTS.md on main yet
- Action needed: Suryansh: merge API_CONTRACTS.md for v2 features first, then the backend; Suyash: set NEXT_PUBLIC_AUTH_MODE=cookie only after backend CORS allows credentials; Monika: retest after backend merge

### [2026-12-10] — Navbar: profile circle + Login/Register
- What Changed: frontend/src/components/Navbar.tsx (signed-in: initials circle linking to role dashboard + small logout icon; signed-out: Login / Register)
- Contract Impact: None
- Action needed: None

### [2026-12-10] — Auth pages polish, logout dialog fix, favicon
- What Changed: frontend/src/app/(site)/login + register (white bg, consistent corners), components/SiteFooter.tsx (slim strip on auth pages), components/Navbar.tsx (signed-out header on /login and /register), components/ConfirmLogout.tsx (portal to body, fixes map overlapping the dialog), app/favicon.ico (brand truck)
- Contract Impact: None
- Action needed: None

### [2026-12-10] — Admin pages split, live map upgrade, logout confirm, hero spacing
- What Changed: frontend/src/app/admin/ (AdminSidebar, TripsPanel + /admin/trips, DriverKycPanel + /admin/driver-kyc, StaffPanel + /admin/staff, AdminMap hover trip cards + 3D truck + full-screen, page.tsx); components/ConfirmLogout.tsx used in Navbar, admin sidebar, driver profile; Navbar user pill links to role home; landing hero fills viewport. Edited admin/ at Suryansh's request.
- Contract Impact: None (uses existing /admin/control-tower, /admin/drivers, /admin/drivers/{id}/kyc, /admin/users)
- Action needed: Suryansh: review admin pages; optionally add `shipper_name` to consignments in /admin/control-tower (map card shows it when present)

### [2026-12-10] — Remove remaining mock data + admin Trips section
- What Changed: frontend/src/app/admin/page.tsx (DEMO data and isMockMode branches removed; new "Trips" sidebar item + section listing active/past trips from /admin/control-tower), app/(site)/login/page.tsx (demo-fill button and hardcoded demo creds removed), lib/api.ts (isMockMode shim removed). Edited admin/ at Suryansh's request.
- Contract Impact: None (uses existing GET /api/v1/admin/control-tower)
- Action needed: Suryansh: review admin Trips section; landing page truck showcase (static illustration) kept

### [2026-12-10] — Fix #37: public tracking via tracking_code + ws_token
- What Changed: frontend/src/lib/api.ts, components/track/useLiveTrack.ts, app/(site)/track/[id]/page.tsx, components/landing/TrackWidget.tsx, components/ShipperPortalClient.tsx, app/driver/trip/PageClient.tsx
- Contract Impact: Uses tracking_code and ws_token per API_CONTRACTS.md; falls back to numeric id if backend omits tracking_code
- Action needed: Monika: re-test /track/BHX-… logged out and /track/1 not-found, then close #37

### [2026-12-10] — Auth: adopt /auth/refresh + /auth/logout (Refs #32)
- What Changed: frontend/src/lib/api.ts (single-flight refresh on 401, api.logout), components/Navbar.tsx, app/driver/profile/PageClient.tsx
- Contract Impact: Uses /auth/refresh and /auth/logout per API_CONTRACTS.md; 404/405 treated as unavailable
- Action needed: Suryansh: merge backend for /auth/me, /auth/refresh, /auth/logout

### [2026-12-10] — Contract PR Update: Non-Enumerable `tracking_code` & `ws_token` (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added `tracking_code` `BHX-XXXXXXXX` on consignments + `ws_token` on `/consignments/{id}/track` and `/ws/track/{trip_id}?ws_token=...`; unauthenticated numeric tracking `{id}` now returns `404`).
- Contract Impact: Additive fields `tracking_code` & `ws_token`; public tracking URLs must use `tracking_code`.
- Action needed: Suyash: update `TrackWidget.tsx`, `ShipperPortalClient.tsx`, `track/[id]/page.tsx`, `useLiveTrack.ts`, `driver/trip/PageClient.tsx`, and `lib/api.ts` (completed in PR #38). Monika: cover `tracking_code` in `/track` E2E.

### [2026-12-10] — Contract PR: `/auth/me`, `/auth/refresh`, `/auth/logout` & protected `/uploads` (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added `GET /api/v1/auth/me`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, and documented Bearer/signed-URL protection on `GET /uploads/{prefix}/{filename}`).
- Contract Impact: Additive auth endpoints (`GET /auth/me` matches `api.getMe()` from PR #33); `GET /uploads/...` requires Bearer auth or signed URL.
- Action needed: Suyash: optional `/auth/refresh` & `/auth/logout` wiring; delete `isMockMode()` shim after `suryansh/fix-long-corridor-matching` merges. Monika: include `/auth/me` KYC sync in E2E.

### [2026-12-10] — Fix #31 (no mock/demo data) and #32 (auto-sync) (Modules 5, 6, 8, 9)
- What Changed: `frontend/src/lib/api.ts` (all mock handlers, `setMockMode`, localStorage mock flags, auto-mock-on-TypeError removed; network failures now throw `NETWORK_ERROR`; stale `backhaulx_mock_*` keys cleared; new `api.getMe()` + `submitDriverKyc` updates the stored user); `lib/driverMock.ts` deleted; `lib/useSessionUser.ts` (`useKycSync`, 5 s poll while tab visible and not VERIFIED, plus focus/visibility); `components/driver/{DriverContext,useGpsTelemetry}.tsx` (no simulated drive, empty `booked`, re-sync `/trips/active` on focus); `components/track/useLiveTrack.ts`; `app/driver/{trip,earnings}/PageClient.tsx`; `components/LandingTruck.tsx` (inline static showcase); `components/ShipperPortalClient.tsx` (quiet 8 s poll + focus refresh); `app/(site)/{login,track/[id]}/page.tsx`.
- Contract Impact: `api.getMe()` calls `GET /api/v1/auth/me` as described in issue #32. It is not in API_CONTRACTS.md and the backend returns 404 today; the client treats 404/405/401 as "not available" and stops polling, so nothing breaks until Suryansh ships it.
- Action needed: Suryansh: (1) merge the `/auth/me` contract PR + backend (shape `{id,name,phone,email,role,kyc_status}`); (2) `frontend/src/app/admin/page.tsx` still imports `isMockMode` and has `DEMO_*` branches: `api.ts` keeps a temporary `isMockMode()` shim that always returns false so admin compiles; remove the demo code there and then delete the shim. Monika: e2e that a driver KYC approval shows without logout, and shipper status changes appear without refresh.

### [2026-12-10] — UI: shipper "My loads" route + 5px corners, landing services card (Modules 5, 6)
- What Changed: `frontend/src/components/ShipperPortalClient.tsx` (pickup/drop route row with distance on every load card, 5px corners, flat panel), `frontend/src/components/StatusBadge.tsx` (5px), `frontend/src/app/(site)/page.tsx` (removed "Air transportation" card, added "Part-load pooling"). No backend change.
- Contract Impact: None (reads existing `pickup_name`/`dropoff_name` + coords from `GET /api/v1/consignments/my`; demo titles fall back to "(A -> B)")
- Action needed: None

### [2026-12-09] — UI: /admin sidebar redesign, 5px corners, optimistic KYC (Module 10, issue #28)
- What Changed: `frontend/src/app/admin/page.tsx` (sidebar layout, 5px corners, "Verified"/"Rejected" labels, motion animations, optimistic KYC decision, memoised map), `frontend/src/app/admin/AdminMap.tsx` (Leaflet mount gate fixes `getPane() is undefined`). Edited on Suyash's request although the folder is Suryansh's; see issue #28. No backend change.
- Contract Impact: None
- Action needed: Suryansh: review the optimistic `handleKycDecision` (no `loadAll()` after PATCH) and the sidebar structure; keep future admin edits based on this merge.

### [2026-12-09] — UI: remove Demo/Live mode toggle everywhere (Modules 5, 8)
- What Changed: `frontend/src/components/Navbar.tsx` (desktop pill + mobile row removed), `frontend/src/app/driver/profile/PageClient.tsx` (Demo mode switch removed). No backend change. Mode is now set only by `NEXT_PUBLIC_USE_MOCK_API` (local `frontend/.env.local`, git-ignored); the offline auto-fallback in `lib/api.ts` is untouched.
- Contract Impact: None
- Action needed: Suryansh / Monika: to run the frontend against the live API, create `frontend/.env.local` with `NEXT_PUBLIC_USE_MOCK_API=false` and `NEXT_PUBLIC_API_URL=http://localhost:8000`; clear a stale `backhaulx_mock_mode` in localStorage if the UI still shows demo data.

### [2026-12-09] — Fix #23: driver keeps accepted trip across reload / duplicate Accept (Module 8)
- What Changed: `frontend/src/lib/api.ts` (`getActiveTrip`, `ActiveTripResponse`); `components/driver/DriverContext.tsx` (hydrate from `GET /trips/active`, in-flight guard, 409 re-checks the server instead of wiping ACCEPTED); `app/driver/PageClient.tsx` (Accept disabled while submitting); `app/driver/trips/PageClient.tsx` (shows accepted loads); `app/driver/trip/PageClient.tsx` (loading state while hydrating)
- Contract Impact: Uses `GET /api/v1/trips/active` (API_CONTRACTS.md 3C, PR #24 + backend PR #25)
- Action needed: Monika: e2e for accept, reload, and `/driver/trip` still showing the trip. Suryansh: PR #25 conflicted with main after #24 (log files); merge was resolved by Suyash by keeping both entries.

### [2026-12-09] — Contract PR: GET /api/v1/trips/active for driver active-trip hydration
- What Changed: `API_CONTRACTS.md` only (additive): `GET /api/v1/trips/active` returning `null` or `{trip_id, status, origin_name, dest_name, advance_amount, google_maps_url, consignments}`.
- Contract Impact: Additive, backward compatible.
- Action needed: Suyash: after contract + backend PRs merge, update `DriverContext.tsx` / `driver/PageClient.tsx` / `driver/trips/PageClient.tsx` / `lib/api.ts` to disable Accept while in-flight, not wipe `ACCEPTED` on `409`, hydrate active trip from `GET /api/v1/trips/active`, and display accepted loads on `/driver/trips`. Suryansh: implement `GET /api/v1/trips/active`. Monika: add e2e for accept + reload persistence.

### [2026-12-09] — Infra note: shared Neon Postgres (no code change)
- What Changed: nothing in the repo. Local `backend/.env` now points `DATABASE_URL` at a Neon project (Singapore, PostGIS 3.6). Migrations 0001–0002 + `python -m app.seed` ran fine against it; login and quote verified.
- Contract Impact: None
- Action needed: Suryansh: Neon URL must use `postgresql+asyncpg://...?ssl=require` (asyncpg rejects `sslmode`/`channel_binding`); use the direct (non-`-pooler`) host for Alembic. Consider adding this as a comment in `backend/.env.example`. Ask Suyash privately for the shared URL and `JWT_SECRET` (never commit them).

### [2026-12-09] — Fix: #19 TruckLoad3D unmount crash, #20 driver instant-nav errors (Modules 5, 9)
- What Changed: `frontend/src/components/truck/TruckLoad3D.tsx` (bay labels now WebGL `<Text>` instead of drei `<Html>`); `frontend/src/app/driver/**/page.tsx` split into server wrapper (`export const instant = false`) + `PageClient.tsx`; `driver/layout.tsx` also `instant = false`
- Contract Impact: None
- Action needed: None

### [2026-12-09] — Fix: live-mode gaps found by QA (Modules 5, 8, 9)
- What Changed: `frontend/src/lib/api.ts` (live login/register now save the session; `uploadFile` -> POST /uploads; `acceptTrip(id, ids?)` sends `consignment_ids`; `getLedger`; `trip_id` + stop fields in types); `driver/kyc` and `driver/trip` pages (real uploads, real pickup/drop from the consignment instead of DEMO_STOPS); `DriverContext.tsx` (partial accept, stop GPS once all loads are delivered); `useLiveTrack.ts` (WebSocket from the snapshot's `trip_id`); `driver/page.tsx`, `driver/profile`, `driver/earnings` (name and KYC from the session, live ledger with loading/empty/error); new `lib/useSessionUser.ts`, `components/driver/KycBadge.tsx`; `PwaRegister.tsx` + `public/sw.js` (dev unregisters old workers and clears `bhx-*` caches, failed fetches no longer throw, cache `bhx-v2`).
- Contract Impact: None. Uses POST /api/v1/uploads (A2), `trip_id` on track, `consignment_ids` on accept, GET /api/v1/payments/ledger, all already in the backend on main.
- Action needed: Suryansh: none. Monika: add e2e for live login, KYC upload, partial accept and /track without ?trip. Note: seed/dev DB used SQLite, so PostGIS paths are still untested end to end.

### [2026-12-09] — UI: landing closer to reference (Module 5)
- What Changed: `frontend/src/app/(site)/page.tsx` (box icon in hero, promo banner now brand-yellow with two linked inset images and a round ship image), `components/landing/{Ribbon,Art}.tsx` (yellow ribbon with ink text, `BoxIcon`, `ShipArt` slice fit).
- Contract Impact: None.
- Action needed: None

### [2026-12-09] — UI: landing redesign from reference layout, brand colors kept (Module 5)
- What Changed: `frontend/src/app/(site)/page.tsx` (new hero + tracking widget, diagonal ribbon, value proposition, services cards, promo banner, testimonial-style slider; quote calculator, corridor, 3D truck, steps, comparison, trust kept); new `frontend/src/components/landing/{Art,Ribbon,TrackWidget,CallbackForm,FactSlider}.tsx`; new `frontend/src/components/SiteFooter.tsx` (dark footer, call-back form on `/` only); `Navbar.tsx` (centered links, outlined CTA); `(site)/layout.tsx`; `globals.css` (ribbon keyframes). Colors unchanged (yellow #F5C400, ink #111111, #FAFAF7); all art is SVG.
- Contract Impact: None. Track widget routes to existing `/track/[id]`. Call-back form is UI only (no lead endpoint in `API_CONTRACTS.md`).
- Action needed: Suryansh: if a call-back/lead endpoint is wanted, propose it in `API_CONTRACTS.md` first. Monika: none.

### [2026-12-08] — UI: premium OTP sheet, tracking page, KYC (Modules 8, 9)
- What Changed: `components/driver/OtpSheet.tsx` (spring bottom sheet, drag-down to close, 4 OTP boxes over one real input so autofill still works, shake on wrong OTP); `/track/[id]` reveal and animated timeline checks; `/driver/kyc` stagger and press feedback. Logic and API calls unchanged.
- Contract Impact: None
- Action needed: Monika: OTP field is still `#otp-input` (one input), now visually 4 boxes; fill it as before.

### [2026-12-08] — Role-based login + hidden role pages (Modules 5, 6, 8)
- What Changed: login/register now have two tabs ("I send goods" = role SELLER, "I drive a truck" = DRIVER); landing page and Navbar no longer show shipper/driver pages or driver section; `RoleGate` (client guard) on `/driver/*` (DRIVER only) and `/shipper` (SELLER/CUSTOMER); after sign-in each role lands on `lib/roles.ts` `homeFor()`: DRIVER `/driver`, SELLER/CUSTOMER `/shipper`, ADMIN `/admin`, HUB_STAFF `/hub`. Hidden `/login?as=staff` for ADMIN/HUB_STAFF. Public register no longer offers HUB_STAFF/CUSTOMER. `api.login(body, mockRole)` second arg is demo-mode only.
- Contract Impact: None (uses existing `/auth/login`, `/auth/register`, `role` in user). Note: the guard is UX only; the backend must enforce roles on every endpoint from the JWT.
- Action needed: Suryansh: enforce role checks per endpoint; `/admin` must check `ADMIN` (his folder). Monika: `/hub` should check `HUB_STAFF` (can reuse `components/auth/RoleGate`); staff accounts are created by admin, not public register. e2e: login via tabs, driver lands on `/driver`, shipper on `/shipper`, cross-role visit redirects.

### [2026-12-08] — UI: premium motion on shipper portal (Module 6)
- What Changed: `components/ShipperPortalClient.tsx`: header and cards reveal, active-load count-up, sliding filter pill, animated list enter/exit/hover, created-banner spring, press feedback; copy trimmed ("Your shipments", "New load", "My loads"). Behaviour and API calls unchanged.
- Contract Impact: None
- Action needed: Monika: e2e selectors changed: heading "Your shipments", submit button text "Post load" (was "Post LTL Consignment & Generate OTPs").

### [2026-12-08] — UI: premium motion on all driver pages (Module 8)
- What Changed: `components/driver/ui.tsx` (Stack/Rise stagger, Pop, spring Switch, animated Bar, press feedback); applied to `/driver`, `/driver/trips`, `/driver/trip`, `/driver/earnings`, `/driver/profile`: staggered entry, animated truck-load bar, earnings bars grow, count-up money, offer/accepted/complete cards pop, step bars fill. Copy trimmed. Browser-verified flow: find loads, accept, start trip.
- Contract Impact: None
- Action needed: None

### [2026-12-08] — UI: premium motion + shorter copy (Modules 5, 8)
- What Changed: added `motion` (v12; v15 is not installable from the registry right now). `components/motion/{primitives,HoverLift,CorridorAnimated,MotionRoot}.tsx`; landing copy cut by about half with word-reveal headline, scroll reveals, staggered cards, count-up prices, self-drawing NH-19 corridor; driver PWA `template.tsx` page transitions, shared-layout nav indicator, tap feedback. `MotionConfig reducedMotion="user"` respects OS setting.
- Contract Impact: None
- Action needed: Monika: e2e should wait for `networkidle` or an element, not fixed delays; animations finish in under 2s.

### [2026-12-08] — Chore: lint clean
- What Changed: `npx eslint src` now 0 errors (justified `set-state-in-effect` disables in Navbar, QuoteCalculator, ShipperPortalClient, driver profile).
- Contract Impact: None
- Action needed: Monika: CI can enforce `npx eslint src` in `frontend/`.

### [2026-12-08] — Module 9: Live tracking `/track/[id]`
- What Changed: `frontend/src/app/(site)/track/[id]/page.tsx`, `components/track/{TrackMap,TrackMapView,useLiveTrack}.ts(x)`, `lib/polyline.ts`, "Track live" link in `ShipperPortalClient.tsx`, Navbar wrapped in Suspense in `(site)/layout.tsx`; deps `leaflet`, `react-leaflet`, `@types/leaflet`. Uses `GET /consignments/{id}/track` snapshot, then `ws://.../ws/track/{trip_id}` (LOCATION_UPDATE, STATUS_CHANGE) with exponential backoff and 10-30s REST polling fallback; demo mode simulates a drive on NH-19.
- Contract Impact: None changed. Gaps: (a) track response has no `trip_id`, so the link passes `?trip=<assigned_trip_id>` from `ConsignmentSummary`; (b) `route_polyline` format is not specified, decoded as Google encoded polyline (precision 5), else no route line drawn.
- Action needed: Suryansh: confirm `route_polyline` encoding and consider adding `trip_id` to the track response (contract PR first). Monika: e2e on `/track/901?trip=4201` (demo mode shows map, ETA, 4-step timeline).

### [2026-12-08] — Module 8: Driver PWA trip execution (`/driver/trip`, `/driver/kyc`)
- What Changed: `frontend/src/app/driver/trip/page.tsx` (share location every 5s via `useGpsTelemetry`, pickup OTP, delivery OTP + PoD photo, stop distances), `frontend/src/app/driver/kyc/page.tsx`, `components/driver/OtpSheet.tsx`, `useGpsTelemetry.ts`, `DriverContext.tsx` (execution state), `lib/geo.ts`, `lib/driverMock.ts`, `lib/api.ts` (mocks for location, verify-pickup OTP 1234, verify-delivery OTP 5678). Links added from Home, Trips, Profile.
- Contract Impact: None changed. Gaps: (a) no upload endpoint for `pod_photo_url` / KYC `doc_url` (live mode blocks with a message; demo uses a blob URL); (b) `ConsignmentSummary` has no pickup/drop coordinates (distances are demo-only); (c) track response has no delivery OTP.
- Action needed: Suryansh: add an upload endpoint (or presigned URL) to API_CONTRACTS.md via contract PR, and stop coordinates on consignment summaries. Monika: e2e path `/driver` broadcast, Accept, `/driver/trip`, OTP 1234, then 5678.

### [2026-12-08] — UI/UX redesign: landing, Driver PWA, 3D truck load planner (Modules 5, 6, 8)
- **What Changed:**
  - Stitch project "BackHaulX — Landing + Driver PWA" (design system "BackHaulX Highway": signal yellow #F5C400, ink #111, Bricolage Grotesque / Inter / JetBrains Mono). Screens: landing, driver home, truck load planner.
  - `frontend/src/app/(site)/` route group (landing, `/login`, `/register`, `/shipper`) with Navbar + footer; `frontend/src/app/driver/` is the PWA shell (no site navbar): Home, Trips (3D planner), Earnings, Profile, 4-tab bottom nav, pull-to-refresh.
  - PWA: `src/app/manifest.ts`, `public/sw.js` (shell cache, never caches `/api/*`), `public/icons/*`, `components/PwaRegister.tsx` (production only).
  - 3D: `components/truck/TruckLoad3D.tsx` (react-three-fiber + drei), `TruckLoadPlanner.tsx`, `lib/loadPlanner.ts` (6 bays: L1-L3 lower 3,600 kg each, U1-U3 upper 2,400 kg each; best-fit, heavy low, split, never overfills).
  - 3D truck model upgraded: `components/truck/TruckModel.tsx` (rounded cab, windshield, grille, headlights, mirrors, exhaust, tyres with rims, fuel tank, framed container, contact shadow) + `truckConstants.ts`. Pure Three.js geometry, no external model or CDN.
  - `lib/api.ts`: added mock handlers for `matchTrip` / `acceptTrip` / `declineTrip` (shapes exactly as `API_CONTRACTS.md`).
- **Contract Impact:** None changed. Compartment layout is client-side only. **Gap:** driver choosing a subset of a matched bundle is not in the contract (`/trips/{id}/accept` accepts the whole bundle). In live mode the UI blocks partial accept; in demo mode it is allowed.
- **Action needed:**
  - Suryansh: decide whether `POST /api/v1/trips/{trip_id}/accept` should take optional `consignment_ids: number[]` for partial pickup (contract PR first). Also expose loaded cargo per trip if the 3D view should show real booked weight (today it is demo data in `lib/driverMock.ts`).
  - Monika: e2e targets are `/`, `/driver` (broadcast, Accept), `/driver/trips` (tick loads, Confirm). CI: `npm run build` in `frontend/` passes; `npx eslint src` has 4 `react-hooks/set-state-in-effect` errors (Navbar, QuoteCalculator, ShipperPortalClient, driver profile): known tech debt, not blocking.
  - Suyash: Module 9 `/track/[id]` is next; `mobile/` stays paused.


### [2026-12-08] — Team onboarding: Monika joined
- **What Changed:** Module 11 UI (Invoice PDF) and Module 12 UI (`/hub` PWA) moved from Suyash to Monika. `AGENTS.md` now covers 3 developers + git rules.
- **Contract Impact:** None.
- **Action needed:** Suyash: do not build `/hub` or invoice UI; read `MONIKA.md` in every pre-flight; stage only owned paths and use `suyash/*` branches + PRs.

### [2026-12-07] — Module 8: Driver Partner Mobile App (React Native / Expo)
- **What Changed:**
  - Scaffolded Expo TypeScript Driver App in `mobile/`.
  - `mobile/src/types/contracts.ts`, `mobile/src/api/client.ts`, `mobile/src/api/mockData.ts`: Typed API client strictly matching `API_CONTRACTS.md` (Auth, KYC, Trip Match/Accept/Decline with `409 Conflict` handling, 5s GPS stream, Pickup/Delivery OTP + e-PoD) with offline mock fallback toggle.
  - `mobile/src/hooks/useGpsTelemetry.ts`: 5-second GPS location streamer (`POST /api/v1/trips/{id}/location`) with simulated highway fallback.
  - `mobile/src/screens/LoginKycScreen.tsx`, `BroadcastTripScreen.tsx`, `ActiveTripScreen.tsx`, `EarningsLedgerScreen.tsx`, plus `DetourOfferCard.tsx` and `OtpPodModal.tsx`: Full driver flow including KYC upload, empty return trip broadcast, detour profit breakdown, Google Maps deep-link launcher, geofenced OTP + e-PoD photo verification, and earnings ledger.
- **Contract Impact:** Strictly matches `API_CONTRACTS.md` v1.
- **For Suryansh:** Driver app is ready to connect to live `http://localhost:8000` endpoints (Modules 1, 3, 4, 7).

### [2026-12-07] — Modules 5 & 6: Next.js Web Shell, Auth UI, Quote Calculator & MSME Shipper Portal
- **What Changed:**
  - Scaffolded Next.js App Router + TypeScript + Tailwind CSS in `frontend/`.
  - `frontend/src/lib/api.ts`: Shared typed API client strictly matching `API_CONTRACTS.md` enums, endpoints, and error format, with offline mock fallback toggle.
  - `frontend/src/lib/corridors.ts`: Indian highway corridor presets (NH-19, NH-48, NH-60) & city hubs.
  - `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css`, `frontend/src/components/Navbar.tsx`, `frontend/src/components/StatusBadge.tsx`: Design system, responsive navigation, and offline mock mode toggle.
  - `frontend/src/app/login/page.tsx`, `frontend/src/app/register/page.tsx`: Auth UI (`SELLER`, `CUSTOMER`, `DRIVER`, `HUB_STAFF`).
  - `frontend/src/app/page.tsx`, `frontend/src/components/QuoteCalculator.tsx`: Landing page with Market FTL vs BackHaulX Pooled Rate calculator (`POST /api/v1/consignments/quote`).
  - `frontend/src/app/shipper/page.tsx`, `frontend/src/components/ShipperPortalClient.tsx`: MSME Seller Portal to post LTL consignments (`POST /api/v1/consignments`) and view active bookings + Pickup/Delivery OTPs (`GET /api/v1/consignments/my`).
- **Contract Impact:** Strictly matches `API_CONTRACTS.md` v1.
- **For Suryansh:** Frontend builds cleanly (`npm run build` passes). Ready to connect to live `http://localhost:8000` endpoints as Modules 1–4 come online.
### [2026-12-08] — Contract PR: uploads, trip_id on track, stop coords, partial accept
- What Changed: `API_CONTRACTS.md` only (additive): `POST /api/v1/uploads`; `trip_id` on track response + polyline encoding; pickup/dropoff fields on `GET /consignments/my`; optional `consignment_ids` on `POST /trips/{id}/accept`.
- Contract Impact: Additive, backward compatible. Frontend already works without them (demo data, UI blocks in live mode).
- Action needed: Suryansh: review and implement after merge. Suyash: wire upload + trip_id once merged. Monika: add e2e for upload and partial accept after backend lands.

### [2026-12-07] — Project Kickoff & Documentation Setup
- **What Changed:** Initialized `BackHaulX` repository structure, `PRD.md`, `MODULES.md`, `API_CONTRACTS.md`, `AGENTS.md`, and `GITHUB_WORKFLOW.md`.
- **Contract Impact:** None (baseline contracts established).
- **For Suryansh:** Please review `MODULES.md` (Modules 1–4, 7, 10) and `API_CONTRACTS.md`, then start with Module 1 (Auth/KYC) & Module 2 (PostGIS schema + Alembic) on a `suryansh/*` branch.
