# BackHaulX Playwright E2E Suite

End-to-end Playwright test suite covering BackHaulX web workflows against an **isolated temporary SQLite backend** (`e2e/.tmp/e2e_test.db`) and live Next.js frontend (`http://127.0.0.1:3100`).

> Never runs against persistent developer databases or Neon Postgres.

## Setup

```bash
cd e2e
npm install
# First time on a fresh machine / CI (if Edge or Chromium isn't installed):
npx playwright install chromium
```

## Run Tests

```bash
cd e2e
npm test
```

Options:
- `PW_CHANNEL=chromium npm test` — run against bundled Chromium instead of Microsoft Edge.
- `npm run test:headed` — watch tests in a visible browser window.
- Traces, screenshots, and videos are retained automatically on failure under `e2e/test-results/` (`retain-on-failure`).
