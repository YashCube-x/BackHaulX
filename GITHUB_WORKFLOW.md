# BackHaulX — GitHub Workflow & Environment Guide

This document defines how **Suyash** and **Suryansh** work simultaneously on separate laptops using GitHub as the single bridge.

---

## 1. Branching Strategy (Two-Developer Model)

- **`main`**: Always stable, demo-ready code. **Direct pushes to `main` are forbidden.**
- **Feature / Module Branches:** Every task gets a short-lived branch named with `<owner>/<module-or-feature>`:
  - Suryansh examples: `suryansh/m1-auth-kyc`, `suryansh/m3-ortools-lock`
  - Suyash examples: `suyash/m6-shipper-portal`, `suyash/m8-driver-app-gps`

---

## 2. Daily Workflow (Step-by-Step)

```text
1. git checkout main && git pull origin main
2. AI Agent runs Pre-Flight Check (reads SUYASH.md / SURYANSH.md + API_CONTRACTS.md)
3. git checkout -b <yourname>/<feature>
4. Build + Run Module Tests
5. Update SUYASH.md or SURYANSH.md (and API_CONTRACTS.md if needed)
6. git add . && git commit -m "feat(mX): short description"
7. git push -u origin <yourname>/<feature>
8. Open Pull Request (PR) on GitHub -> Other developer reviews & approves -> Merge to main
```

---

## 3. Preventing Integration Gaps During Parallel Work

1. **Contract-First Rule:** If Suyash needs a new backend field, update `API_CONTRACTS.md` in a quick PR first (or agree on it in the PR), so Suryansh implements the exact same JSON key.
2. **Mock Server from `API_CONTRACTS.md`:** While Suryansh is building Module 1–3, Suyash can mock API responses matching `API_CONTRACTS.md` and switch `NEXT_PUBLIC_API_URL` / Expo `API_URL` to Suryansh's staging URL (or local Docker Compose) as soon as endpoints are merged.
3. **Database Migrations (Alembic):** Only **Suryansh** generates Alembic migration files in `backend/alembic/versions/` so migration heads never conflict.

---

## 4. Recommended Local & Staging Setup

- **Local Dev (Both Laptops):** `docker-compose.yml` running **PostgreSQL 16 + PostGIS** and **Redis** identically on both laptops, plus a `seed.py` script so Suyash can run the backend locally when testing the Frontend/Mobile App.
- **Staging (For Live Integration & B.Tech Demo):**
  - Backend + PostGIS + Redis: Railway / Render / AWS EC2 (single Docker host)
  - Next.js Web: Vercel (auto-deploys from `main`)
  - Driver App: Expo Go / EAS Android APK pointing to the staging backend URL.
