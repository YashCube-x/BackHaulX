# B.Tech Minor Project Report

## BackHaulX — Dynamic Highway Return-Truck Freight Pooling Platform

**Project Type:** B.Tech Minor Project  
**Domain:** Intelligent Transportation Systems, Geospatial Optimization & Logistics SaaS  
**Team Members & Ownership:**
- **Suryansh** — Backend API (FastAPI), Geospatial & Optimization Engine (PostGIS, Google OR-Tools, OSRM), Real-Time Gateway (Redis/WebSockets), Ops Admin Control Tower (`/admin`)
- **Suyash** — Design System, MSME Seller & Shipper Web (`/`, `/shipper`), Public Tracking (`/track/[id]`), Driver Partner PWA (`/driver/*`, 3D Load Planner), Mobile Prototype (`mobile/`)
- **Monika** — Micro-Hub PWA (`/hub`), GST Invoice PDF UI (`/invoice`), Cross-Module QA/E2E (`e2e/`), Containerization & CI (`infra/`, `.github/workflows/`) *(Phase-2 / Ongoing)*

---

## Abstract

Empty return-trip commercial trucks (*deadhead miles*) represent a major economic and environmental inefficiency on Indian regional highways. Simultaneously, Micro, Small, and Medium Enterprises (MSMEs) shipping Less-Than-Truckload (LTL) consignments (500 kg – 2.5 ton) must choose between expensive dedicated Full-Truckload (FTL) charters, slow hub-and-spoke couriers (2–5 days), or opaque offline brokers.

**BackHaulX** bridges both sides of this market using **zero-warehouse highway corridor pooling**. When a verified return-trip truck broadcasts its empty origin-to-destination route, the platform fetches the highway geometry via **OSRM**, prunes candidate consignments inside a **15 km metric corridor** using **PostgreSQL + PostGIS** (`ST_Buffer` and `ST_Contains`), verifies forward travel direction along the route polyline, and solves a **Pickup and Delivery Problem with Time Windows (PDPTW)** via **Google OR-Tools** constrained by vehicle weight (`kg`), 3D cargo volume (`m³`), cargo compatibility rules, and city heavy-truck no-entry curfews. Atomic bundle locking via `SELECT ... FOR UPDATE`, 4-digit Pickup/Delivery OTPs with geofence enforcement, camera Proof-of-Delivery (e-PoD), WebSocket live GPS telemetry, escrow ledger tracking, dispute adjudication, and an immutable admin audit log establish end-to-end operational trust.

---

## 1. Introduction & Problem Statement

### 1.1 Industry Context
1. **Empty Return Trucks (Deadhead Miles):** Over 30% of medium-duty commercial trucks (3–7 ton) returning along regional industrial corridors (such as Agra–Kanpur, Pune–Nashik, and Delhi–Jaipur) travel empty, earning ₹0 while incurring full fuel and toll costs.
2. **MSME Shipping Gap:** Small factories and traders sending mid-weight LTL cargo face three poor options:
   - **Dedicated Charter (FTL):** Paying for the entire truck's round trip.
   - **Hub-and-Spoke Couriers (PTL):** Multi-day delays due to intermediate warehouse sorting.
   - **Offline Brokers / WhatsApp Deals:** No standardized pricing, zero live tracking, and no verifiable Proof-of-Delivery or escrow protection.

### 1.2 Objectives
- Compute instant pooled vs. dedicated market freight quotes using road distances and tapered Indian LCV/ICV/HCV pricing slabs.
- Match empty return trucks with multiple compatible LTL shipments along their existing highway corridor without requiring sorting warehouses.
- Guarantee race-free load acceptance across concurrent drivers via database row-level pessimistic locking.
- Provide live GPS tracking over WebSockets with non-enumerable tracking codes (`BHX-XXXXXXXX`) and scoped WebSocket tokens.
- Enforce delivery accountability via OTP verification, geofencing (with Admin fallback override codes), e-PoD photo uploads, escrow holds/disputes, and driver reliability scoring.

---

## 2. Market Comparison & Novelty

| Dimension | Dedicated Truck (FTL) | Hub-and-Spoke PTL | Offline Broker | **BackHaulX** |
| :--- | :--- | :--- | :--- | :--- |
| **Transit Model** | Point-to-point empty return waste | Multiple warehouse sortation hops | Ad-hoc manual matching | **Zero-warehouse highway corridor pooling** |
| **Pricing Logic** | Full charter round-trip rate | Slab-based volumetric tariff | Unstructured negotiation | **Marginal detour cost + tapered pooled rate** |
| **Optimization** | None | Static linehaul schedule | Manual phone calls | **PostGIS 15 km pruning + Google OR-Tools PDPTW** |
| **Cargo Safety** | Dedicated | Warehouse handling risk | No tracking | **Volume + cargo compatibility + OTP + e-PoD + Escrow** |
| **Live Visibility** | Phone call to driver | Milestone scans | None | **Real-time WebSocket GPS + `/track/BHX-...`** |

