# BackHaulX — Product Requirements Document (PRD)

**Project Type:** B.Tech Final Year Major Project & Real-World Scalable Logistics Platform  
**Target Domain:** Regional Inter-City Highway LTL Freight Pooling & Return-Truck Monetization  
**Owners:** Suryansh (Backend + Ops Web), Suyash (Frontend + Mobile App + UI/UX) & Monika (Micro-Hub PWA, Invoice UI, QA/E2E, Infra/CI)

---

## 1. Problem Statement & Market Reality

1. **Empty Return Trucks (Deadhead Miles):** Over 30% of medium-duty commercial trucks (3–7 ton) on regional Indian highways (e.g., Agra–Kanpur, Pune–Nashik, Delhi–Jaipur) return empty after delivery, burning fuel with ₹0 revenue.
2. **MSME Shipping Gap:** Small factories and MSMEs sending 500 kg – 2.5 ton loads face two bad options:
   - **Dedicated Truck (Porter Outstation / FTL):** Must pay for the entire truck's round-trip.
   - **Hub-and-Spoke Couriers (Delhivery PTL / Gati):** Slow (2–5 days) due to warehouse sorting delays.
   - **Offline Brokers / WhatsApp Groups:** Manual, zero tracking, no OTP/e-PoD, no multi-stop optimization.

---

## 2. How BackHaulX Is Different (Real-World USPs)

1. **Zero-Warehouse Highway Corridor Pooling:** Uses PostGIS `ST_Buffer` (15 km corridor around actual OSRM highway geometry) + Google OR-Tools (PDPTW) to bundle multiple MSME shipments directly onto an *already-returning* truck for same-day delivery.
2. **Marginal Detour Pricing:** Shippers are priced on the *marginal detour cost* (extra fuel + tolls + loading time) rather than full round-trip charter rates, while drivers earn net profit over their deadhead return.
3. **Trust & Telemetry Layer:** Replaces informal broker WhatsApp deals with Driver KYC, Geofenced Pickup/Drop OTP, Camera e-PoD (Proof of Delivery), and WebSocket live GPS tracking.

---

## 3. Target Architecture & Tech Stack

| Layer | Technology | Owner |
| :--- | :--- | :--- |
| **Backend API** | Python 3.11+, FastAPI (Async), Uvicorn | Suryansh |
| **Database & GIS** | PostgreSQL 16 + PostGIS, SQLAlchemy 2.0, GeoAlchemy2, Alembic | Suryansh |
| **Optimization Engine** | Google OR-Tools (`pywrapcp` PDPTW), OSRM Routing API | Suryansh |
| **Real-Time & Async** | Redis (Geo + Sessions + Locks), Celery / Background Workers, WebSockets | Suryansh |
| **Ops Control Tower Web** | Next.js (`/admin` routes), Tailwind CSS, Leaflet | Suryansh |
| **Customer & Seller Web** | Next.js (`/`, `/shipper`, `/track/[id]`), TypeScript, Tailwind CSS, Leaflet | Suyash |
| **Driver App** | V1: Next.js PWA (`/driver`). Phase 2 (deferred): React Native (Expo) + TypeScript + Expo Location/Camera (`mobile/`) | Suyash |
| **Optional Extensions** | Micro-Hub PWA (`/hub`), Telegram/WhatsApp Fallback Bot | Monika (PWA) / Suryansh (Bot) |
| **QA & Infra** | Playwright E2E, docker-compose, GitHub Actions CI | Monika |

---

## 4. User Roles (5-Role Ecosystem)

1. **MSME Seller / Factory Owner (Web Portal):** Posts LTL loads, compares pooled vs market rates, tracks shipments, downloads GST/trip invoices.
2. **End Customer / Shipper (Responsive Web / Mobile Web):** Quick parcel booking, live map tracking (`/track/[id]`), OTP verification.
3. **Return-Trip Truck Driver (Driver PWA `/driver` in V1; Expo app deferred to Phase 2):** Broadcasts empty return route, receives profit-breakdown detour offers, streams live GPS, verifies geofenced Pickup/Drop OTP + e-PoD photo.
4. **Operations Admin (Control Tower Web `/admin`):** Monitors active corridors, PostGIS buffers, OR-Tools bundles, driver KYC approvals, and handles manual overrides/disputes.
5. **Micro-Hub / Highway Partner (Phase 3 PWA `/hub`):** Highway dhaba/fuel-station agent for daytime parcel drop-off/handover when heavy trucks face city no-entry restrictions.

---

## 5. Core Shipment State Machine

Every consignment MUST follow this strict lifecycle (enforced in PostgreSQL with `SELECT ... FOR UPDATE` concurrency locks):

```text
CREATED ──► CORRIDOR_MATCHED ──► ASSIGNED ──► PICKED_UP ──► IN_TRANSIT ──► DELIVERED ──► SETTLED
   │               │                │
   └───────────────┴────────────────┴──► CANCELLED / EXPIRED
```

- **Geofence + OTP Rule:** Transition to `PICKED_UP` requires Pickup OTP; transition to `DELIVERED` requires Dropoff OTP + e-PoD photo URL.
- **Concurrency Rule:** Two drivers cannot `ACCEPT` the same consignment simultaneously.

---

## 6. Real-World Constraints & Mitigations

- **City No-Entry Hours:** Highway trucks pick up from bypass/highway nodes during daytime or use Phase 3 Micro-Hubs.
- **Cold-Start Corridor:** Initial launch focuses on **one high-density industrial corridor** (e.g., Agra ➔ Kanpur NH-19) before expanding.
- **No-App Friction Fallback:** While the primary driver interface is the **Driver PWA (`/driver`)** (the Expo app in `mobile/` is deferred to Phase 2), an optional lightweight bot webhook remains a fallback channel for low-spec phones.
