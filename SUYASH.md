# SUYASH.md — Frontend, Mobile App & UI/UX Changelog

**Developer:** Suyash  
**Owned Modules:** Module 5 (Web Shell & Design System), Module 6 (Customer/Seller Web), Module 8 (React Native Expo Driver App), Module 9 (Live Tracking `/track/[id]`), Module 11 UI (Invoice PDF UI), Module 12 UI (Micro-Hub PWA `/hub`).

---

## Current Status
- **Active Phase:** Phase 1–2 — Modules 5 & 6 (`frontend/`) and Module 8 (`mobile/`) styled with Rapido-inspired Yellow & White aesthetic, Demo Mode ON by default, and verified against `API_CONTRACTS.md`.
- **Next Up:** Module 9 (Live Tracking `/track/[id]`) and integration against live FastAPI + WebSocket endpoints.

---

## Change Log (Newest First)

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
