# BackHaulX — B.Tech Minor Project Report & Complete Developer Documentation

**Project Title:** BackHaulX — Dynamic Highway Return-Truck Freight Pooling Platform  
**Project Type:** B.Tech Minor Project  
**Domain:** Intelligent Transportation Systems, Geospatial Optimization, Real-Time Telemetry & Logistics SaaS  
**Target Pilot Corridor:** Regional Indian Industrial Highways (e.g., Agra ➔ Kanpur NH-19, Delhi ➔ Jaipur, Pune ➔ Nashik)  

**Team & Module Ownership:**
| Developer | Role | Owned Surfaces & Modules |
| :--- | :--- | :--- |
| **Suryansh** | Backend, Algorithms & Ops Web | FastAPI Backend, PostgreSQL/PostGIS, Google OR-Tools PDPTW Engine, OSRM Routing & Table Engine, Redis Geo + WebSockets, Ops Admin Control Tower (`/admin`, `/admin/trips`, `/admin/driver-kyc`, `/admin/disputes`, `/admin/staff`), Escrow/Disputes/Bot APIs |
| **Suyash** | Frontend, PWA & 3D/UX | Design System, Landing & Quote Calculator (`/`), MSME Seller Portal (`/shipper`), Public Live Tracking (`/track/[id]`), Driver Partner PWA (`/driver/*`), 3D Truck Load Planner (`TruckLoad3D`), Expo Driver Prototype (`mobile/`) |
| **Monika** | Hub PWA, Invoice UI, QA & Infra | Micro-Hub PWA (`/hub`), GST Invoice PDF UI (`/invoice`), Playwright E2E (`e2e/`), Docker & CI (`infra/`, `.github/workflows/`) *(Phase-2 / Ongoing)* |

---

## Abstract

Over 30% of medium-duty commercial trucks returning along regional Indian highways travel empty (*deadhead miles*), generating zero revenue while consuming fuel and paying highway tolls. Simultaneously, Micro, Small, and Medium Enterprises (MSMEs) shipping Less-Than-Truckload (LTL) consignments (500 kg – 2.5 ton) face a fragmented market: dedicated Full-Truckload (FTL) charters are prohibitively expensive, hub-and-spoke couriers take 2–5 days due to intermediate warehouse sorting, and informal highway brokers lack live tracking, pricing transparency, and delivery accountability.

**BackHaulX** solves both inefficiencies simultaneously through **zero-warehouse highway corridor pooling**. When a KYC-verified driver broadcasts an empty return trip, the platform fetches the actual highway route geometry via **OSRM**, prunes candidate LTL shipments inside a **15 km metric corridor** using **PostgreSQL + PostGIS** (`ST_Buffer` and `ST_Contains`), verifies forward travel progression along the route polyline, and computes an optimal multi-stop bundle using **Google OR-Tools (PDPTW)**. Unlike naive weight-only matching, the solver enforces **dual capacity constraints** (weight in `kg` and 3D volume in `m³`), **cargo category compatibility** (preventing hazardous goods from mixing with food/perishables), **real OSRM distance/duration matrices**, and **Indian city heavy-truck daytime no-entry curfews**. Execution is protected by `SELECT ... FOR UPDATE` pessimistic concurrency locks, geofenced 4-digit Pickup/Delivery OTPs with Admin override fallback, camera Proof-of-Delivery (e-PoD), WebSocket live GPS telemetry, escrow ledger tracking, dispute holds, driver reliability scoring, and an immutable admin audit trail.

---

# Part I — Problem Statement, Market Analysis & Core Innovations

## 1. Problem Statement & Real-World Constraints

1. **Empty Return Miles (Supply Waste):** Trucks delivering industrial goods from manufacturing hubs to regional cities frequently return empty because drivers lack real-time visibility into return LTL demand along their highway route.
2. **MSME Freight Gap (Demand Friction):** MSMEs shipping 300 kg – 2,500 kg loads overpay for empty return capacity when forced into full-truck charters, or suffer multi-day delays in warehouse hub-and-spoke networks.
3. **Trust & Accountability Deficit:** Informal brokered highway transport offers no KYC verification, no verifiable Proof-of-Delivery, no escrow protection, and no live GPS tracking.
4. **Operational Highway Realities:**
   - Heavy commercial vehicles face **daytime city no-entry curfews** (typically `07:00–22:00 IST`) in major Indian cities.
   - Cargo volume (`L × W × H` / `m³`) often saturates truck bay space long before scalar tonnage limits are reached.
   - Rural/highway loading bays sometimes experience GPS drift or poor smartphone connectivity.

## 2. Competitive Comparison

| Capability | Dedicated FTL Charter | Hub-and-Spoke PTL | Informal Broker / WhatsApp | **BackHaulX** |
| :--- | :--- | :--- | :--- | :--- |
| **Warehousing Needed** | No | Yes (multiple hubs) | No | **No (Direct Highway Pooling)** |
| **Pricing Basis** | Full round-trip truck rate | Volumetric hub tariff | Unstructured haggling | **Marginal detour cost + tapered slabs** |
| **Route Optimization** | None | Static linehaul schedule | Manual phone calls | **PostGIS 15 km + OR-Tools PDPTW** |
| **3D Space & Cargo Safety** | Single shipper | Hub sorting rules | None | **Weight + Volume (`m³`) + Cargo Compatibility** |
| **Trust & Telemetry** | None | Barcode scans | Phone calls | **KYC + Geofenced OTP + e-PoD + WebSocket GPS + Escrow** |

