# BackHaulX — GitHub Workflow & Environment Guide

This document defines how **Suyash**, **Suryansh** and **Monika** work simultaneously on separate laptops using GitHub as the single bridge.

---

## 1. Branching Strategy (Three-Developer Model)

- **`main`**: Always stable, demo-ready code. **Direct pushes to `main` are forbidden** (enable branch protection: require PR + 1 approval).
- **Feature / Module Branches:** Every task gets a short-lived branch named `<owner>/<module-or-feature>`:
  - Suryansh: `suryansh/m1-auth-kyc`, `suryansh/m3-ortools-lock`
  - Suyash: `suyash/m6-shipper-portal`, `suyash/m8-driver-app-gps`
  - Monika: `monika/infra-compose`, `monika/m12-hub-pwa`, `monika/e2e-booking-flow`
  - Shared docs/contract changes: `docs/<topic>`, `contract/<topic>`

---

## 2. Daily Workflow (Step-by-Step)

```text
1. git checkout main && git pull origin main
2. AI Agent runs Pre-Flight Check (reads the OTHER TWO logs + API_CONTRACTS.md)
3. git checkout -b <yourname>/<feature>
4. Build + Run Module Tests
5. Update your own log (SUYASH.md / SURYANSH.md / MONIKA.md); update API_CONTRACTS.md only in a separate contract PR
6. git add <only files you own> && git commit -m "feat(mX): short description"
7. git fetch origin && git rebase origin/main
8. git push -u origin <yourname>/<feature>
9. Open Pull Request using the template -> at least one other developer approves -> merge to main
```

**Who reviews whom (default):** Suyash ⇄ Suryansh for API/client changes; Monika reviews everything that touches CI/infra/e2e and is a second reviewer on contract PRs.

---

## 3. Preventing Integration Gaps During Parallel Work

1. **Contract-First Rule:** If anyone needs a new backend field/endpoint, update `API_CONTRACTS.md` in a small `contract/*` PR first. It merges before the backend and client PRs that use it.
2. **Mock Mode from `API_CONTRACTS.md`:** While backend modules are in progress, web/mobile run in mock mode and switch `NEXT_PUBLIC_API_URL` / Expo `API_URL` to the real backend as endpoints are merged.
3. **Database Migrations (Alembic):** Only **Suryansh** generates Alembic migrations in `backend/alembic/versions/` so migration heads never conflict.
4. **Folder ownership = conflict prevention:** see `AGENTS.md` section 2. If you need a change in someone else's folder, request it in your log's "Action needed" instead of editing it.
5. **Log files never conflict:** each developer edits only their own `*.md` log. Shared docs go through a PR that all three can see.

---

## 4. Recommended Local & Staging Setup

- **Local Dev (All Laptops):** `infra/docker-compose.yml` (Monika) running **PostgreSQL 16 + PostGIS** and **Redis**, plus Suryansh's `seed.py`, so everyone runs the same stack.
- **CI:** `.github/workflows/` (Monika) builds the web, type-checks mobile and runs backend tests on every PR.
- **Staging (For Live Integration & B.Tech Demo):**
  - Backend + PostGIS + Redis: Railway / Render / AWS EC2 (single Docker host)
  - Next.js Web: Vercel (auto-deploys from `main`)
  - Driver App: Expo Go / EAS Android APK pointing to the staging backend URL.