---

## 3. System Architecture & Technology Stack

### 3.1 Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Backend API** | Python 3.13, FastAPI (Async), Uvicorn | REST & WebSocket gateway, OpenAPI schema |
| **Database & GIS** | PostgreSQL 16 + PostGIS (Neon), SQLAlchemy 2.0, GeoAlchemy2, Alembic | Spatial corridor queries, transactional state, migrations (`0001`–`0005`) |
| **Optimization & Routing** | Google OR-Tools (`pywrapcp`), OSRM `/route` & `/table` APIs | PDPTW multi-stop solver, road matrices & polylines |
| **Real-Time & Caching** | Redis (`redis.asyncio`) + In-memory dev fallback | Geo tracking cache, WebSocket PubSub, JWT revocation |
| **Web Frontend** | Next.js 16.5 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4 | Landing, Shipper Portal, Public Track, Driver PWA, Ops Control Tower |
| **Maps & 3D Visualization** | Leaflet (`react-leaflet`), Three.js (`@react-three/fiber`, `@react-three/drei`) | Live tracking maps, 15 km corridor buffers, 3D 6-compartment load planner |
| **Security** | PyJWT, bcrypt, HMAC-SHA256, `HttpOnly` cookies + `X-CSRF-Token` | RBAC, signed upload/WS URLs, webhook verification, CSRF guard |

### 3.2 High-Level Architecture

```mermaid
flowchart TD
    Shipper["Shipper / Customer Web (/shipper, /track)"] -->|REST + Cookie/JWT| API["FastAPI Backend (/api/v1)"]
    Driver["Driver Partner PWA (/driver)"] -->|REST + GPS Stream| API
    Admin["Ops Control Tower (/admin)"] -->|REST + Audit/Disputes| API
    API -->|ST_Buffer / ST_Contains + FOR UPDATE| PG["PostgreSQL + PostGIS (Neon)"]
    API -->|Route & Distance/Duration Matrix| OSRM["OSRM Routing & Table Engine"]
    API -->|asyncio.to_thread PDPTW| ORT["Google OR-Tools Solver"]
    API -->|Geo State + PubSub + JTI Revocation| Redis["Redis (with Dev Fallback)"]
    API -->|ws_token + Live Coordinates| WS["WebSocket Gateway (/ws/track/{trip_id})"]
    WS --> Shipper
```

### 3.3 Core Matching & Acceptance Sequence

```mermaid
sequenceDiagram
    participant S as Shipper
    participant D as Driver PWA
    participant API as FastAPI Backend
    participant DB as PostgreSQL/PostGIS
    participant OSRM as OSRM API
    participant ORT as Google OR-Tools

    S->>API: POST /api/v1/consignments (weight, LxWxH, cargo_category)
    API->>DB: Insert Consignment (CREATED) + Escrow Lock
    D->>API: POST /api/v1/trips/match (origin, dest, capacity_kg, capacity_cbm)
    API->>OSRM: GET /route/v1/driving (highway geometry)
    API->>DB: PostGIS ST_Buffer(15km) + ST_Contains + forward-route filter
    API->>OSRM: GET /table/v1/driving (NxN distance & duration matrix)
    API->>ORT: asyncio.to_thread(solve_pdptw_bundle)
    ORT-->>API: Optimal stop sequence + detour_km + net_profit
    API-->>D: Matched bundle + 60% advance breakdown
    D->>API: POST /api/v1/trips/{trip_id}/accept
    API->>DB: SELECT ... FOR UPDATE (consignments & trip)
    API-->>D: 200 ASSIGNED + Google Maps deep link (or 409 Conflict)
```

---

## 4. Database Design & State Machine

### 4.1 Entity-Relationship Overview (11 ORM Tables)

```mermaid
erDiagram
    USERS ||--o| DRIVER_PROFILES : has
    USERS ||--o{ CONSIGNMENTS : ships
    USERS ||--o{ RETURN_TRIPS : drives
    RETURN_TRIPS ||--o{ TRIP_ASSIGNMENTS : locks
    CONSIGNMENTS ||--o| TRIP_ASSIGNMENTS : assigned_to
    CONSIGNMENTS ||--o| POD_RECORDS : verified_by
    CONSIGNMENTS ||--o{ ESCROW_LEDGER : tracks
    CONSIGNMENTS ||--o{ HUB_SCANS : scanned_at
    CONSIGNMENTS ||--o{ DISPUTE_CLAIMS : disputed_in
    CONSIGNMENTS ||--o| DRIVER_RATINGS : rated_via
    USERS ||--o{ AUDIT_LOGS : triggers
```