## 3. Core Innovations (What Makes BackHaulX Distinct)

1. **Zero-Warehouse Corridor Pruning + Forward-Route Projection:**
   Instead of expensive all-pairs matching across a state, BackHaulX buffers the exact OSRM highway `LineString` by `15 km` in PostGIS geography space (`ST_Buffer` + `ST_Contains` backed by `GIST` spatial indexes) and projects pickup/dropoff coordinates onto the ordered polyline (`is_forward_along_route`) so drivers never backtrack.
2. **Multi-Dimensional Profit-Aware PDPTW Solver:**
   Google OR-Tools optimizes both **mass (`kg`)** and **3D volume (`dm³`)**, enforces **cargo safety rules** (`ActiveVar(p_i) + ActiveVar(p_j) <= 1` between incompatible categories like `HAZARDOUS` and `FOOD`), and models each pickup/dropoff pair as an optional disjunction priced in paise—automatically dropping any load whose marginal fuel/toll detour exceeds its payout.
3. **Marginal Detour Economics (Win-Win Pricing):**
   Shippers pay up to `28%+` below dedicated LCV/ICV/HCV charter rates using distance-tapered slabs, while drivers earn high-margin revenue (`gross_billing - marginal_detour_cost`) over an otherwise ₹0 deadhead return trip, with an instant `60%` fuel advance upon acceptance and `40%` settlement upon e-PoD.
4. **City Heavy-Truck No-Entry Curfew Modeling:**
   The solver inspects major city curfew zones (`07:00–22:00 IST` in Delhi NCR, Agra, Kanpur, Jaipur, Pune, Nashik, Mumbai), applies `RemoveInterval` constraints on the OR-Tools `Time` dimension, and flags curfew-affected stops with `hub_handoff_recommended` for highway Micro-Hub transfers.
5. **Interactive 3D 6-Compartment Truck Load Planner:**
   A Three.js (`@react-three/fiber`) driver tool visualizes cargo distribution across Lower (`L1–L3`) and Upper (`U1–U3`) truck bays (`36 m³` total) with live weight/volume fill indicators.
6. **Low-Bandwidth & Offline Resilience:**
   Includes an HMAC-authenticated SMS/WhatsApp/Telegram webhook fallback (`/api/v1/bot/webhook`) supporting `HELP`, `STATUS <id>`, and `LOC <trip_id> <lat> <lon>` for low-spec phones, plus Ops Admin geofence override codes when highway GPS drifts.
7. **Defense-in-Depth Logistics Security:**
   Opaque `BHX-XXXXXXXX` tracking codes block sequential ID enumeration; public WebSockets use trip-scoped HMAC `ws_token`s; uploads are magic-byte checked and served via HMAC-signed `?exp=&sig=` URLs; and browser sessions support `HttpOnly; SameSite=lax` cookies + `X-CSRF-Token`.

---

# Part II — Complete Features Across All 5 User Roles

## 4. Role-Wise Feature Matrix

### 4.1 Role 1: MSME Seller (`SELLER`) — `/`, `/shipper`, `/track/[id]`
| Feature | Status | Description & Endpoint |
| :--- | :--- | :--- |
| **Account Registration & Auth** | Implemented | Register/login via email or normalized Indian phone (`POST /api/v1/auth/register`, `/login`, `/refresh`, `/logout`). |
| **Instant Pooled vs. Market Quote** | Implemented | Real OSRM road distance + LCV/ICV/HCV benchmark vs. tapered pooled rate (`POST /api/v1/consignments/quote`). |
| **Book LTL Consignment** | Implemented (Web + V2 API) | Create shipment with coordinates, time window, weight (`kg`), optional `L × W × H` (cm) / `volume_cbm`, and `cargo_category` (`POST /api/v1/consignments`). |
| **Live Booking Dashboard & OTPs** | Implemented | Auto-polling 8s shipment list showing status, pooled rate, `BHX-XXXXXXXX` code, and Pickup/Delivery OTPs (`GET /api/v1/consignments/my`). |
| **Cancel & Escrow Refund** | Implemented | Cancel unassigned or pre-pickup shipment and auto-record escrow refund (`POST /api/v1/consignments/{id}/cancel`). |
| **Dispute / Damage Claim** | Backend Live / UI Issue #43 | File `DAMAGE`/`SHORTAGE`/`WRONG_ITEM`/`DELAY` claim with evidence URL, placing unsettled escrow `ON_HOLD` (`POST /api/v1/disputes`, `GET /api/v1/disputes/my`). |
| **Post-Delivery Driver Rating** | Backend Live / UI Issue #43 | Submit 1–5 star rating after delivery to update driver `reliability_score` (`POST /api/v1/consignments/{id}/rate`). |
| **GST Tax Invoice** | Backend Live / Phase-2 UI | Fetch structured SAC `996511` invoice with CGST/SGST 9%+9% breakdown and signed e-PoD link (`GET /api/v1/payments/consignments/{id}/invoice`). |

