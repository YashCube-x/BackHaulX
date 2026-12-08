# AGENTS.md — AI-Agent Shared Memory & Sync Protocol

> **Tool-Agnostic Rules:** Whether you are Gemini CLI, Cursor, Claude Code, GitHub Copilot, or any other AI coding assistant working for **Suyash**, **Suryansh** or **Monika**, you MUST follow this protocol strictly.

First identify who you are working for (ask if unclear). Everything below depends on it.

---

## 1. Mandatory Pre-Flight Check (Every New Session)

Before writing or editing ANY code, the AI agent MUST:
1. `git fetch origin`, then check `git status` and `git log -n 10 --stat origin/main`. If your branch is behind `main`, rebase/merge `main` first.
2. Read:
   - `PRD.md` (product scope)
   - `API_CONTRACTS.md` (exact endpoints, payloads, enums)
   - **The OTHER TWO developers' logs** (never your own developer's log first):
     - Working for **Suyash** ➔ `SURYANSH.md` + `MONIKA.md`
     - Working for **Suryansh** ➔ `SUYASH.md` + `MONIKA.md`
     - Working for **Monika** ➔ `SUYASH.md` + `SURYANSH.md`
   - Then summarize to your developer, in a few bullets, what the other two built/changed recently and any "Action needed" addressed to them.
3. Ask the developer to confirm before proceeding if there is a breaking contract change.

---

## 2. Strict Ownership Boundaries (Zero Overlap)

- **Suryansh's Agent may ONLY edit:**
  - `backend/` (FastAPI, SQLAlchemy/PostGIS, Alembic, OR-Tools, Celery/Redis, WebSockets, tests)
  - `frontend/src/app/admin/` (Ops Control Tower)
  - `SURYANSH.md`
- **Suyash's Agent may ONLY edit:**
  - `frontend/` EXCEPT `frontend/src/app/admin/` and `frontend/src/app/hub/` — Seller/Customer Web, `/track`, shared UI components
  - `mobile/` (React Native / Expo Driver App)
  - `SUYASH.md`
- **Monika's Agent may ONLY edit:**
  - `frontend/src/app/hub/` (Micro-Hub PWA, Module 12 UI) and Invoice PDF UI (Module 11 UI) under `frontend/src/components/invoice/` + `frontend/src/app/invoice/`
  - `e2e/` (Playwright end-to-end tests across web/API)
  - `infra/` (docker-compose, deployment config) and `.github/workflows/` (CI)
  - `MONIKA.md`
- **Shared Files (edit ONLY via explicit PR & update ALL three logs):**
  - `PRD.md`, `MODULES.md`, `API_CONTRACTS.md`, `AGENTS.md`, `GITHUB_WORKFLOW.md`, `README.md`, `.gitignore`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/`

**If a task needs a file you do not own:** STOP. Do not edit it. Write the request under "Action needed" in your log and tell your developer to message the owner.

**Rule:** Never invent unrequested features, never guess an API endpoint that is not in `API_CONTRACTS.md`, and never silently change a field name.

---

## 3. Git Rules (Prevent Merge Disasters)

1. **Never commit or push to `main`.** Always work on `<owner>/<module-or-feature>` (e.g. `monika/m12-hub-pwa`). One module/feature per branch, one PR per branch.
2. **Only stage files you own** (`git add <paths>`, never `git add .` / `-A`). Check `git diff --cached --stat` before committing: every path must be inside your ownership list.
3. **Commit format:** `type(mX): short description` (types: feat, fix, docs, test, chore). Small, frequent commits.
4. **Rebase on latest `main` before pushing** and resolve conflicts yourself; never force-push a branch someone else has pulled, never `push --force` to `main`.
5. **Lockfiles & generated files:** only the owner of that folder commits its `package-lock.json`. Never commit `node_modules`, `.next`, `.expo`, `*.tsbuildinfo`, `.env*`, keys or tokens.
6. **Migrations:** only Suryansh creates Alembic migrations.
7. **Merge order for contract changes:** `API_CONTRACTS.md` PR merges FIRST, then the backend and the client PRs that depend on it.
8. **PR review:** each PR needs approval from at least one other developer before merge. The author does not merge their own unreviewed PR. Use the PR template.

---

## 4. Post-Task Sync Rule (Before Every Git Push)

Before finishing a task and pushing a branch, the AI agent MUST update its developer's log (`SUYASH.md`, `SURYANSH.md` or `MONIKA.md`) with **only high-signal facts**, newest entry on top, in this shape:

```text
### [YYYY-MM-DD] — Module N: short title
- What Changed: file paths + module number
- Contract Impact: e.g. "Added POST /api/v1/x — matches API_CONTRACTS.md" or "None"
- Action needed: "<Name>: do X" for each other developer who must act (or "None")
```

Keep entries concise (bullet points only). Do not write fluff or copy code into the `.md` logs. Update "Current Status" (Active Phase / Next Up) too.

---

## 5. Bug Reporting & QA Loop (GitHub Issues)

- **Monika's agent tests, never fixes other people's code.** For every problem found, create a GitHub issue with `gh issue create` using the bug template: label `bug`, one `owner:<name>` label, one `sev1/sev2/sev3` label, reproducible steps, expected (cite the contract) vs actual. One issue per problem; search existing issues first to avoid duplicates.
- **Pre-flight addition (all agents):** run `gh issue list --state open --label owner:<your developer>` and tell your developer what is open. Fix bugs on your own `<owner>/fix-<issue#>` branch and put `Fixes #<n>` in the PR.
- **Closing:** only the reporter (QA) closes an issue after re-testing; the fixer never closes it by hand.
- **Log:** Monika's log gets a one-line summary per test run ("N bugs filed: #12, #13 — owners") and the "Action needed" for each owner.
- If `gh` is unavailable or unauthenticated, the agent prints the issues as a markdown list for the developer to paste.

---

## 6. Before You Say "Done"

- Run your area's build/tests (`npm run build`, `pytest`, `npx playwright test`) and report real output; if something fails or was skipped, say so.
- Verify every API call you wrote against `API_CONTRACTS.md` (or `GET /openapi.json` once the backend is live).
- Confirm your PR touches only files you own.
