# SURYANSH.md — Backend, Algorithms & Control Tower Changelog

**Developer:** Suryansh  
**Owned Modules:** Module 1 (Auth & KYC), Module 2 (PostGIS & Corridor Pruning), Module 3 (OR-Tools PDPTW & Marginal Pricing), Module 4 (State Machine, OTP & e-PoD), Module 7 (WebSocket & Redis Geo Telemetry), Module 10 (Ops Admin Control Tower `/admin`), Module 11 Backend (Escrow & Ledger), Module 12 Backend (Optional Bot Webhook).

---

## Current Status
- **Active Phase:** Module 1 (Auth, RBAC & Driver KYC) implemented on `suryansh/m1-auth-kyc`
- **Next Up:** Section A2 File Uploads (`POST /api/v1/uploads`), then Module 2 & 4 Consignments (PostGIS).

---

## Change Log (Newest First)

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