### 4.2 Role 2: End Customer / Receiver (`CUSTOMER`) — `/`, `/track/[id]`
| Feature | Status | Description & Endpoint |
| :--- | :--- | :--- |
| **Public Live Tracking** | Implemented | Track any shipment via opaque `BHX-XXXXXXXX` link without exposing internal numeric IDs (`GET /api/v1/consignments/{id}/track`). |
| **Real-Time Moving Truck Map** | Implemented | Leaflet map subscribing to `WS /ws/track/{trip_id}?ws_token=...` with automatic 10s REST polling fallback. |
| **Masked Driver & Vehicle Info** | Implemented | Displays driver first name, masked registration (`UP-80••21`), live speed, ETA, and 4-step milestone timeline. |
| **Quick Parcel Booking & Disputes** | Implemented (API) | Provisioned `CUSTOMER` accounts can book consignments, file disputes, and rate drivers. |

### 4.3 Role 3: Return-Trip Truck Driver (`DRIVER`) — `/driver/*`
| Feature | Status | Description & Endpoint |
| :--- | :--- | :--- |
| **KYC Submission & Auto-Sync** | Implemented | Upload DL/RC PDF or image (`POST /api/v1/uploads`), submit capacity (`kg` & `m³`), and auto-sync verification via `GET /api/v1/auth/me`. |
| **Broadcast Empty Return Trip** | Implemented | Submit origin, destination, capacity, deadline, and buffer (`POST /api/v1/trips/match`); receives OR-Tools stop sequence + net profit economics. |
| **3D Load Planner Visualization** | Implemented | Interactive Three.js 6-compartment (`L1–L3`, `U1–U3`) load placement preview (`TruckLoad3D.tsx`). |
| **Atomic Bundle Accept / Decline** | Implemented | Lock whole bundle or partial `consignment_ids` atomically (`200` or `409 Conflict`), receiving `60%` advance + Google Maps multi-stop navigation URL (`POST /api/v1/trips/{trip_id}/accept`). |
| **Active Trip Hydration** | Implemented | Survives page reloads via `GET /api/v1/trips/active`. |
| **Live GPS Streaming** | Implemented | Streams `(lat, lon, speed_kmh, heading)` updating `PICKED_UP ➔ IN_TRANSIT` and broadcasting to subscribers (`POST /api/v1/trips/{trip_id}/location`). |
| **Geofenced OTP + Camera e-PoD** | Implemented (+ Override API) | Verify 4-digit Pickup OTP (`/pickup-verify`), upload e-PoD photo, and verify Delivery OTP (`/deliver-verify`) with optional Admin `override_code`. |
| **Driver Earnings Ledger** | Implemented | View `DRIVER_ADVANCE_60` and `DRIVER_SETTLEMENT_40` payout ledger (`GET /api/v1/payments/ledger`). |
| **Low-Spec Bot Fallback** | Implemented (Backend) | Send `HELP`, `STATUS <id>`, or `LOC <trip_id> <lat> <lon>` via HMAC-signed `/api/v1/bot/webhook`. |

### 4.4 Role 4: Operations Admin (`ADMIN`) — `/admin/*`
| Feature | Status | Description & Endpoint |
| :--- | :--- | :--- |
| **Control Tower Dashboard & Map** | Implemented | Live KPIs (Active Trips, Gross Billing, Shipper Savings, Driver Net Profit) + Leaflet map with 15 km PostGIS buffer polygons & truck hover cards (`GET /api/v1/admin/control-tower`). |
| **Trip Economics Inspector** | Implemented | Dedicated `/admin/trips` view of active/completed/declined trips, loads, capacity utilization, and detour costs. |
| **Driver KYC Queue & Reliability** | Implemented | Dedicated `/admin/driver-kyc` with `ALL`/`PENDING`/`VERIFIED`/`REJECTED` tabs, signed KYC document viewer, `m³` capacity, and `★` reliability score (`PATCH /api/v1/admin/drivers/{id}/kyc`). |
| **Manual Overrides & Lock Resets** | Implemented | Reassign/release stuck consignments (`/reassign`), reset locked OTP counters (`/reset-otp-lock`), and issue 6-char geofence override codes (`/geofence-override`). |
| **Dispute Adjudication & Audit Log** | Implemented | Dedicated `/admin/disputes` comparing claim evidence vs. signed e-PoD photos (`RESOLVED_REFUND` / `RESOLVED_RELEASE`) + immutable `audit_logs` feed (`GET /api/v1/admin/audit-logs`). |
| **Internal Staff Provisioning** | Implemented | Dedicated `/admin/staff` to create `HUB_STAFF`, `ADMIN`, and `CUSTOMER` accounts (`POST /api/v1/admin/users`). |

### 4.5 Role 5: Micro-Hub Partner (`HUB_STAFF`) — Backend Live / `/hub` Phase-2 UI
| Feature | Status | Description & Endpoint |
| :--- | :--- | :--- |
| **Parcel Scan-In / Scan-Out** | Implemented (Backend) | Highway dhaba/toll partner records `SCAN_IN` / `SCAN_OUT` with GPS coords, advancing `PICKED_UP ➔ IN_TRANSIT` and broadcasting WebSocket updates (`POST /api/v1/hub/scans`, `GET /api/v1/hub/scans/{consignment_id}`). |
| **Mobile-First `/hub` PWA UI** | Phase-2 (Monika) | Dedicated QR/tracking-code scanner interface for daytime city no-entry parcel handoffs. |

