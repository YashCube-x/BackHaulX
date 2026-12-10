# MONIKA.md — Micro-Hub PWA, Invoice UI, QA/E2E & Infra Changelog

**Developer:** Monika  
**Owned Modules:** Module 12 UI (Micro-Hub PWA `/hub`), Module 11 UI (GST/Trip Invoice PDF UI), cross-module E2E testing (`e2e/`), local/staging infra and CI (`infra/`, `.github/workflows/`).

> Ownership was moved from Suyash (Module 11 UI, Module 12 UI) to Monika. Suyash keeps Modules 5, 6, 8, 9.

---

## Current Status
- **Active Phase:** Phase 1 QA run completed (public site, #37 retest, API/speed, and `/admin/*` review). Authenticated Phase 1 & Phase 2 E2E flows blocked by host DNS refusal for Neon Postgres (`Query refused` on `10.99.188.228`).
- **Next Up:**
  1. Re-run authenticated Phase 1 + Phase 2 QA once Neon DNS connectivity is available and PR #34 merges.
  2. `infra/docker-compose.yml` (PostgreSQL 16 + PostGIS, Redis) so all three laptops run the same stack. Coordinate service names/ports with Suryansh.
  3. `.github/workflows/ci.yml`: run `npm run build` for `frontend/` and `mobile/` type-check on every PR.
  4. `e2e/` Playwright skeleton for the flow: quote ➔ book consignment ➔ appears in `/shipper`.
  5. Module 12 UI `/hub` and Module 11 invoice UI (Phase 3).

---

## Change Log (Newest First)

### [2026-12-10] — QA Run: Phase 1 public site, #37 retest, API & Admin pages
- What Changed: `MONIKA.md` — 16 bugs filed: #65, #66, #67, #68, #69, #72, #73, #74, #75, #76 (owner:suryansh), #70, #71, #78, #79, #80, #81 (owner:suyash). Retest of #37 failed on `main` (`GET /api/v1/consignments/BHX-XXXXXXXX/track` returns 422; PR #34 still open). Authenticated Phase 1 & Phase 2 flows were blocked at login (`500 gaierror` on Neon DB DNS refusal); `/hub` and `/invoice` pages are not built yet.
- Contract Impact: None
- Action needed:
  - Suryansh: merge PR #34 (`/track/BHX-*`, `/auth/me`, `/uploads` auth) for #65 and #68; add CORS headers on 500 responses (#66), fix unmatched-route 404 error envelope (#67), address Windows `localhost` >2s IPv6 fallback (#69), and fix `/admin/*` issues (#72, #73, #74, #75, #76).
  - Suyash: fix `QuoteCalculator` mobile 375px overflow/icon squish (#70), nested `<main>` on `/track/[id]` (#71), `/login?as=staff` register link (#78), Navbar mobile/auth-page regressions (#79), `ShipperPortalClient` labels/copy feedback (#80), and landing `networkidle` / `THREE.Clock` warning (#81).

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
