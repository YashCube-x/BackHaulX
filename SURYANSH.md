# SURYANSH.md — Backend, Algorithms & Control Tower Changelog

**Developer:** Suryansh  
**Owned Modules:** Module 1 (Auth & KYC), Module 2 (PostGIS & Corridor Pruning), Module 3 (OR-Tools PDPTW & Marginal Pricing), Module 4 (State Machine, OTP & e-PoD), Module 7 (WebSocket & Redis Geo Telemetry), Module 10 (Ops Admin Control Tower `/admin`), Module 11 Backend (Escrow & Ledger), Module 12 Backend (Optional Bot Webhook).

---

## Current Status
- **Active Phase:** Repo & PRD Initialized (Ready to start Module 1 & 2)
- **Next Up:** FastAPI project scaffold, Docker Compose (PostGIS + Redis), Module 1 (Auth/RBAC) & Module 2 (PostGIS schema).

---

## Change Log (Newest First)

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