---

# Part III — System Architecture, Flow Diagrams & Data Design

## 5. End-to-End Multi-Role Operational Flow

```mermaid
flowchart LR
    A["Seller Books Load (/shipper)"] -->|CREATED + Escrow Lock| B["PostGIS 15km Corridor Pool"]
    C["Driver Broadcasts Return Route (/driver)"] -->|OSRM + ST_Buffer + OR-Tools PDPTW| B
    B -->|Matched Bundle + Net Profit| D{"Driver Decision"}
    D -->|Decline| E["Trip DECLINED (Loads Stay in Pool)"]
    D -->|Accept (FOR UPDATE Lock)| F["ASSIGNED + 60% Fuel Advance"]
    F --> G["Pickup OTP + Geofence Check"]
    G -->|PICKED_UP| H["Live GPS Stream + Micro-Hub Scans"]
    H -->|IN_TRANSIT + WS Broadcast| I["Receiver Live Map (/track/BHX-...)"]
    H --> J["Delivery OTP + Camera e-PoD"]
    J --> K{"Open Dispute?"}
    K -->|No| L["SETTLED + 40% Driver Payout + Rating"]
    K -->|Yes| M["Escrow ON_HOLD -> Admin (/admin/disputes)"]
    M -->|RESOLVED_RELEASE| L
    M -->|RESOLVED_REFUND| N["Shipper Refund + Reliability Penalty"]
```

## 6. High-Level Technical Architecture

```mermaid
flowchart TD
    subgraph Clients["Next.js 16.5 Web & PWA Clients"]
        W1["Landing & Shipper (/ , /shipper)"]
        W2["Public Tracker (/track/id)"]
        W3["Driver PWA (/driver/* + Three.js 3D)"]
        W4["Ops Control Tower (/admin/*)"]
    end

    subgraph Backend["FastAPI Async API (Uvicorn)"]
        R1["REST Routers (/api/v1/*)"]
        R2["WebSocket Gateway (/ws/track/{trip_id})"]
        S1["Geo Service (OSRM + PostGIS)"]
        S2["OR-Tools PDPTW (asyncio.to_thread)"]
        S3["Security, Escrow & Audit Services"]
    end

    subgraph Data["Persistence & External Services"]
        PG["PostgreSQL 16 + PostGIS (Neon)"]
        RD["Redis (Geo, PubSub, JTI Blacklist)"]
        OSRM["OSRM /route & /table APIs"]
        FS["Upload Store (/uploads + HMAC URLs)"]
    end

    W1 & W3 & W4 -->|HTTPS + Bearer / HttpOnly Cookie + CSRF| R1
    W2 & W4 -->|WSS + ws_token| R2
    R1 --> S1 & S2 & S3
    S1 -->|SQL + ST_Buffer/ST_Contains| PG
    S1 -->|HTTPX Async| OSRM
    S3 -->|FOR UPDATE + Ledger + AuditLog| PG
    S3 -->|Store & Sign| FS
    R1 & R2 -->|GEOADD / PubSub / Revocation| RD
```

## 7. Real-Time Telemetry & Dispute Sequence

```mermaid
sequenceDiagram
    participant D as Driver PWA
    participant API as FastAPI Backend
    participant RD as Redis / RealtimeHub
    participant R as Receiver (/track/BHX-...)
    participant S as Shipper (/shipper)
    participant A as Ops Admin (/admin/disputes)

    D->>API: POST /api/v1/trips/{id}/location (lat, lon, speed, heading)
    API->>RD: GEOADD + Publish LOCATION_UPDATE
    RD-->>R: WS Push LOCATION_UPDATE (ETA & coordinates)
    D->>API: POST /api/v1/consignments/{id}/deliver-verify (otp, pod_photo_url)
    alt No Open Dispute
        API-->>D: 200 DELIVERED + settlement_status=SETTLED (40% credited)
        S->>API: POST /api/v1/consignments/{id}/rate (score: 1..5)
    else Active Dispute Exists
        S->>API: POST /api/v1/disputes (DAMAGE, evidence_url)
        API-->>D: 200 DELIVERED + settlement_status=ON_HOLD
        A->>API: GET /api/v1/admin/disputes (signed evidence + e-PoD)
        A->>API: PATCH /api/v1/admin/disputes/{id} (RESOLVED_REFUND / RESOLVED_RELEASE)
        API->>API: Record EscrowLedgerEntry + AuditLog
    end
```

## 8. Database Schema (Entity-Relationship Diagram)

```mermaid
erDiagram
    USERS ||--o| DRIVER_PROFILES : "1:1 KYC & capacity"
    USERS ||--o{ CONSIGNMENTS : "ships"
    USERS ||--o{ RETURN_TRIPS : "broadcasts"
    RETURN_TRIPS ||--o{ TRIP_ASSIGNMENTS : "locks"
    CONSIGNMENTS ||--o| TRIP_ASSIGNMENTS : "locked_by"
    CONSIGNMENTS ||--o| POD_RECORDS : "verified_by"
    CONSIGNMENTS ||--o{ ESCROW_LEDGER : "escrow_events"
    CONSIGNMENTS ||--o{ HUB_SCANS : "hub_handoffs"
    CONSIGNMENTS ||--o{ DISPUTE_CLAIMS : "claims"
    CONSIGNMENTS ||--o| DRIVER_RATINGS : "rated_once"
    USERS ||--o{ AUDIT_LOGS : "audited_actor"
```