**Schema Migrations (`backend/alembic/versions/`):**
1. `0001_m1_users_driver_profiles.py` — Users (`SELLER`, `CUSTOMER`, `DRIVER`, `ADMIN`, `HUB_STAFF`) and Driver KYC profiles.
2. `0002_m2_m4_m11_m12_logistics.py` — `return_trips`, `consignments` (with PostGIS `POINT`/`LINESTRING` geometry & `GIST` indexes), `trip_assignments`, `pod_records`, `escrow_ledger`, and `hub_scans`.
3. `0003_m3_trip_detour_km.py` — Persisted `detour_km` on `return_trips`.
4. `0004_m2_consignment_tracking_code.py` — Unique non-enumerable `tracking_code` (`BHX-XXXXXXXX`).
5. `0005_v2_volumetric_disputes_audit.py` — `length_cm`, `width_cm`, `height_cm`, `volume_cbm`, `cargo_category`, `geofence_override_code`, `capacity_cbm`, `reliability_score`, `dispute_claims`, `driver_ratings`, and `audit_logs`.

### 4.2 Consignment Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> CORRIDOR_MATCHED
    CREATED --> ASSIGNED: Driver Accept / Admin Reassign
    CORRIDOR_MATCHED --> ASSIGNED: Driver Accept
    ASSIGNED --> PICKED_UP: Pickup OTP (+ Geofence/Override)
    PICKED_UP --> IN_TRANSIT: First Driver GPS Update
    IN_TRANSIT --> DELIVERED: Delivery OTP + e-PoD Photo
    PICKED_UP --> DELIVERED: Direct Dropoff OTP + e-PoD
    DELIVERED --> SETTLED: 40% Escrow Release (or Dispute Release)
    CREATED --> CANCELLED: Shipper/Admin Cancel + Refund
    ASSIGNED --> CANCELLED: Pre-Pickup Cancel + Refund
