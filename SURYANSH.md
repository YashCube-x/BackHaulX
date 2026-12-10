# SURYANSH.md — Backend, Algorithms & Control Tower Changelog

**Developer:** Suryansh  
**Owned Modules:** Module 1 (Auth & KYC), Module 2 (PostGIS & Corridor Pruning), Module 3 (OR-Tools PDPTW & Marginal Pricing), Module 4 (State Machine, OTP & e-PoD), Module 7 (WebSocket & Redis Geo Telemetry), Module 10 (Ops Admin Control Tower `/admin`), Module 11 Backend (Escrow & Ledger), Module 12 Backend (Optional Bot Webhook).

---

## Current Status
- **Active Phase:** Module 12 outbound WhatsApp / SMS notification abstraction (`SURYANSH-05` / `#61`) on `suryansh/m12-notification-service`
- **Next Up:** Peer review & merge after contract PR #92.

---

## Change Log (Newest First)

### [2026-12-10] — Module 12: Outbound WhatsApp / SMS Notification Service & Audit Log (Refs #61)
- What Changed: `backend/app/core/config.py` (`frontend_base_url`, `notification_provider=test|console|twilio|meta`, `notification_live_enabled=False` guard, rate limit), `backend/app/models/{logistics,user,__init__}.py` + `backend/alembic/versions/0006_notification_logs.py` (`NotificationLog`, `User.notification_opt_in`), `backend/app/services/notifications.py` (`build_tracking_url` absolute links, OTP redaction in DB `payload_json` & `console` logs, user `notification_opt_in` consent enforcement, retry backoff), `backend/app/tasks.py` (`dispatch_notification_task`, `enqueue_notification`), `backend/app/api/v1/{consignments,admin}.py` (async non-blocking booking dispatch, `GET /api/v1/admin/notifications`), `backend/tests/{conftest,test_notifications}.py` (`48 passed` in `pytest`).
- Contract Impact: Implements `GET /api/v1/admin/notifications` from Section 3E (`PR #92`); real outbound SMS/WhatsApp disabled by default.
- Action needed: Monika: run `alembic upgrade head` (`0006_notification_logs`) and cover `/admin/notifications` and notification suppression/logging in CI/E2E after merge.