## 9. Consignment Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> CORRIDOR_MATCHED: Spatial Match
    CREATED --> ASSIGNED: Atomic Accept / Reassign
    CORRIDOR_MATCHED --> ASSIGNED: Atomic Accept
    ASSIGNED --> PICKED_UP: Pickup OTP + Geofence/Override
    PICKED_UP --> IN_TRANSIT: GPS Telemetry / Hub SCAN_OUT
    IN_TRANSIT --> DELIVERED: Delivery OTP + e-PoD Photo
    PICKED_UP --> DELIVERED: Direct Delivery OTP + e-PoD
    DELIVERED --> SETTLED: 40% Escrow Payout / Dispute Release
    CREATED --> CANCELLED: Cancel + Escrow Refund
    CORRIDOR_MATCHED --> CANCELLED: Cancel + Escrow Refund
    ASSIGNED --> CANCELLED: Pre-Pickup Cancel + Refund
```

---

# Part IV — Mathematical & Algorithmic Formulations

## 10. Geospatial Corridor & Direction Logic
1. **Metric Buffer Pruning (PostGIS):**
   $$\text{Candidate}(c) \iff c.\text{status} \in \{\text{CREATED}, \text{CORRIDOR\_MATCHED}\} \land c.\text{weight\_kg} \le W_{\text{truck}} \land c.\text{volume\_cbm} \le V_{\text{truck}} \land c.\text{window\_end} > t_{\text{now}}$$
   $$\land\; \text{ST\_Contains}\big(\text{ST\_Buffer}(\text{route\_geom}::\text{geography}, R_{\text{buffer}})::\text{geometry},\; c.\text{pickup\_geom}\big)$$
   $$\land\; \text{ST\_Contains}\big(\text{ST\_Buffer}(\text{route\_geom}::\text{geography}, R_{\text{buffer}})::\text{geometry},\; c.\text{dropoff\_geom}\big)$$
   where default $R_{\text{buffer}} = 15{,}000\text{ m}$ and fallback SQLite mode mirrors this using perpendicular segment projection onto the route polyline.
2. **Forward-Along-Route Check:** Let $s(p)$ be cumulative distance along the ordered route polyline from Origin to the closest projected point of $p$. A consignment is retained only if $s(\text{dropoff}) > s(\text{pickup})$.

## 11. Dual-Capacity, Cargo-Compatible PDPTW Formulation
- **Graph:** Nodes $0$ (Origin), $1$ (Destination), $2$ (Mandatory Origin Anchor forcing baseline transit cost), and $3+2i, 3+2i+1$ for each candidate $i \in \{0,\dots,N-1\}$ ($N \le 12$).
- **Constraints:**
  - **Precedence & Pairing:** `Pickup_i` visited before `Dropoff_i` on the same vehicle (`ActiveVar(p_i) == ActiveVar(d_i)`).
  - **Mass Capacity:** $\sum \text{load\_kg}(t) \le W_{\text{truck}}$.
  - **3D Volume Capacity:** $\sum \text{load\_dm}^3(t) \le \lfloor 1000 \cdot V_{\text{truck}} \rfloor$.
  - **Cargo Compatibility:** For any incompatible pair $(i, j)$ (e.g., `HAZARDOUS` vs. `FOOD`/`PERISHABLE`/`FRAGILE`, `HEAVY_INDUSTRIAL` vs. `FOOD`), $\text{ActiveVar}(p_i) + \text{ActiveVar}(p_j) \le 1$.
  - **City Heavy-Truck Curfews:** For stops inside a `CITY_NO_ENTRY_ZONES` radius (`07:00–22:00 IST`), curfew offset intervals are removed from `time_dim.CumulVar(node_idx)` when curfew enforcement is enabled.
- **Objective (Paise-Denominated):**
  $$\min \left(\sum_{(u,v) \in \text{route}} \text{dist}_{km}(u,v)\cdot (12.5 + 2.5)\cdot 100 + \sum_{i \notin \text{selected}} \max(0, \text{rate}_i - 2\cdot 120)\cdot 100\right)$$
  Thus OR-Tools includes a shipment iff its net revenue covers its marginal detour cost (`time_limit = 80 ms`, `lns_time_limit = 30 ms`, offloaded via `asyncio.to_thread`).

## 12. Pricing & GST Formulas
- **Dedicated Market Benchmark ($\text{MarketRate}$):**
  - LCV ($\le 1000\text{ kg}$): $\max(1100,\; 750 + 22 d + 0.85 w)$
  - ICV ($1001\text{–}3500\text{ kg}$): $\max(1400,\; 1100 + 30 d + 1.05 w)$
  - HCV ($> 3500\text{ kg}$): $\max(2000,\; 1500 + 40 d + 1.15 w)$
- **Tapered Pooled Rate:**
  $$\text{Slab}(d) = 10.5\min(d, 250) + 8.0\max(0, \min(d, 600)-250) + 6.5\max(0, d-600)$$
  $$\text{PooledRate} = \min\big(0.72 \cdot \text{MarketRate},\; \max(450,\; 280 + \text{Slab}(d) + 1.05 w)\big)$$
- **GST Invoice Breakdown (SAC `996511`, 18% GST):**
  $$\text{Taxable} = \frac{\text{Total}}{1.18}, \quad \text{CGST}_{9\%} = \text{SGST}_{9\%} = \frac{\text{Total} - \text{Taxable}}{2}$$

---

# Part V — Complete Developer Documentation

## 13. Repository Layout & Ownership Rules

```text
BackHaulX/
├── AGENTS.md                 # AI & Developer sync protocol + strict folder ownership
├── API_CONTRACTS.md          # Single source of truth for REST/WS payloads & enums
├── PRD.md                    # Product Requirements Document
├── MODULES.md                # 12-module phased breakdown
├── SURYANSH.md / SUYASH.md / MONIKA.md  # Developer handoff changelogs
├── backend/
│   ├── alembic/versions/     # Migrations 0001 -> 0005_v2_features
│   ├── app/
│   │   ├── api/v1/           # auth, drivers, admin, uploads, consignments, disputes, trips, payments, hub, bot, ws
│   │   ├── core/             # config.py, errors.py, security.py
│   │   ├── db/               # base.py (enums), session.py, types.py (PostGIS helpers)
│   │   ├── models/           # user.py, logistics.py
│   │   ├── schemas/          # Pydantic request/response contracts
│   │   ├── services/         # geo.py, optimizer.py, pricing.py, realtime.py, escrow.py, state_machine.py, trip_sync.py, uploads.py, audit.py, users.py
│   │   ├── main.py           # FastAPI app factory, CORS, lifespan, signed /uploads route
│   │   └── seed.py           # Idempotent demo accounts & NH-19 consignments
│   └── tests/                # 36 pytest unit & integration tests
├── frontend/
│   ├── src/app/
│   │   ├── (site)/           # /, /login, /register, /shipper, /track/[id]
│   │   ├── driver/           # Driver PWA (/driver, /kyc, /trips, /trip, /earnings, /profile)
│   │   └── admin/            # Control Tower (/admin, /trips, /driver-kyc, /disputes, /staff)
│   ├── src/components/       # Navbar, ShipperPortalClient, track/, driver/, truck/ (3D), motion/
│   └── src/lib/              # api.ts, geo.ts, polyline.ts, loadPlanner.ts, useSessionUser.ts
└── mobile/                   # React Native / Expo Driver Prototype (paused; PWA-first)
```

## 14. Environment Setup & Local / Cloud Runbook

### 14.1 Prerequisites
- **Python 3.11+** (verified on Python 3.13.7)
- **Node.js 20+ & npm**
- **PostgreSQL 16 + PostGIS** (local Docker `postgis/postgis:16-3.4` or Neon PostgreSQL with PostGIS; use `postgresql+asyncpg://...?ssl=require` for Neon and direct non-pooler host for Alembic)
- **Redis 7+** (optional in `development` thanks to in-memory fallback; **required** when `ENVIRONMENT=production` and `REQUIRE_REDIS_IN_PRODUCTION=true`)

