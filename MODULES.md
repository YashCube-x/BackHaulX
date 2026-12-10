# BackHaulX — Module Breakdown, Ownership & Testing Matrix

All work is divided into **12 non-overlapping modules** across **3 Delivery Phases**, plus Monika's cross-cutting QA/Infra track (E2E tests, docker-compose, CI). No developer may build features outside their assigned modules without updating `PRD.md` and `API_CONTRACTS.md` via PR.

---

## Phase 1: Core Engine, Auth & End-to-End Corridor Flow (MVP / V1)

### Module 1: Auth, RBAC & Driver KYC Service
- **Owner:** Suryansh
- **Features:** JWT authentication (access + refresh tokens), role-based access (`SELLER`, `CUSTOMER`, `DRIVER`, `ADMIN`), driver KYC submission & admin approval status (`PENDING`, `VERIFIED`, `REJECTED`).
- **Testing:** Unit tests for JWT expiry/role guards; integration test ensuring `DRIVER` cannot access `/admin/*` endpoints and unverified drivers cannot accept loads.

### Module 2: Geospatial Database & Corridor Pruning Engine
- **Owner:** Suryansh
- **Features:** PostgreSQL 16 + PostGIS schema (`users`, `return_trips`, `consignments`, `trip_assignments`, `pod_records`) with Alembic migrations and GIST spatial indexes; OSRM highway `LineString` fetcher; 15 km metric `ST_Buffer` + `ST_Contains` candidate pruning.
- **Testing:** PostGIS query tests verifying loads inside 15 km corridor match and loads with either pickup or dropoff outside corridor are strictly excluded.

### Module 3: OR-Tools PDPTW Bundler & Marginal Pricing Engine
- **Owner:** Suryansh
- **Features:** Async worker (Celery/Redis) running Google OR-Tools PDPTW solver (precedence, capacity, loading/unloading service times, hard arrival deadline); marginal detour cost calculation (fuel delta + tolls + time) and driver profit split; Redis/DB pessimistic lock (`SELECT FOR UPDATE`) on acceptance.
- **Testing:** Solver test under `<200ms` for 6–12 nodes; concurrency test simulating 2 simultaneous `ACCEPT` requests where exactly 1 succeeds (`200`) and 1 gets `409 Conflict`.

### Module 4: Shipment Lifecycle, OTP & e-PoD Backend
- **Owner:** Suryansh
- **Features:** Strict state machine (`CREATED` ➔ `ASSIGNED` ➔ `PICKED_UP` ➔ `IN_TRANSIT` ➔ `DELIVERED` ➔ `SETTLED`); 4-digit Pickup & Delivery OTP generation/verification; S3/local presigned upload for Proof-of-Delivery (e-PoD) photos.
- **Testing:** State transition tests confirming invalid jumps (e.g., `CREATED` ➔ `DELIVERED`) fail with `400`, and wrong OTP returns `403`.

### Module 5: Design System & Core Web Shell (Next.js)
- **Owner:** Suyash
- **Features:** Next.js App Router setup, Tailwind design tokens (colors, typography, dark/light logistics theme), shared API client (`lib/api.ts`) synced with `API_CONTRACTS.md`, Auth screens (`/login`, `/register`), responsive navigation.
- **Testing:** Component render tests; TypeScript strict build (`npm run build`) with zero errors; responsive check on mobile & desktop viewports.

### Module 6: MSME Seller & Quick-Booking Web Portal (`/`, `/shipper`)
- **Owner:** Suyash
- **Features:** Landing page with instant pooled-rate calculator (Market Rate vs BackHaulX Pooled Rate); Seller dashboard (`/shipper`) to post LTL consignments (pickup/drop map pin, weight, cargo type, time window), view active bookings, and view Pickup/Delivery OTPs.
- **Testing:** Form validation tests (weight > 0, valid coordinates); end-to-end Playwright/manual flow creating a consignment and seeing it appear in the active list.

---

## Phase 2: Real-Time Telemetry, Driver Mobile App & Control Tower

### Module 7: Live GPS Telemetry & WebSocket Gateway
- **Owner:** Suryansh
- **Features:** Redis `GEOADD` live truck location ingestion (`POST /api/v1/trips/{id}/location`), WebSocket broadcast channel (`/ws/track/{trip_id}`), ETA recalculation, and connection heartbeat/reconnect handling.
- **Testing:** WebSocket integration test verifying GPS coordinates pushed by driver stream to connected tracking clients within `<500ms`.

### Module 8: Driver Partner App — PWA (`/driver`) is the V1 client; Expo `mobile/` deferred to Phase 2
- **Owner:** Suyash
- **Features:** Driver login & KYC upload screen; "Broadcast Empty Return Trip" form (origin, destination, capacity, deadline); interactive Detour Offer Card (gross billing, detour km, net profit, `[Accept]` / `[Decline]`); background GPS location streamer; in-app Google Maps deep-link launcher; Geofenced OTP + Camera e-PoD upload screen; Driver Earnings Ledger.
- **Status (2026-12-10):** V1 ships as the Driver PWA (`/driver/*`); the Expo `mobile/` app is deferred to Phase 2 (its API client already tracks the live contract). See issue #55.
- **Testing:** PWA: lint + build + browser flow (KYC, match, accept, OTP, e-PoD). Phase 2 Expo: Android APK build verification; mock GPS stream test; OTP + camera upload flow against staging API.

### Module 9: Public Live Tracking Web Page (`/track/[id]`)
- **Owner:** Suyash
- **Features:** Shareable tracking link for receivers/customers; real-time Leaflet map showing moving truck marker via WebSocket, stop timeline (`Pickup` ➔ `In Transit` ➔ `Delivered`), driver masked contact/vehicle details, and delivery OTP display.
- **Testing:** WebSocket reconnect test; verify map marker updates smoothly when mock coordinates stream.

### Module 10: Ops Admin Control Tower (`/admin`)
- **Owner:** Suryansh
- **Features:** Live multi-corridor Leaflet map showing all active trucks, 15 km PostGIS buffer polygons, and matched consignments; Driver KYC approval queue; manual reassignment/override panel if a driver cancels; platform economics & savings metrics.
- **Testing:** Role-guard test (`ADMIN` only); verify buffer polygon & route polylines render accurately from backend GeoJSON.

---

## Phase 3: Production Hardening, Fintech & Hybrid Feeder Network

### Module 11: Escrow Payments, UPI Advance & GST Invoice Engine
- **Owner:** Suryansh (Backend Ledger + RazorpayX Sandbox) & Monika (Invoice PDF UI)
- **Features:** Sandbox payment gateway integration (shipper escrow lock on booking, 60% fuel advance trigger on driver accept, 40% settlement on `DELIVERED`); downloadable GST/Trip Invoice summary.
- **Testing:** Idempotent webhook test ensuring duplicate payment callbacks never double-credit a driver wallet.

### Module 12: Micro-Hub PWA (`/hub`) & Optional Bot Fallback
- **Owner:** Monika (Micro-Hub PWA `/hub`) & Suryansh (Optional Telegram/WhatsApp Webhook Fallback)
- **Features:** Highway dhaba/toll partner PWA to scan-in/scan-out parcels during city no-entry hours; lightweight messaging bot webhook for drivers on low-end phones.
- **Testing:** Hub scan-in/scan-out state update test; webhook signature validation test.
