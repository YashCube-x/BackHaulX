# BackHaulX Backend (FastAPI + PostGIS + OR-Tools + Redis Geo)

Backend API & optimization service for BackHaulX (Modules 1, 2, 3, 4, 7, 10, 11, 12).

## Prerequisites

- Python 3.11+
- PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.4`) on port `5432`
- Redis (`redis:7-alpine`) on port `6379`

## Local Setup

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

## Database Migrations & Seed

```bash
cd backend
alembic upgrade head
python -m app.seed
```

Seeded accounts (password: `BackHaulX@2026`):
- Seller: `dispatch@agrafootwear.in`
- Verified Driver: `+91 98765 43210` (`rajesh.driver@backhaulx.in`)
- Ops Admin: `admin@backhaulx.in`
- Micro-Hub Staff: `hub@backhaulx.in`

## Run Server

```bash
cd backend
# Dual-stack IPv4+IPv6 (recommended on Windows so http://localhost:8000 answers in <5ms without ::1 timeout):
python -m app
# Or with auto-reload:
uvicorn app.main:app --reload --host :: --port 8000
```

OpenAPI docs: `http://localhost:8000/docs` and `http://localhost:8000/openapi.json`.

## Implemented APIs

- **Auth & KYC (M1):** `/api/v1/auth/register`, `/api/v1/auth/login`, `/api/v1/drivers/kyc`, `/api/v1/admin/drivers/{id}/kyc`, `/api/v1/admin/users`
- **Uploads (A2):** `/api/v1/uploads`, `GET /uploads/{prefix}/{filename}`
- **Consignments & Lifecycle (M2, M4):** `/api/v1/consignments/quote`, `/api/v1/consignments`, `/api/v1/consignments/my`, `/api/v1/consignments/{id}/track`, `/api/v1/consignments/{id}/pickup-verify`, `/api/v1/consignments/{id}/deliver-verify`, `/api/v1/consignments/{id}/cancel`
- **Trip Matching & Locking (M2, M3):** `/api/v1/trips/match`, `/api/v1/trips/{trip_id}/accept`, `/api/v1/trips/{trip_id}/decline`
- **Live Telemetry & WebSocket (M7):** `POST /api/v1/trips/{trip_id}/location`, `WS /ws/track/{trip_id}`
- **Admin Control Tower (M10):** `/api/v1/admin/drivers`, `/api/v1/admin/control-tower`, `/api/v1/admin/consignments/{id}/reassign`, `/api/v1/admin/consignments/{id}/reset-otp-lock`
- **Escrow & GST Invoices (M11):** `/api/v1/payments/ledger`, `/api/v1/payments/webhook`, `/api/v1/payments/consignments/{id}/invoice`
- **Micro-Hub & Bot Fallback (M12):** `/api/v1/hub/scans`, `/api/v1/hub/scans/{consignment_id}`, `/api/v1/bot/webhook`

## Tests

```bash
cd backend
pytest -v
```
