import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const ROOT = path.resolve(__dirname, "..");
const FRONTEND_DIR = path.join(ROOT, "frontend");

const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT ?? 8100);
const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT ?? 3100);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const FRONTEND_URL = `http://127.0.0.1:${FRONTEND_PORT}`;

const winVenvPython = path.join(ROOT, "backend", ".venv", "Scripts", "python.exe");
const unixVenvPython = path.join(ROOT, "backend", ".venv", "bin", "python");
const PYTHON_BIN =
  process.env.E2E_PYTHON ??
  (fs.existsSync(winVenvPython)
    ? winVenvPython
    : fs.existsSync(unixVenvPython)
      ? unixVenvPython
      : "python");

const channel = process.env.PW_CHANNEL ?? (process.env.CI ? undefined : "msedge");
const useProdBuild = process.env.CI === "true" || process.env.E2E_USE_PROD_BUILD === "true";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: FRONTEND_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(channel ? { channel } : {}),
  },
  webServer: [
    {
      command: `"${PYTHON_BIN}" "${path.join(__dirname, "start_isolated_backend.py")}"`,
      url: `${BACKEND_URL}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        E2E_BACKEND_PORT: String(BACKEND_PORT),
      },
    },
    {
      command: useProdBuild
        ? `npm run start -- -H 127.0.0.1 -p ${FRONTEND_PORT}`
        : `npm run dev -- -H 127.0.0.1 -p ${FRONTEND_PORT}`,
      cwd: FRONTEND_DIR,
      url: FRONTEND_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        NEXT_PUBLIC_API_URL: BACKEND_URL,
        NEXT_PUBLIC_USE_MOCK_API: "false",
      },
    },
  ],
});