```

---

## 5. Core Algorithms & Engineering Design

### 5.1 Geospatial Corridor Pruning (`backend/app/services/geo.py`)
1. **Route Geometry & Downsampling:** Fetches the baseline highway polyline from OSRM (`/route/v1/driving`) with bounded LRU + Redis caching and a haversine-circuity (`1.18x`) offline fallback. Polylines are downsampled (`max_points=300`) to keep PostGIS buffer construction fast.
2. **PostGIS Metric Buffer:** `build_postgis_corridor_sql()` evaluates `ST_Contains(ST_Buffer(ST_GeomFromText(:route_wkt, 4326)::geography, :buffer_meters)::geometry, geom)` on both `pickup_geom` and `dropoff_geom`, filtering out expired loads (`window_end > NOW()`) and loads exceeding `vehicle_capacity_kg` or `vehicle_capacity_cbm`.
3. **Forward-Along-Route Validation:** `is_forward_along_route()` projects each candidate's pickup and dropoff onto the ordered highway polyline and rejects reverse-direction shipments (`dropoff_prog <= pickup_prog`).

### 5.2 Multi-Constraint OR-Tools PDPTW Solver (`backend/app/services/optimizer.py`)
- **Non-blocking Execution:** Invoked via `asyncio.to_thread(solve_pdptw_bundle, ...)` in `trips.py` so CPU-bound C++ routing never blocks concurrent FastAPI I/O or WebSocket heartbeats.
- **Real Road Matrices:** Uses `fetch_osrm_table()` (`/table/v1/driving/...?annotations=distance,duration`) for the `(3 + 2N) × (3 + 2N)` node graph (`Origin`, `Destination`, `Mandatory Anchor`, and each `Pickup_i`/`Dropoff_i` pair).
- **Dual Capacity Dimensions:**
  1. `"Capacity"` dimension in integer `kg` against `vehicle_capacity_kg`.
  2. `"Volume"` dimension in integer `dm³` (`liters = round(volume_cbm * 1000)`) against `vehicle_capacity_cbm` (`36.0 m³` default matching the 6-compartment truck model).
- **Cargo Incompatibility Constraints:** Enforces `ActiveVar(p_i) + ActiveVar(p_j) <= 1` for incompatible pairs (`HAZARDOUS` with `FOOD`, `PERISHABLE`, or `FRAGILE`; `HEAVY_INDUSTRIAL` with `FOOD`).
- **Profit-Aware Objective:** Arc cost is denominated in paise (`(12.5 + 2.5) * 100` paise/km for fuel + toll detour), while optional disjunction penalties equal `(offered_rate - 2 * 120)` in paise—causing OR-Tools to automatically skip any load whose marginal detour cost exceeds its payout.
- **City Heavy-Truck No-Entry Curfews:** Evaluates `CITY_NO_ENTRY_ZONES` (Delhi NCR, Agra, Kanpur, Jaipur, Pune, Nashik, Mumbai `07:00–22:00 IST`) via `time_dim.CumulVar(node_idx).RemoveInterval(...)` when `enforce_curfew_windows=True`, and annotates affected `route_steps` with `no_entry_zone` and `hub_handoff_recommended`.

### 5.3 Marginal Detour Pricing (`backend/app/services/pricing.py`)
- Dedicated market charter benchmark scales across Indian LCV (`<= 1000 kg`), ICV (`<= 3500 kg`), and HCV (`> 3500 kg`) tiers.
- Pooled shipper rate uses distance-tapered slabs (`0–250 km` at ₹10.5/km, `250–600 km` at ₹8.0/km, `>600 km` at ₹6.5/km) capped at `72%` of the market charter benchmark (`min ₹450`).

### 5.4 Security, Escrow & Audit Architecture
- **Authentication:** Bcrypt password hashing, short-lived JWT access tokens + rotating refresh tokens with Redis-backed `jti` revocation (`/auth/refresh`, `/auth/logout`), and opt-in `HttpOnly; SameSite=lax` cookies (`X-Auth-Mode: cookie`) guarded by double-submit `X-CSRF-Token`.
- **Upload & Tracking Protection:** Magic-byte validation (JPEG/PNG/PDF, max 5 MB), UUID filenames, Bearer or HMAC-signed `?exp=&sig=` retrieval (`/uploads/{prefix}/{filename}`), opaque `BHX-XXXXXXXX` tracking codes preventing sequential ID enumeration, and HMAC-signed `ws_token` scoped to `trip_id`.
- **Geofencing & Admin Audit:** `ENFORCE_GEOFENCE` (mandatory in `production`) verifies driver proximity (`500 m` default) on pickup/delivery OTP checks with an Ops Admin `override_code` fallback. Every KYC decision, reassignment, OTP unlock, geofence override, user creation, and dispute resolution writes an immutable row to `audit_logs`.

---

## 6. Implemented User Surfaces

### 6.1 Frontend Routes Built (`frontend/src/app/`)
- **Public & Shipper Web (`Suyash`):**
  - `/` — Landing page with instant pooled vs. market quote calculator and `BHX-XXXXXXXX` shipment tracker widget.
  - `/login`, `/register` — Role-aware authentication.
  - `/shipper` — LTL consignment booking, auto-syncing booking list, OTP display, and live tracking links.
  - `/track/[id]` — Real-time Leaflet map (`useLiveTrack.ts`) streaming truck coordinates over `WS /ws/track/{trip_id}` with 10s polling fallback.
- **Driver Partner PWA (`Suyash`):**
  - `/driver`, `/driver/kyc`, `/driver/trips`, `/driver/trip`, `/driver/earnings`, `/driver/profile` — KYC document upload, return-route broadcast, interactive Three.js 6-compartment 3D load planner (`TruckLoad3D.tsx`), detour economics review, atomic Accept/Decline, GPS streaming, OTP + camera e-PoD upload, and earnings ledger.
- **Ops Admin Control Tower (`Suryansh` + `/admin` split by `Suyash`):**
  - `/admin` — Platform metrics, Leaflet map displaying 15 km PostGIS corridor polygons, truck markers with hover cards, consignment reassignment, OTP lockout reset, and geofence override issuance.
  - `/admin/trips` — Trip economics, load weight breakdown, and stop timelines.
  - `/admin/driver-kyc` — KYC document review, approve/reject queue, capacity (`kg` & `m³`), and driver reliability scores.
  - `/admin/disputes` — Escrow dispute adjudication (`RESOLVED_REFUND` / `RESOLVED_RELEASE`) comparing shipper evidence against e-PoD photos, plus the immutable `audit_logs` viewer.
  - `/admin/staff` — Internal `HUB_STAFF`, `ADMIN`, and `CUSTOMER` provisioning.

---

## 7. Testing & Verification Results

All automated checks and production builds were executed and verified on the current implementation:

1. **Backend Automated Test Suite (`pytest -v` in `backend/`): `36 passed, 0 failed`**
   - `test_auth_rbac_kyc.py`: Public registration role restriction, duplicate phone/email `409`, normalized phone login, expired JWT & RBAC guards, KYC verification gate, refresh token rotation, logout `jti` revocation, production secret validation.
   - `test_contracts_m1.py`: OpenAPI contract exposure, CORS headers, standard `error_code` envelope.
   - `test_m2_geospatial.py`: Google precision-5 polyline roundtrip, PostGIS `ST_Buffer`/`ST_Contains` SQL structure, 15 km corridor inclusion/exclusion.
   - `test_m3_ortools_locking.py`: Instant quotes, `<200ms` OR-Tools PDPTW solve with pickup-before-dropoff precedence, partial accept, concurrent `ACCEPT` race returning `200` + `409`, `/trips/active` idempotency, long-corridor deadline slack, Tier A pricing & unprofitable detour exclusion.
   - `test_m4_lifecycle_otp_pod.py`: Full end-to-end state machine (`CREATED` -> `ASSIGNED` -> `PICKED_UP` -> `IN_TRANSIT` -> `DELIVERED`), invalid jump `400`, wrong OTP `403`, numeric ID enumeration protection (`404`) vs. `BHX-XXXXXXXX` public access.
   - `test_m7_realtime_ws.py`: WebSocket `LOCATION_UPDATE` and `STATUS_CHANGE` real-time broadcasts.
   - `test_m10_m11_m12.py`: Control tower `shipper_name` + GeoJSON buffers, idempotent RazorpayX HMAC webhook & replay window, GST invoice generation, Micro-Hub scan-in/scan-out, Bot webhook fallback.
   - `test_uploads.py` & `test_seed_m1.py`: Magic-byte validation, signed URL verification, idempotent seed login, full Alembic `upgrade head` (`0001` through `0005_v2_features`) on SQLite.
   - `test_v2_features.py`: Volumetric `m³` capacity constraints, `HAZARDOUS` vs. `FOOD` incompatibility exclusion, OSRM `/table` matrix + city no-entry curfew intervals, dispute escrow `ON_HOLD` + admin resolution, post-delivery driver ratings, immutable `audit_logs`, geofence enforcement + `override_code`, `HttpOnly` cookie + CSRF validation, and production Redis startup requirement.

2. **Frontend Static Verification (`frontend/`):**
   - `npm run lint` (`eslint`): **0 errors, 0 warnings**.
   - `npm run build` (`next build` with Turbopack): **20 static/partial routes compiled cleanly**.

3. **Live Cloud Deployment Smoke Test (Neon PostgreSQL + Cloudflare Quick Tunnels):**
   - Applied Alembic `0005_v2_features` cleanly against Neon PostgreSQL.
   - Verified `200 OK` over HTTPS tunnels for backend `/health` (with CORS headers) and frontend `/`, `/login`, `/admin`, `/admin/trips`, `/admin/driver-kyc`, `/admin/staff`, and `/admin/disputes`.

---

## 8. Limitations & Future Scope (Phase-2 / Major Project Roadmap)

1. **Micro-Hub Partner PWA (`/hub`) & GST Invoice PDF UI (`/invoice`):** Backend endpoints (`/api/v1/hub/scans` and `/api/v1/payments/consignments/{id}/invoice`) are live and tested; dedicated UI pages are scoped for Phase-2 (Monika).
2. **V2 Shipper/Driver UI Controls:** Wire cargo category / `L × W × H` booking fields, shipper dispute/rating UI, and cookie/geofence-override UX on `/shipper` and `/driver` (tracked in GitHub issues #42, #43, #44 for Suyash).
3. **CI/CD, Containerization & Browser E2E:** Add `infra/docker-compose.yml`, GitHub Actions CI, and Playwright multi-role browser tests (`e2e/`).
4. **Live Fintech & Cloud Storage Adapters:** Replace sandbox escrow webhooks and local `./uploads` storage with live RazorpayX IMPS/UPI payout APIs, WhatsApp/SMS receiver alerts, and S3/Cloudflare R2 presigned object storage.
5. **Distributed Background Matching:** Move periodic expired-load cleanup and proactive en-route re-matching onto Celery/ARQ workers backed by Redis.

---

## References
1. Google OR-Tools Vehicle Routing & PDPTW Documentation — https://developers.google.com/optimization/routing/pickup_delivery
2. PostGIS Spatial Relationships (`ST_Buffer`, `ST_Contains`) — https://postgis.net/docs/
3. OSRM HTTP API (`route`, `table`) — http://project-osrm.org/docs/v5.24.0/api/
4. FastAPI Async Web Framework & SQLAlchemy 2.0 AsyncIO Documentation.
5. Next.js App Router & React Leaflet Documentation.