### 14.2 Backend Environment Variables (`backend/.env`)
```env
APP_NAME=BackHaulX API
ENVIRONMENT=development
DATABASE_URL=postgresql+asyncpg://user:pass@host:5432/backhaulx?ssl=require
REDIS_URL=redis://localhost:6379/0
OSRM_BASE_URL=https://router.project-osrm.org
OSRM_TIMEOUT_SECONDS=5.0
GEOFENCE_RADIUS_METERS=500.0
ENFORCE_GEOFENCE=false
REQUIRE_REDIS_IN_PRODUCTION=true
JWT_SECRET=replace-with-32-plus-char-random-secret
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
REFRESH_TOKEN_EXPIRE_DAYS=7
UPLOAD_DIR=./uploads
MAX_UPLOAD_BYTES=5242880
BOT_WEBHOOK_SECRET=replace-in-production
PAYMENT_WEBHOOK_SECRET=replace-in-production
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

### 14.3 Setup & Run Commands
```powershell
# 1. Backend setup, migrations & seed
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --host 0.0.0.0 --port 8000

# 2. Frontend setup & production build mode
cd frontend
npm install
$env:NEXT_PUBLIC_API_URL = "http://localhost:8000"
npm run build
npm run start -- -H 0.0.0.0 -p 3000
```

### 14.4 Seeded Demo Accounts (`python -m app.seed`, password: `BackHaulX@2026`)
| Role | Identifier | Notes |
| :--- | :--- | :--- |
| **SELLER** | `dispatch@agrafootwear.in` | Seeded with 2 NH-19 Agra/Firozabad ➔ Kanpur/Etawah loads |
| **DRIVER** | `rajesh.driver@backhaulx.in` / `+91 98765 43210` | `VERIFIED` KYC, `UP-80-BT-4921`, `Tata Prima 18T`, `18000 kg` |
| **ADMIN** | `admin@backhaulx.in` | Full access to `/admin/*` Control Tower |
| **HUB_STAFF** | `hub@backhaulx.in` | NH-19 Sikandra Micro-Hub staff |

## 15. Complete REST & WebSocket API Reference

### 15.1 Authentication, KYC & Uploads
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public (`SELLER`/`DRIVER`) | Register account (`X-Auth-Mode: cookie` sets `HttpOnly` cookies) |
| `POST` | `/api/v1/auth/login` | Public | Login by email/phone; returns `{access_token, refresh_token, user}` |
| `GET` | `/api/v1/auth/me` | Authenticated | Fetch live user profile & `kyc_status` |
| `POST` | `/api/v1/auth/refresh` | Refresh token / cookie | Single-use refresh rotation + `jti` revocation |
| `POST` | `/api/v1/auth/logout` | Optional Bearer / cookie | Revoke tokens in Redis/memory & clear cookies |
| `POST` | `/api/v1/drivers/kyc` | `DRIVER` | Submit/resubmit DL, vehicle reg, `capacity_kg`, `capacity_cbm`, `doc_url` |
| `POST` | `/api/v1/uploads` | `DRIVER`/`ADMIN` | Multipart magic-byte upload (`KYC_DOC` \| `POD_PHOTO`, max 5 MB) |
| `GET` | `/uploads/{prefix}/{filename}` | Bearer / Cookie / HMAC `?exp=&sig=` | Retrieve stored KYC or e-PoD file |

### 15.2 Consignments, Tracking, Disputes & Ratings
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/consignments/quote` | Public | Market vs. pooled rate & `savings_pct` via OSRM distance |
| `POST` | `/api/v1/consignments` | `SELLER`/`CUSTOMER`/`ADMIN` | Book load (`weight_kg`, optional `L/W/H`, `volume_cbm`, `cargo_category`) + escrow lock |
| `GET` | `/api/v1/consignments/my` | `SELLER`/`CUSTOMER`/`ADMIN` | List owned shipments with OTPs & tracking code |
| `GET` | `/api/v1/consignments/{id}/track` | Public (`BHX-...`) / Participant (`id`) | Snapshot + `route_polyline` + scoped `ws_token` |
| `POST` | `/api/v1/consignments/{id}/pickup-verify` | Assigned `DRIVER` | Verify Pickup OTP + geofence (or `override_code`) ➔ `PICKED_UP` |
| `POST` | `/api/v1/consignments/{id}/deliver-verify` | Assigned `DRIVER` | Verify Delivery OTP + `pod_photo_url` + geofence ➔ `DELIVERED` / `SETTLED` or `ON_HOLD` |
| `POST` | `/api/v1/consignments/{id}/cancel` | Owner / `ADMIN` | Pre-pickup cancel, detach assignment, record refund |
| `POST` | `/api/v1/consignments/{id}/rate` | Owner / `ADMIN` | Rate driver (`1..5`) after delivery; updates `reliability_score` |
| `POST` | `/api/v1/disputes` | Owner / `ADMIN` | Open damage/shortage/delay claim; places unsettled escrow `ON_HOLD` |
| `GET` | `/api/v1/disputes/my` | Owner / `ADMIN` | List caller's dispute claims |

### 15.3 Trips, Telemetry, Payments, Admin, Hub & Bot
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/trips/match` | Verified `DRIVER` | Prune 15 km corridor, fetch OSRM `/table`, solve PDPTW (`asyncio.to_thread`) |
| `POST` | `/api/v1/trips/{trip_id}/accept` | Verified `DRIVER` | Atomic `FOR UPDATE` bundle lock (full/partial), capacity & compatibility checks, `60%` advance |
| `POST` | `/api/v1/trips/{trip_id}/decline` | Owning `DRIVER` | Mark offered trip `DECLINED` |
| `GET` | `/api/v1/trips/active` | `DRIVER` | Hydrate active `ASSIGNED`/`IN_PROGRESS` trip & assigned loads |
| `POST` | `/api/v1/trips/{trip_id}/location` | Owning `DRIVER` | Ingest GPS fix, update ETA, transition `PICKED_UP ➔ IN_TRANSIT`, broadcast WS |
| `WS` | `/ws/track/{trip_id}` | `ws_token` / Bearer | Stream `LOCATION_UPDATE`, `STATUS_CHANGE`, and 30s `HEARTBEAT` events |
| `GET` | `/api/v1/payments/ledger` | `SELLER`/`CUSTOMER`/`DRIVER`/`ADMIN` | User-scoped escrow & payout ledger |
| `POST` | `/api/v1/payments/webhook` | HMAC (`X-Backhaulx-Signature`) | Idempotent payment webhook with 300s replay window & amount check |
| `GET` | `/api/v1/payments/consignments/{id}/invoice` | Owner / Assigned Driver / `ADMIN` | Structured GST tax invoice (SAC `996511`) + signed e-PoD link |
| `GET` | `/api/v1/admin/control-tower` | `ADMIN` | Metrics, GeoJSON routes + 15 km buffers, consignments with `shipper_name` |
| `GET` | `/api/v1/admin/drivers` | `ADMIN` | Driver KYC queue, signed docs, `capacity_cbm`, `reliability_score` |
| `PATCH` | `/api/v1/admin/drivers/{id}/kyc` | `ADMIN` | Approve/reject driver KYC (+ `AuditLog`) |
| `POST` | `/api/v1/admin/users` | `ADMIN` | Provision `HUB_STAFF`, `ADMIN`, `CUSTOMER` (+ `AuditLog`) |
| `POST` | `/api/v1/admin/consignments/{id}/reassign` | `ADMIN` | Manual trip reassignment or release to `CREATED` (+ `AuditLog`) |
| `POST` | `/api/v1/admin/consignments/{id}/reset-otp-lock` | `ADMIN` | Reset `otp_failed_attempts` lockout (+ `AuditLog`) |
| `POST` | `/api/v1/admin/consignments/{id}/geofence-override` | `ADMIN` | Generate 6-char `override_code` (+ `AuditLog`) |
| `GET` / `PATCH` | `/api/v1/admin/disputes` & `/{id}` | `ADMIN` | Review evidence vs. e-PoD and resolve (`RESOLVED_REFUND` / `RESOLVED_RELEASE`) |
| `GET` | `/api/v1/admin/audit-logs` | `ADMIN` | Read immutable admin action history |
| `POST` / `GET` | `/api/v1/hub/scans` & `/{consignment_id}` | `HUB_STAFF`/`ADMIN` | Record/view micro-hub `SCAN_IN` / `SCAN_OUT` events |
| `POST` | `/api/v1/bot/webhook` | HMAC (`X-Bot-Signature`) | Process `HELP`, `STATUS <id>`, `LOC <trip_id> <lat> <lon>` SMS/WhatsApp commands |

## 16. Standard Error Envelope
All `4xx`/`5xx` API errors return a uniform JSON schema handled in `backend/app/core/errors.py`:
```json
{
  "error_code": "CONSIGNMENT_ALREADY_LOCKED",
  "message": "This consignment was accepted by another driver.",
  "details": {"consignment_id": 108}
}
```

## 17. Frontend Architecture Notes
- **Client API Layer:** `frontend/src/lib/api.ts` provides single-flight `POST /api/v1/auth/refresh` retry on `401`, server-side logout revocation, and `NETWORK_ERROR` propagation without mock fallback.
- **Control Tower API Client:** `frontend/src/app/admin/adminApi.ts` shares the same single-flight 401 refresh + `credentials: "include"` + `X-CSRF-Token` forwarding across `/admin`, `/admin/trips`, `/admin/driver-kyc`, `/admin/disputes`, and `/admin/staff`.
- **Live Sync:** `useSessionUser.ts` (`useKycSync`) polls `/auth/me` every 5s when visible; `ShipperPortalClient.tsx` polls every 8s; `/admin` polls every 10s (pausing while mutations are in flight).

---

# Part VI — Testing, Verification & Future Roadmap

## 18. Verification Summary

| Check | Command | Observed Result |
| :--- | :--- | :--- |
| **Backend Unit & Integration Suite** | `cd backend && pytest -v` | **36 passed, 0 failed** (covers Auth/RBAC, PostGIS SQL, OR-Tools `<200ms` & concurrency `409`, OTP/e-PoD, WebSockets, Escrow/Hub/Bot, Uploads, SQLite Alembic `0001`–`0005`, Volumetric/Cargo/Curfew, Disputes/Ratings/Audit, Cookie/CSRF & Redis prod guard) |
| **Frontend Lint** | `cd frontend && npm run lint` | **0 errors, 0 warnings** |
| **Frontend Production Build** | `cd frontend && npm run build` | **20 routes compiled cleanly** (Turbopack + TypeScript strict check) |
| **Neon PostgreSQL Migration** | `cd backend && alembic upgrade head` | Applied `0004_m2_tracking_code -> 0005_v2_features` cleanly |
| **Cloudflare Tunnel Live Smoke** | HTTPS GET on frontend + backend tunnels | `200 OK` on `/health`, `/`, `/login`, `/admin`, `/admin/trips`, `/admin/driver-kyc`, `/admin/staff`, `/admin/disputes` |

## 19. Limitations & Phase-2 / Major Project Roadmap
1. **UI Parity for Phase-3 & V2 Modules:** Build Monika's `/hub` PWA and `/invoice` printable PDF UI, and wire Suyash's frontend forms for V2 volumetric/cargo booking (#42), shipper disputes & driver ratings (#43), and `HttpOnly` cookie + geofence override UX (#44).
2. **CI/CD & Browser E2E:** Add `infra/docker-compose.yml`, GitHub Actions CI (`pytest`, `eslint`, `next build`), and Playwright E2E regression tests (`e2e/`).
3. **Production Infrastructure:** Replace local `./uploads` with S3/Cloudflare R2 presigned URLs, move periodic re-matching & consignment expiry to Celery/ARQ workers, and connect live RazorpayX payouts + WhatsApp/SMS receiver alerts.

---

## References
1. Google OR-Tools Vehicle Routing & PDPTW — https://developers.google.com/optimization/routing/pickup_delivery
2. PostGIS Spatial Functions (`ST_Buffer`, `ST_Contains`, `GIST`) — https://postgis.net/docs/
3. OSRM HTTP API (`route`, `table`) — http://project-osrm.org/docs/v5.24.0/api/
4. FastAPI & SQLAlchemy 2.0 AsyncIO — https://fastapi.tiangolo.com/ | https://docs.sqlalchemy.org/
5. Next.js App Router, React Leaflet & Three.js Fiber — https://nextjs.org/docs
