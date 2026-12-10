# MONIKA.md — Micro-Hub PWA, Invoice UI, QA/E2E & Infra Changelog

**Developer:** Monika  
**Owned Modules:** Module 12 UI (Micro-Hub PWA `/hub`), Module 11 UI (GST/Trip Invoice PDF UI), cross-module E2E testing (`e2e/`), local/staging infra and CI (`infra/`, `.github/workflows/`).

> Ownership was moved from Suyash (Module 11 UI, Module 12 UI) to Monika. Suyash keeps Modules 5, 6, 8, 9.

---

## Current Status
- **Active Phase:** Onboarded. Not started.
- **Suggested first tasks (in order):**
  1. `infra/docker-compose.yml` (PostgreSQL 16 + PostGIS, Redis) so all three laptops run the same stack. Coordinate service names/ports with Suryansh.
  2. `.github/workflows/ci.yml`: run `npm run build` for `frontend/` and `mobile/` type-check on every PR.
  3. `e2e/` Playwright skeleton for the flow: quote ➔ book consignment ➔ appears in `/shipper`.
  4. Module 12 UI `/hub` and Module 11 invoice UI (Phase 3).

---

## Change Log (Newest First)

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
