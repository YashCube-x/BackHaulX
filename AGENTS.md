# AGENTS.md — AI-Agent Shared Memory & Sync Protocol

> **Tool-Agnostic Rules:** Whether you are Gemini CLI, Cursor, Claude Code, GitHub Copilot, or any other AI coding assistant working for **Suyash** or **Suryansh**, you MUST follow this protocol strictly.

---

## 1. Mandatory Pre-Flight Check (Every New Session)

Before writing or editing ANY code, the AI agent MUST:
1. Pull or verify the latest repo state (`git status`, `git log -n 10 --stat`).
2. Read:
   - `PRD.md` (to stay aligned on product scope)
   - `API_CONTRACTS.md` (to verify exact endpoints, payloads, and enums)
   - **The OTHER developer's log:**
     - If working for **Suyash** ➔ read **`SURYANSH.md`** first and summarize to Suyash what Suryansh built/changed recently.
     - If working for **Suryansh** ➔ read **`SUYASH.md`** first and summarize to Suryansh what Suyash built/changed recently.
3. Ask the developer to confirm before proceeding if there is a breaking contract change.

---

## 2. Strict Ownership Boundaries (Zero Overlap)

- **Suryansh's Agent may ONLY edit:**
  - `backend/` (FastAPI, SQLAlchemy/PostGIS, Alembic, OR-Tools, Celery/Redis, WebSockets, tests)
  - `frontend/src/app/admin/` (Ops Control Tower)
  - `SURYANSH.md`
- **Suyash's Agent may ONLY edit:**
  - `frontend/` (EXCEPT `frontend/src/app/admin/`) — Seller/Customer Web, `/track`, `/hub`, shared UI components
  - `mobile/` (React Native / Expo Driver App)
  - `SUYASH.md`
- **Shared Files (Edit ONLY via explicit PR & update both logs):**
  - `PRD.md`, `MODULES.md`, `API_CONTRACTS.md`, `AGENTS.md`

**Rule:** Never invent unrequested features, never guess an API endpoint that is not in `API_CONTRACTS.md`, and never silently change a field name.

---

## 3. Post-Task Sync Rule (Before Every Git Push)

Before finishing a task and pushing a branch, the AI agent MUST update its developer's log (`SUYASH.md` or `SURYANSH.md`) with **only high-signal facts**:
1. **What was built/changed** (file paths + module number).
2. **Contract/Schema impact** (e.g., "Added `POST /api/v1/consignments/quote` — matches `API_CONTRACTS.md`").
3. **Action needed by the other developer** (e.g., "Suyash: you can now integrate `/quote` on the landing page").

Keep entries concise (bullet points only). Do not write fluff or copy code into the `.md` logs.