### [2026-12-10] — Docs: defer Expo `mobile/` to Phase 2; Driver PWA is the V1 client (refs #55)
- What Changed: PRD.md (tech table, driver persona, fallback note), MODULES.md (Module 8 title, status, testing); all three logs
- Contract Impact: None
- Action needed: Suryansh and Monika: review/approve this shared-docs PR (it needs a second developer's approval)

### [2026-12-10] — Background Workers: Celery + Beat Scheduling & Worker Health (Refs #57)
- What Changed: `backend/requirements.txt` (`celery`), `backend/app/core/config.py` (Celery broker/result/interval settings with `memory://` eager test fallback), `backend/app/worker.py` (`create_celery_app`, Beat schedules for expiration sweep & proactive corridor matching, `task_acks_late`), `backend/app/tasks.py` (`expire_stale_consignments_task`, `proactive_corridor_match_task` with exponential autoretry, `get_worker_health`), `backend/app/api/v1/admin.py` (`GET /api/v1/admin/worker-health`), `backend/tests/test_celery_tasks.py`.
- Contract Impact: Implements `GET /api/v1/admin/worker-health` from Section 3E (`PR #92`).
- Action needed: Monika: verify `/admin/worker-health` in CI/E2E after merge.

### [2026-12-10] — Module 10: Admin Mobile Logout, Staff Redirect, Full Status Filter & Cookie 401 Refresh (Refs #28 #72 #73 #74 #75 #76)
- What Changed: `frontend/src/app/admin/AdminSidebar.tsx` (shared `AdminMobileLogoutButton` wired through `<ConfirmLogout>`), `frontend/src/app/admin/{page,trips/page,driver-kyc/page,staff/page,disputes/page}.tsx` (added `<AdminMobileLogoutButton>` to mobile headers on all subpages, fixed `/login?as=staff` logout redirect on `/admin/trips` & `/admin/driver-kyc`, added `SETTLED`/`CANCELLED`/`EXPIRED` status filter options on `/admin`), `frontend/src/app/admin/adminApi.ts` (enabled 401 token refresh even in cookie mode when `getAccessToken()` is `null`). Completed `/admin` redesign review (`#28`).
- Contract Impact: None.
- Action needed: Monika: re-test `#72`, `#73`, `#74`, `#75`, `#76` and close `#28` after merge.

### [2026-12-10] — Backend QA Hardening: CORS on 500, Standard 404 Envelope, Windows Dual-Stack & Track/Upload Guards (Refs #65 #66 #67 #68 #69)
- What Changed: `backend/app/core/errors.py` (switched to `starlette.exceptions.HTTPException` so unmatched 404s return `{error_code, message, details}`, added CORS headers on 500/HTTP error responses), `backend/app/services/geo.py` (loop-aware OSRM client cleanup avoiding closed-loop `RuntimeError`), `backend/app/__main__.py` + `backend/README.md` (`python -m app` dual-stack IPv4+IPv6 socket binding for Windows `localhost`), `backend/tests/test_qa_hardening.py` (verified `#65`–`#69`).
- Contract Impact: None (aligns 404/500 responses with `API_CONTRACTS.md` §5).
- Action needed: Monika: re-test `#65`, `#66`, `#67`, `#68`, and `#69` (`python -m app`) after merge to close.

### [2026-12-10] — Contract PR Update: Sandbox Payments, Worker Health & Notifications (Refs #57 #59 #61)
- What Changed: `API_CONTRACTS.md` (added Section 3E covering Razorpay sandbox checkout/payout retry endpoints, `/admin/worker-health`, and `/admin/notifications`); updated all 3 logs.
- Contract Impact: Additive Phase B/C endpoints (live money movement and real SMS/WhatsApp remain disabled by default).
- Action needed: Merge this contract PR first, then Celery (`#57`), Razorpay sandbox (`#59`), and Notifications (`#61`) backend PRs.

### [2026-12-10] — Module 4: Pluggable S3 / Cloudflare R2 Object Storage Adapter (Refs #60)
- What Changed: `backend/app/core/config.py` (`storage_backend`, `s3_bucket`, `s3_region`, `s3_endpoint_url`, `s3_access_key_id`, `s3_secret_access_key`, `s3_presign_ttl_seconds`), `backend/app/services/uploads.py` (AWS SigV4 `PUT` upload + presigned `GET` URL builder behind `STORAGE_BACKEND=s3`, preserving `STORAGE_BACKEND=local` fallback and magic-byte/5 MB validation), `backend/tests/test_s3_uploads.py`.
- Contract Impact: None (`POST /api/v1/uploads` still returns `{url}`, either `/uploads/...` or presigned HTTPS URL).
- Action needed: None (opt-in via env vars).

### [2026-12-10] — Module 4: `EXPIRED` Consignment Lifecycle & Sweep (Refs #58)
- What Changed: `backend/app/db/base.py` (`ConsignmentStatus.EXPIRED`), `backend/app/services/state_machine.py` (allow `CREATED`/`CORRIDOR_MATCHED` -> `EXPIRED`, terminal `EXPIRED`), `backend/app/services/expiration.py` (`expire_stale_consignments` with idempotent `REFUND` ledger entries), `backend/app/services/geo.py` (exclude `window_end <= now`), `backend/app/api/v1/{admin,hub}.py` (`POST /api/v1/admin/consignments/expire-stale`, guard reassign/hub scan on `EXPIRED`), `backend/tests/test_expired_lifecycle.py`.
- Contract Impact: Implements `EXPIRED` and `POST /api/v1/admin/consignments/expire-stale` added in `API_CONTRACTS.md` (PR #89).
- Action needed: Suyash: display `EXPIRED` badge cleanly in `/shipper` (already pre-wired in PR #86). Monika: cover expired-load handling in E2E after merge.

### [2026-12-10] — Contract PR Update: EXPIRED Consignment Lifecycle & Expiration Sweep (Refs #58)
- What Changed: `API_CONTRACTS.md` (added `EXPIRED` to `ConsignmentStatus` and `POST /api/v1/admin/consignments/expire-stale`); updated `SURYANSH.md`, `SUYASH.md`, `MONIKA.md`.
- Contract Impact: Additive status enum (`EXPIRED`) and admin endpoint (`POST /api/v1/admin/consignments/expire-stale`).
- Action needed: Merge this contract PR first, then PR #62 (`suryansh/m4-expired-lifecycle`) and PR #63 (`suryansh/m4-s3-r2-uploads`). Suyash already pre-wired `EXPIRED` in `StatusBadge.tsx` (PR #86).

### [2026-12-10] — V2 Features: 3D Volume/Cargo Matching, OSRM Table & Curfews, Disputes/Ratings/Audit & Cookie/Geofence Security
- What Changed: `backend/app/db/base.py`, `backend/app/models/{user,logistics,__init__}.py`, `backend/alembic/versions/0005_v2_features.py` (filename `0005_v2_volumetric_disputes_audit.py`), `backend/app/schemas/{consignment,trip,kyc}.py`, `backend/app/services/{geo,optimizer,audit}.py`, `backend/app/api/v1/{auth,admin,consignments,disputes,drivers,trips,router}.py`, `backend/app/core/{config,security}.py`, `backend/app/main.py`, `backend/tests/test_v2_features.py`, `frontend/src/app/admin/{AdminMap,AdminSidebar,DriverKycPanel,adminApi,page,disputes/page}.tsx` (`36 passed` in `pytest`, `eslint` 0 errors/warnings, `next build` 20 routes clean, `alembic upgrade head` -> `0005_v2_features`).
- Contract Impact: Additive fields/endpoints — `length_cm`/`width_cm`/`height_cm`/`volume_cbm`/`cargo_category` on consignments, `capacity_cbm`/`reliability_score` on drivers, `POST /api/v1/disputes`, `GET /api/v1/disputes/my`, `POST /api/v1/consignments/{id}/rate`, `GET/PATCH /api/v1/admin/disputes`, `GET /api/v1/admin/audit-logs`, `POST /api/v1/admin/consignments/{id}/geofence-override`, optional `override_code` on `/pickup-verify` & `/deliver-verify`, and opt-in `X-Auth-Mode: cookie` (`HttpOnly` + `X-CSRF-Token`). Requires contract PR before Suyash's client PRs merge.
- Action needed: Suyash: see filed `owner:suyash` GitHub issues for (1) Shipper volumetric/cargo-category booking + curfew notice + Driver `capacity_cbm`/3D sync, (2) Shipper disputes & driver rating UI (`/shipper`), and (3) `HttpOnly` cookie/CSRF + `uploadFile` 401 refresh + geofence `override_code` prompt in `frontend/src/lib/api.ts` & Driver PWA. Monika: include `/admin/disputes` and dispute/rating flows in E2E after merge.

### [2026-12-10] — Contract PR Update: V2 Volumetric/Cargo, Curfews, Disputes/Ratings & Cookie/Geofence Security
- What Changed: `API_CONTRACTS.md` (added `CargoCategory`, `DisputeReason`, `DisputeStatus`, `SettlementStatus.ON_HOLD`, `length_cm`/`width_cm`/`height_cm`/`volume_cbm`/`cargo_category` on consignments, `capacity_cbm`/`reliability_score` on drivers, `vehicle_capacity_cbm`/`allowed_cargo_categories`/`enforce_curfew_windows` on `/trips/match`, `POST /api/v1/disputes`, `GET /api/v1/disputes/my`, `POST /api/v1/consignments/{id}/rate`, `/admin/disputes`, `/admin/audit-logs`, `/admin/consignments/{id}/geofence-override`, optional `override_code` on pickup/deliver verify, and `X-Auth-Mode: cookie` + `X-CSRF-Token`); updated all 3 logs.
- Contract Impact: Additive & backward-compatible (`tracking_code` + `ws_token` + V2 endpoints).
- Action needed: Merge this contract PR first, then PR #34 (`suryansh/fix-long-corridor-matching`), then `suryansh/v2-optimizer-disputes-security`. Monika: re-test #32 and #42–#44 after backend merges.

### [2026-12-10] — Modules 3, 7, 10: Async Solver Offload, `<200ms` Cap, Control Tower `shipper_name` & `/admin` Auth Refresh
- What Changed: `backend/app/api/v1/trips.py` (`asyncio.to_thread` for `solve_pdptw_bundle`), `backend/app/services/optimizer.py` (80ms solver / 30ms LNS time limits), `backend/app/services/realtime.py` (30s Redis reconnect cooldown instead of permanent lockout), `backend/app/api/v1/admin.py` (`shipper_name` on `/admin/control-tower` consignments), `backend/tests/test_m10_m11_m12.py`, `frontend/src/app/admin/{adminApi.ts,page.tsx,driver-kyc/page.tsx,trips/page.tsx,staff/page.tsx,StaffPanel.tsx}` (unified `adminFetch` with single-flight 401 token refresh, `api.logout()` revocation, and silent 10s background polling on `/admin`). Verified `pytest -v` (`32 passed`), `npm run lint` (`0` errors), and `npm run build`.
- Contract Impact: None (`shipper_name` is additive/optional in `/admin/control-tower` already expected by `AdminMap.tsx`).
- Action needed: Suyash: (1) add 401 refresh retry to `uploadFile` in `frontend/src/lib/api.ts`; (2) sync `mobile/src/api/client.ts` (`useMockFallback = false`, `/auth/refresh`, `/auth/logout`, `tracking_code`) if Expo app remains in scope. Monika: add `infra/docker-compose.yml`, `.github/workflows/ci.yml` (`pytest`, `eslint`, `next build`), `e2e/` Playwright smoke suite, and Module 11/12 UIs (`/invoice`, `/hub`).

### [2026-12-10] — Modules 2 & 7: Non-Enumerable `tracking_code` (`BHX-XXXXXXXX`) & Scoped `ws_token`
- What Changed: `backend/app/models/logistics.py`, `backend/alembic/versions/0004_m2_consignment_tracking_code.py`, `backend/app/core/security.py`, `backend/app/schemas/consignment.py`, `backend/app/api/v1/{consignments,trips,admin,payments,ws}.py`, `backend/tests/{test_m4_lifecycle_otp_pod,test_m7_realtime_ws}.py` (`32 passed` in `pytest`, `alembic upgrade head` -> `0004_m2_tracking_code`).
- Contract Impact: Adds `tracking_code` to consignment responses, `ws_token` to `GET /api/v1/consignments/{id}/track`, rejects unauthenticated numeric `{id}` on `/track` with `404 CONSIGNMENT_NOT_FOUND` (blocking ID enumeration while authenticated participants/admin retain numeric access during transition), and validates optional `?ws_token=` on `/ws/track/{trip_id}`. Proposed in `suryansh/contract-auth-session` (merge contract PR first).
- Action needed: Suyash: see GitHub issue filed for updating `TrackWidget.tsx`, `ShipperPortalClient.tsx`, `track/[id]/page.tsx`, `useLiveTrack.ts`, `driver/trip/PageClient.tsx`, and `lib/api.ts` to use `tracking_code` + `ws_token`. Monika: run `cd backend && alembic upgrade head && pytest -q` (new migration `0004_m2_tracking_code`).

### [2026-12-10] — Contract PR Update: Non-Enumerable `tracking_code` & `ws_token`
- What Changed: `API_CONTRACTS.md` (added `tracking_code` (`BHX-XXXXXXXX`) to consignment creation/list/tracking responses, restricted public `GET /api/v1/consignments/{id}/track` to `tracking_code` so unauthenticated numeric `{id}` returns `404`, and added `ws_token` for `/ws/track/{trip_id}?ws_token=...`); updated all 3 logs.
- Contract Impact: Additive fields (`tracking_code`, `ws_token`); public unauthenticated numeric tracking IDs return `404` while authenticated participants retain numeric access during UI transition.
- Action needed: Suyash: update `/track` links, `TrackWidget`, `useLiveTrack`, and `/shipper` UI to pass `tracking_code` and `ws_token`. Monika: verify non-enumerable `tracking_code` flow in E2E.

### [2026-12-10] — Module 3: Tier A Pricing (LCV/ICV/HCV Benchmarks, Tapered Slabs, Profit-Aware OR-Tools)
- What Changed: `backend/app/services/pricing.py`, `backend/app/services/optimizer.py`, `backend/app/api/v1/consignments.py`, `backend/app/api/v1/trips.py`, `backend/tests/test_m3_ortools_locking.py` (`32 passed` in `pytest`).
- Contract Impact: None (`QuoteResponse` and `TripEconomics` schemas unchanged).
- Action needed: None

### [2026-12-10] — Modules 1–4, 7, 10–12: Corridor/direction matching, `/admin` auto-sync & backend hardening
- What Changed: `backend/app/services/{geo,optimizer,realtime,uploads,trip_sync}.py`, `backend/app/api/v1/{auth,admin,consignments,trips,payments,uploads,bot,ws}.py`, `backend/app/core/{config,security}.py`, `backend/app/models/logistics.py`, `backend/app/schemas/auth.py`, `backend/app/main.py`, `backend/app/seed.py`, `backend/alembic/versions/0003_m3_trip_detour_km.py`, `backend/tests/*`, `frontend/src/app/admin/page.tsx` (`31 passed` in `pytest`, `eslint` + `next build` clean).
- Contract Impact: Additive auth endpoints (`GET /api/v1/auth/me`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`) and signed/auth protection on `GET /uploads/{prefix}/{filename}` proposed in `suryansh/contract-auth-session` (merge contract PR first).
- Action needed: Suyash: `frontend/src/app/admin/page.tsx` no longer imports `isMockMode` or `DEMO_*`, so you can delete the temporary `isMockMode()` shim in `frontend/src/lib/api.ts`. Monika: run `cd backend && alembic upgrade head && pytest -q` (new migration `0003_m3_trip_detour_km`).

### [2026-12-10] — Contract PR: `/auth/me`, `/auth/refresh`, `/auth/logout` & protected `/uploads`
- What Changed: `API_CONTRACTS.md` (added `GET /api/v1/auth/me`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, and documented Bearer/signed-URL protection on `GET /uploads/{prefix}/{filename}`); updated all 3 logs.
- Contract Impact: Additive auth endpoints (`GET /auth/me` matches Suyash's `api.getMe()` in PR #33); `GET /uploads/...` now requires Bearer auth or signed URL (returned by `/admin/drivers` & `/invoice`).
- Action needed: Suryansh: merge this contract PR first, then merge `suryansh/fix-long-corridor-matching`. Suyash: optional `POST /auth/refresh` / `POST /auth/logout` adoption; delete temporary `isMockMode()` shim after backend PR merges. Monika: include `/auth/me` KYC sync in E2E.

### [2026-12-09] — Module 3: GET /api/v1/trips/active & Idempotent Same-Driver Accept
- What Changed: `backend/app/api/v1/trips.py`, `backend/app/schemas/trip.py`, `backend/tests/test_m3_ortools_locking.py` (added `GET /api/v1/trips/active` returning active `ASSIGNED`/`IN_PROGRESS` trip + loads or `null`; made `POST /api/v1/trips/{trip_id}/accept` idempotent when the same driver re-submits an already-assigned trip).
- Contract Impact: Implements additive `GET /api/v1/trips/active` from `suryansh/contract-active-trip` (merge contract PR first).
- Action needed: Suyash: wire `GET /api/v1/trips/active` hydration into `DriverContext.tsx`, disable Accept while submitting in `driver/PageClient.tsx`, don't reset `ACCEPTED` on `409`, and show accepted loads on `/driver/trips`.

### [2026-12-09] — Contract PR: GET /api/v1/trips/active for driver active-trip hydration
- What Changed: `API_CONTRACTS.md` only (additive): `GET /api/v1/trips/active` returning `null` or `{trip_id, status, origin_name, dest_name, advance_amount, google_maps_url, consignments}`.
- Contract Impact: Additive, backward compatible.
- Action needed: Suryansh: implement `GET /api/v1/trips/active` after this PR merges. Suyash: disable Accept while submitting, avoid resetting `ACCEPTED` state on `409`, hydrate `DriverContext` from `GET /api/v1/trips/active` on mount/refresh, and show accepted loads on `/driver/trips`. Monika: add e2e verifying `/driver/trip` survives reload after accept.

### [2026-12-09] — Phase 3: Ops Control Tower Enhancements, `.env` `CORS_ORIGINS` Fix & Live Chromium E2E
- **What Changed:**
  - `backend/app/core/config.py`: Added `NoDecode` on `cors_origins` so comma-separated `CORS_ORIGINS` in `backend/.env` parses cleanly without JSON decode errors (`25 passed` in `pytest`).
  - `frontend/src/app/admin/page.tsx`, `frontend/src/app/admin/AdminMap.tsx`: Enhanced Module 10 Ops Control Tower with KYC status filter tabs (`ALL`/`PENDING`/`VERIFIED`/`REJECTED`), KYC document links, consignment status filter, multi-trip reassignment selector, staff account provisioning (`POST /api/v1/admin/users`), and `AdminControlTowerContent` inside `RoleGate` so unauthenticated visits never emit `401` fetches (`eslint` + `npm run build` passed).
  - Verified live Chromium Playwright E2E against `127.0.0.1:3000` + `127.0.0.1:8000` + PostGIS + Redis (`0` page errors, `0` console errors).
- **Contract Impact:** None.
- **Action needed:**
  - **Suyash:** Critical live-mode bug found during Chromium testing in `frontend/src/lib/api.ts`: `api.login()` and `api.register()` only call `saveAuthSession(...)` inside `mockHandler`, so live mode (`NEXT_PUBLIC_USE_MOCK_API=false`) never persists JWT/user to `localStorage` and `RoleGate` redirects back to `/login`. Also wire `POST /api/v1/uploads` in `driver/kyc/page.tsx` + `driver/trip/page.tsx` (removing the 501/error blocks), pass `consignment_ids` in `api.acceptTrip` + `DriverContext.tsx`, add `trip_id` to `ConsignmentTrackResponse` + `track/[id]/page.tsx`, replace `DEMO_STOPS` with API coordinates, and wire `driver/earnings/page.tsx` to `/api/v1/payments/ledger`.
  - **Monika:** Add `infra/docker-compose.yml`, `.github/workflows/`, `/hub`, `/invoice` (consuming `GET /api/v1/payments/consignments/{id}/invoice`), and `e2e/` Playwright suite.

### [2026-12-09] — Phase 2: Live PostGIS + Redis Verification & Concurrent `FOR UPDATE` Fix
- **What Changed:**
  - `backend/app/api/v1/trips.py`: Fixed `MissingGreenlet` 500 on live PostgreSQL concurrent `POST /api/v1/trips/{trip_id}/accept` by capturing `locked_id = c.id` before `await db.rollback()`.
  - Verified live `postgis/postgis:16-3.4` (`ST_Buffer`/`ST_Contains`, 3 `GIST` indexes confirmed via `EXPLAIN`, real `SELECT ... FOR UPDATE` 200 vs 409 lock), live `redis:7-alpine` (`GEOADD`/`GEOPOS` + PubSub), live Uvicorn (`127.0.0.1:8000`) full E2E API + WebSocket journeys, and Next.js (`127.0.0.1:3000`) serving all routes `200 OK`; `pytest` (`25 passed`).
- **Contract Impact:** None (bugfix only).
- **Action needed:**
  - **Suyash:** Wire the remaining live client calls in your owned `frontend/` files: (1) `POST /api/v1/uploads` in `driver/kyc/page.tsx` (`KYC_DOC`) and `driver/trip/page.tsx` (`POD_PHOTO`) removing the 501/error stubs; (2) pass `{ consignment_ids }` in `api.acceptTrip` and remove the partial-accept block in `DriverContext.tsx`; (3) add `trip_id` to `ConsignmentTrackResponse` in `lib/api.ts` and read `t.snapshot?.trip_id` in `app/(site)/track/[id]/page.tsx`; (4) replace `DEMO_STOPS[id]` in `driver/trip/page.tsx` with pickup/dropoff coords from `GET /api/v1/consignments/my` / `/trips/match`; (5) wire driver earnings to `/api/v1/payments/ledger`.
  - **Monika:** Add `infra/docker-compose.yml` (`postgis/postgis:16-3.4` on `5432`, `redis:7-alpine` on `6379`, `backend/Dockerfile` on `8000`, `frontend` on `3000`), build `/hub` (`POST /api/v1/hub/scans`), Invoice PDF UI (`GET /api/v1/payments/consignments/{id}/invoice`), and `e2e/` Playwright browser tests.

### [2026-12-09] — Modules 2, 3, 4, 7, 10, 11, 12: Complete Backend Engine, Real-Time Tracking & Ledger
- **What Changed:**
  - `backend/alembic/versions/0002_m2_m4_m11_m12_logistics.py`, `backend/app/db/{base,types}.py`, `backend/app/models/logistics.py`: Added `return_trips`, `consignments`, `trip_assignments`, `pod_records`, `escrow_ledger`, `hub_scans` with dual-dialect PostGIS (`Geometry SRID=4326` + `GIST` indexes on PostgreSQL) and SQLite test support.
  - `backend/app/services/{geo,pricing,optimizer,state_machine,realtime,escrow}.py`: Implemented OSRM highway routing + precision-5 polyline encoder/decoder, PostGIS `ST_Buffer(15km)` + `ST_Contains` corridor pruning, marginal detour pricing, Google OR-Tools `pywrapcp` PDPTW solver (`<200ms`), strict shipment state machine, Redis `GEOADD` + WebSocket hub, and idempotent escrow ledger.
  - `backend/app/api/v1/{consignments,trips,ws,admin,payments,hub,bot}.py`, `backend/app/schemas/{consignment,trip}.py`, `backend/app/seed.py`, `backend/Dockerfile`, `backend/README.md`: Implemented all remaining `API_CONTRACTS.md` endpoints (`quote`, `consignments`, `my`, `track`, `trips/match`, `accept` with `FOR UPDATE` + partial `consignment_ids`, `decline`, `location`, `pickup-verify`, `deliver-verify`, `WS /ws/track/{trip_id}`), Admin Control Tower APIs (`/admin/drivers`, `/admin/control-tower`, `/admin/consignments/{id}/reassign`), Module 11 Escrow webhook + GST invoice summary, and Module 12 Micro-Hub scans + signed Bot fallback webhook.
  - `backend/tests/test_{m2_geospatial,m3_ortools_locking,m4_lifecycle_otp_pod,m7_realtime_ws,m10_m11_m12}.py`: Added comprehensive test suite (`25 passed`).
  - `frontend/src/app/admin/{page,AdminMap}.tsx`: Added Module 10 Ops Control Tower UI (`/admin`) with `RoleGate`, Leaflet 15km corridor polygons & live truck pins, Driver KYC Approval Queue, and Consignment release / OTP unlock overrides (`eslint` + `npm run build` passed).
- **Contract Impact:** Implements 100% of `API_CONTRACTS.md` Sections 3A, A2, 3B, 3C, 4, and 5, plus Module 10/11/12 backend routes (`/admin/*`, `/payments/*`, `/hub/*`, `/bot/webhook`).
- **Action needed:**
  - **Suyash:** Once PRs merge, switch `NEXT_PUBLIC_USE_MOCK_API=false` against `http://localhost:8000`; `/api/v1/consignments/my`, `/api/v1/consignments/{id}/track` (`trip_id` + `route_polyline`), `/api/v1/uploads`, `/api/v1/trips/{id}/accept` (`consignment_ids`), and `WS /ws/track/{trip_id}` are all live.
  - **Monika:** Run `cd backend && pip install -r requirements.txt && alembic upgrade head && python -m app.seed && pytest -v`; wire `infra/docker-compose.yml` using `backend/Dockerfile`, `postgis/postgis:16-3.4` (`5432`), and `redis:7-alpine` (`6379`). Invoice UI can consume `GET /api/v1/payments/consignments/{id}/invoice` and Hub PWA can consume `POST /api/v1/hub/scans`.

### [2026-12-09] — Section A2: File Uploads (`POST /api/v1/uploads`)
- **What Changed:** Added `backend/app/services/uploads.py`, `backend/app/api/v1/uploads.py`, `GET /uploads/{prefix}/{filename}` in `main.py`, `backend/.gitignore`, and `tests/test_uploads.py`. Validates 5 MB max size and magic bytes (JPEG/PNG/PDF only, ignoring spoofed extensions), saves with random UUID filenames, and returns `{url}`.
- **Contract Impact:** Matches `API_CONTRACTS.md` Section A2 (`POST /api/v1/uploads`).
- **Action needed:**
  - **Suyash:** Wire `/driver/kyc` (`purpose: "KYC_DOC"`) and `/driver/trip` (`purpose: "POD_PHOTO"`) to `POST /api/v1/uploads` when `NEXT_PUBLIC_USE_MOCK_API=false`, then pass returned `url` as `doc_url` / `pod_photo_url`.
  - **Monika:** Run `cd backend && pytest` to verify upload validation tests.

### [2026-12-09] — Module 1: Auth, RBAC, Driver KYC & Alembic Scaffold
- **What Changed:** `backend/` FastAPI scaffold (`app/main.py`, `app/core/{config,errors,security}.py`, `app/db/{base,session}.py`, `app/models/user.py`, `app/schemas/{auth,kyc}.py`, `app/services/users.py`, `app/api/v1/{auth,drivers,admin,router}.py`, `app/seed.py`, `alembic/` migration `0001_m1_users_driver_profiles`, `tests/`). Public register restricted to `SELLER`/`DRIVER`; `POST /api/v1/admin/users` added for `ADMIN`/`HUB_STAFF`/`CUSTOMER`; `require_roles(...)` & `require_verified_driver` enforced; `{error_code, message, details}` envelope + CORS (`localhost:3000`, `3100`).
- **Contract Impact:** Matches `API_CONTRACTS.md` Section 3A & 5 (`POST /auth/register`, `POST /auth/login`, `POST /drivers/kyc`, `PATCH /admin/drivers/{id}/kyc`, plus `POST /api/v1/admin/users` and `GET /health`).
- **Action needed:**
  - **Suyash:** Auth/KYC live endpoints are ready on `http://localhost:8000` (run `alembic upgrade head` + `python -m app.seed` for `dispatch@agrafootwear.in` / `+91 98765 43210` / `admin@backhaulx.in`, password `BackHaulX@2026`).
  - **Monika:** Use `DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/backhaulx` (Docker service `postgres` port `5432`, image `postgis/postgis:16-3.4`; `redis` port `6379` upcoming), backend port `8000`, migrate `cd backend && alembic upgrade head`, seed `cd backend && python -m app.seed`, test `cd backend && pytest`.

### [2026-12-08] — Contract PR: uploads, trip_id on track, stop coords, partial accept
- What Changed: `API_CONTRACTS.md` only (additive): `POST /api/v1/uploads`; `trip_id` on track response + polyline encoding; pickup/dropoff fields on `GET /consignments/my`; optional `consignment_ids` on `POST /trips/{id}/accept`.
- Contract Impact: Additive, backward compatible. Frontend already works without them (demo data, UI blocks in live mode).
- Action needed: Suryansh: review and implement after merge. Suyash: wire upload + trip_id once merged. Monika: add e2e for upload and partial accept after backend lands.

### [2026-12-08] — Team onboarding: Monika joined (shared-doc update)
- **What Changed:** Added `MONIKA.md`; `AGENTS.md`/`GITHUB_WORKFLOW.md` updated for 3 developers; PR template added.
- **Contract Impact:** None.
- **Action needed:** Suryansh: read `MONIKA.md` in pre-flight; share docker-compose service names/ports + seed command with Monika (she owns `infra/`).

### [2026-12-07] — Project Kickoff
- **What Changed:** Repository initialized with `PRD.md`, `MODULES.md`, `API_CONTRACTS.md`, `AGENTS.md`, and `GITHUB_WORKFLOW.md`.
- **Contract Impact:** Baseline contracts defined in `API_CONTRACTS.md`.
- **For Suyash:** *(Suryansh will log newly live endpoints, DB schema changes, and `/admin` updates here after each PR.)*
