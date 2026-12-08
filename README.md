# BackHaulX — Dynamic Highway Return-Truck Freight Pooling Platform

**BackHaulX** turns empty highway return trucks (*deadhead miles*) into same-day, multi-stop Less-Than-Truckload (LTL) cargo runs for MSMEs and shippers—without needing physical sorting warehouses.

---

## 👥 Team & Strict Ownership Split

| Developer | Role & Focus | Owned Surfaces |
| :--- | :--- | :--- |
| **Suryansh** | Backend, Algorithms & Ops Web | FastAPI Backend, PostgreSQL/PostGIS, Redis + WebSockets, Google OR-Tools PDPTW Engine, Ops Admin Control Tower (`/admin`), Optional Bot Fallback |
| **Suyash** | Frontend, Mobile App & UI/UX | UI/UX Design System, MSME Seller & Customer Website (Next.js), Live Tracking Portal (`/track`), React Native (Expo) Driver App |
| **Monika** | Hub PWA, Invoice UI, QA & Infra | Micro-Hub PWA (`/hub`), Invoice PDF UI, Playwright E2E tests (`e2e/`), docker-compose & CI (`infra/`, `.github/workflows/`) |

---

## 📚 Core Repository Documentation (Shared Memory)

> **Important for both Developers & AI Agents:** Read these files before starting any coding session.

1. **[PRD.md](./PRD.md)** — Product Requirements, system architecture, 5-role model, tech stack, and real-world differentiation.
2. **[MODULES.md](./MODULES.md)** — 12-module phased breakdown with features, testing requirements, and strict Suyash/Suryansh ownership.
3. **[API_CONTRACTS.md](./API_CONTRACTS.md)** — Single source of truth for REST endpoints, WebSocket events, DB state machine, and payload schemas.
4. **[AGENTS.md](./AGENTS.md)** — Mandatory AI-agent shared-memory protocol (prevents hallucinations and integration gaps across laptops).
5. **[GITHUB_WORKFLOW.md](./GITHUB_WORKFLOW.md)** — Branching strategy, PR review rules, and local/staging setup for 2 parallel developers.
6. **[SUYASH.md](./SUYASH.md)** — Suyash's living changelog, active tasks, and handoff notes.
7. **[SURYANSH.md](./SURYANSH.md)** — Suryansh's living changelog, active tasks, and handoff notes.
8. **[MONIKA.md](./MONIKA.md)** — Monika's living changelog, active tasks, and handoff notes.

---

## ⚡ Quick Start (Before Writing Code)

1. Clone this repository and run `git pull origin main`.
2. Ask your AI coding agent to read `AGENTS.md`, `PRD.md`, `API_CONTRACTS.md`, and the OTHER TWO developers' logs (`SUYASH.md`, `SURYANSH.md`, `MONIKA.md`).
3. Create a feature branch from `main` named `<owner>/<feature>` (e.g., `suryansh/m1-auth-kyc`, `monika/infra-compose`). Never push directly to `main`; open a PR.
