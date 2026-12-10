# MONIKA.md — Micro-Hub PWA, Invoice UI, QA/E2E & Infra Changelog

**Developer:** Monika  
**Owned Modules:** Module 12 UI (Micro-Hub PWA `/hub`), Module 11 UI (GST/Trip Invoice PDF UI), cross-module E2E testing (`e2e/`), local/staging infra and CI (`infra/`, `.github/workflows/`).

> Ownership was moved from Suyash (Module 11 UI, Module 12 UI) to Monika. Suyash keeps Modules 5, 6, 8, 9.

---

## Current Status
- **Active Phase:** Persistent Playwright E2E suite (`e2e/` + `.github/workflows/e2e.yml`) rebased on `origin/main` (`f589579`); PRs #82 (`/hub`), #83 (`/invoice`), #84 (`infra/`), #85 (`ci.yml`) merged and `#50–#52` closed; PR #87 open.
- **Next Up:**
  1. Merge PR #87 (`e2e/`) and close `#53`, `#54`.
  2. Add cookie-mode E2E test (`NEXT_PUBLIC_AUTH_MODE=cookie`) and complete full Task 4 retest on `main`.

---

## Change Log (Newest First)

### [2026-12-10] — Post-Merge QA Retest & Playwright E2E on `origin/main` (`2815757`)
- What Changed: `e2e/start_isolated_backend.py`, `e2e/tests/02-end-to-end-corridor.spec.ts`, `MONIKA.md` — updated isolated E2E backend launcher to run `alembic upgrade head` prior to `app.seed` and disable external `OSRM_BASE_URL` for deterministic local/CI runs, and updated `02-end-to-end-corridor.spec.ts` to wait on `/api/v1/consignments/{id}/deliver-verify`, accept `Delivered`/`Settled` status, and verify logged-out `BHX-*` tracking vs numeric ID `404`.
- Contract Impact: None (aligns E2E with merged PR #34 `BHX-*` tracking + PR #48 endpoints).
- Verification: `0` new bugs filed; `npm run build` + `e2e/` Playwright suite (`4 passed (1.7m)`), PR #82 (`/hub`) real-backend run, PR #83 (`/invoice`) real-backend run, and `backend/tests/test_qa_hardening.py` (`4 passed in 2.46s`) all passed. Closed **#65, #66, #67, #68, #69** (Suryansh) and **#70, #71, #78, #79, #80, #81** (Suyash); commented verification pass on **#32, #42, #43, #44**.
- Action needed: Suryansh / Suyash: review & merge PRs #82 (`/hub`), #83 (`/invoice`), #84 (`infra/`), and #87 (`e2e/`).

### [2026-12-10] — QA Retest: PR #86 (`suyash/fix-70-81-ui`) & Phase 1 Log Folded (Supersedes PR #77)
- What Changed: `MONIKA.md` — 0 new bugs filed; retested PR #86 at `375x812` & `1440x900` against isolated SQLite backend + `next start` and closed **#70, #71, #78, #79, #80, #81** (Suyash). Also folded Phase 1 QA run log (16 bugs filed: #65, #66, #67, #68, #69, #72, #73, #74, #75, #76 — Suryansh; #70, #71, #78, #79, #80, #81 — Suyash) so PR #77 can close cleanly.
- Contract Impact: None
- Action needed:
  - Suyash: merge PR #86 (all 6 verified issues closed).
  - Suryansh: merge PRs #47, #34, #48 (unblocks retesting #32, #42–#44, #65, #66, #68, plus real-backend verification for PR #82 `/hub` & PR #83 `/invoice`); fix #67, #69, #72–#76.

### [2026-12-10] — QA/E2E: Persistent Playwright E2E Test Suite (Refs #54)
- What Changed: `e2e/package.json`, `e2e/tsconfig.json`, `e2e/.gitignore`, `e2e/playwright.config.ts`, `e2e/start_isolated_backend.py`, `e2e/README.md`, `e2e/tests/{01-landing-quote,02-end-to-end-corridor,03-admin-kyc-staff-reassign}.spec.ts`, `.github/workflows/e2e.yml`, `MONIKA.md` — added repeatable Playwright E2E suite against an isolated temporary SQLite backend (`127.0.0.1:8100`) and Next.js (`127.0.0.1:3100`) with `retain-on-failure` traces/screenshots; CI runs `next build` + `next start` (non-overlapping with `ci.yml`).
- Contract Impact: None
- Action needed: Suryansh / Suyash: review `e2e/` + `.github/workflows/e2e.yml` PR #87 (`Refs #54`). All 4 real-API E2E tests passed against the production `next build` + isolated SQLite backend (`1.0m`). Note: `/hub` & `/invoice` E2E specs wait on #50 and #51 merging to `main`.

### [2026-12-10] — Infra: Isolated Local Docker Compose Stack (Refs #52)
- What Changed: `infra/docker-compose.yml`, `infra/frontend.Dockerfile`, `infra/.env.example`, `infra/README.md`, `MONIKA.md` — defined isolated `postgis` (`postgis/postgis:16-3.4`), `redis` (`redis:7-alpine`), `backend` (`../backend/Dockerfile`), and `frontend` (`infra/frontend.Dockerfile`) services with healthchecks, persistent named volumes, configurable project name/ports, and `.env.example`-safe defaults; documented in `infra/README.md` that `docker compose config / up` is unverified locally.
- Contract Impact: None
- Action needed: Suryansh: confirm service ports/seed flow (`alembic upgrade head && python -m app.seed`), run `docker compose -f infra/docker-compose.yml config` and `up` on a machine with Docker installed, and review PR #84 (`Refs #52`). Note: `docker` CLI is not available on Monika's machine, so compose was never booted locally.

### [2026-12-10] — Module 11: GST / Trip Invoice UI & PDF Export (Refs #51)
- What Changed: `frontend/src/components/invoice/invoiceApi.ts`, `frontend/src/components/invoice/InvoiceView.tsx`, `frontend/src/app/invoice/page.tsx`, `frontend/src/app/invoice/[id]/page.tsx`, `MONIKA.md` — added `/invoice` & `/invoice/[id]` gated by `RoleGate` (`SELLER`, `CUSTOMER`, `DRIVER`, `ADMIN`), displaying backend-returned GST/SAC `996511`/savings totals, signed `pod_photo_url`, `@media print` / `window.print()` PDF export, and `403`/`404`/network error states, with single-flight 401 token refresh and cookie/CSRF handling matching `api.ts`.
- Contract Impact: Uses existing `GET /api/v1/payments/consignments/{id}/invoice` and `POST /api/v1/auth/refresh`.
- Action needed: Suyash: consider exporting `request()` from `frontend/src/lib/api.ts` in a follow-up. Suryansh / Suyash: ready to merge PR #83 (`Refs #51`). Real-backend verification complete (`alembic upgrade head` + `app.seed` + `uvicorn` + `next start` across `375x812` & `1440x900`).

### [2026-12-10] — Module 12: Micro-Hub Partner PWA (/hub) (Refs #50)
- What Changed: `frontend/src/app/hub/page.tsx`, `frontend/src/app/hub/HubClient.tsx`, `frontend/src/app/hub/hubApi.ts`, `MONIKA.md` — added `/hub` gated by `RoleGate` (`HUB_STAFF`, `ADMIN`), QR/barcode scanner (`BarcodeDetector`) with manual ID / `BHX-XXXXXXXX` fallback (`api.trackConsignment`), `SCAN_IN`/`SCAN_OUT` with double-submit guard, optional GPS & notes, scan history view, `ConfirmLogout`, and single-flight 401 token refresh + cookie/CSRF support matching `api.ts` (`request()` in `api.ts` is unexported).
- Contract Impact: Uses existing `POST /api/v1/hub/scans`, `GET /api/v1/hub/scans/{consignment_id}`, `GET /api/v1/consignments/{id}/track`, and `POST /api/v1/auth/refresh`.
- Action needed: Suyash: consider exporting `request()` from `frontend/src/lib/api.ts` in a follow-up so `/hub` and `/invoice` can share it directly. Suryansh / Suyash: ready to merge PR #82 (`Refs #50`). Real-backend verification passed (`alembic upgrade head` + `app.seed` + `uvicorn` + `next start` across `375x812` & `1440x900`).

### [2026-12-10] — Docs: defer Expo `mobile/` to Phase 2; Driver PWA is the V1 client (refs #55)
- What Changed: PRD.md (tech table, driver persona, fallback note), MODULES.md (Module 8 title, status, testing); all three logs
- Contract Impact: None
- Action needed: Suryansh and Monika: review/approve this shared-docs PR (it needs a second developer's approval)

### [2026-12-10] — Contract PR Update: Sandbox Payments, Worker Health & Notifications (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added Section 3E: Razorpay sandbox checkout/payout retry, `/admin/worker-health`, `/admin/notifications`); updated all 3 logs.
- Contract Impact: Additive & backward-compatible.
- Action needed: Monika: verify `/admin/worker-health` and sandbox payment/notification logs in CI/E2E after Phase B/C backend PRs merge.

### [2026-12-10] — Contract PR Update: EXPIRED Consignment Lifecycle & Expiration Sweep (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added `EXPIRED` to `ConsignmentStatus` and `POST /api/v1/admin/consignments/expire-stale`); updated all 3 logs.
- Contract Impact: Additive enum (`EXPIRED`) and admin sweep endpoint.
- Action needed: Monika: cover `EXPIRED` lifecycle sweep and terminal status guards in E2E after PR #62 merges.

### [2026-12-10] — CI: GitHub Actions PR & Main Checks (Refs #53)
- What Changed: `.github/workflows/ci.yml`, `MONIKA.md` — added CI workflow triggered on `pull_request` and `push` to `main` with three required status checks: `backend-tests` (Python 3.11, isolated SQLite `pytest -v`), `frontend-checks` (Node 22, `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm run build`), and `mobile-typecheck` (Node 22, `npm run typecheck`).
- Contract Impact: None
- Action needed: Suryansh / Suyash: review `.github/workflows/ci.yml` (`Refs #53`) and mark `Backend pytest` + `Frontend lint, typecheck & build` as required branch-protection checks on `main`. Note: CI runs isolated SQLite tests and safe dummy env vars (never touches persistent DBs).

### [2026-12-10] — Contract PR Update: V2 Volumetric/Cargo, Curfews, Disputes/Ratings & Cookie/Geofence Security (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added V2 volumetric/cargo fields, city curfew flags, `/disputes`, `/consignments/{id}/rate`, `/admin/disputes`, `/admin/audit-logs`, `/admin/consignments/{id}/geofence-override`, `override_code`, and `X-Auth-Mode: cookie`); updated all 3 logs.
- Contract Impact: Additive & backward-compatible; covers Suyash's PR #46 and Suryansh's `suryansh/v2-optimizer-disputes-security`.
- Action needed: Monika: verify #32, #42, #43, #44 and `/admin/disputes` in E2E after backend PRs merge, and run `alembic upgrade head` (`0005_v2_features`).

### [2026-12-10] — Contract PR Update: Non-Enumerable `tracking_code` & `ws_token` (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added `tracking_code` `BHX-XXXXXXXX` + `ws_token` on tracking endpoints; unauthenticated numeric ID lookups on `/track` return `404`).
- Contract Impact: Additive `tracking_code` and `ws_token` fields; public tracking tests must use `tracking_code`.
- Action needed: Monika: use `tracking_code` in Playwright `/track` E2E tests and run `alembic upgrade head` (`0004_m2_tracking_code`).

### [2026-12-10] — Contract PR: `/auth/me`, `/auth/refresh`, `/auth/logout` & protected `/uploads` (by Suryansh)
- What Changed: `API_CONTRACTS.md` (added `GET /api/v1/auth/me`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, and documented Bearer/signed-URL protection on `GET /uploads/{prefix}/{filename}`).
- Contract Impact: Additive auth endpoints; `GET /uploads/...` requires Bearer auth or signed URL (returned by `/admin/drivers` & `/payments/consignments/{id}/invoice`).
- Action needed: Monika: use signed `pod_photo_url` returned by `/payments/consignments/{id}/invoice` in Module 11 Invoice UI, and cover `/auth/me` live KYC sync in E2E.

### [2026-12-09] — Contract PR: GET /api/v1/trips/active for driver active-trip hydration
- What Changed: `API_CONTRACTS.md` only (additive): `GET /api/v1/trips/active` returning `null` or `{trip_id, status, origin_name, dest_name, advance_amount, google_maps_url, consignments}`.
- Contract Impact: Additive, backward compatible.
- Action needed: Suryansh: implement `GET /api/v1/trips/active` after merge. Suyash: wire `GET /api/v1/trips/active` + double-tap Accept guard in Driver PWA. Monika: add e2e verifying driver accepted load persists across reload.

### [2026-12-08] — Contract PR: uploads, trip_id on track, stop coords, partial accept
- What Changed: `API_CONTRACTS.md` only (additive): `POST /api/v1/uploads`; `trip_id` on track response + polyline encoding; pickup/dropoff fields on `GET /consignments/my`; optional `consignment_ids` on `POST /trips/{id}/accept`.
- Contract Impact: Additive, backward compatible. Frontend already works without them (demo data, UI blocks in live mode).
- Action needed: Suryansh: review and implement after merge. Suyash: wire upload + trip_id once merged. Monika: add e2e for upload and partial accept after backend lands.

### [2026-12-08] — Team onboarding
- **What Changed:** Added `MONIKA.md`; `AGENTS.md`, `GITHUB_WORKFLOW.md`, `MODULES.md`, `PRD.md`, `README.md` updated for a 3-developer team; PR template added.
- **Contract Impact:** None.
- **Action needed:**
  - Suyash: `/hub` and invoice UI are now Monika's; do not build them.
  - Suryansh: share docker-compose service names/ports and the seed command with Monika.
  - Monika: read `AGENTS.md`, `PRD.md`, `API_CONTRACTS.md`, `SUYASH.md`, `SURYANSH.md` before starting.
