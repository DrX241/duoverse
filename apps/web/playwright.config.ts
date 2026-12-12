import { defineConfig, devices } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// Load root .env for DATABASE_URL_TEST.
const envFile = resolve(__dirname, "../../.env");
if (existsSync(envFile))
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }

// Normalize the Windows drive letter: "c:" vs "C:" makes webpack load modules twice.
const here = __dirname.replace(/^([a-z]):/, (_, d: string) => d.toUpperCase() + ":");
const API_PORT = 4100;
const WEB_PORT = 3100;
const testDb = process.env.DATABASE_URL_TEST ?? "postgresql://duoverse:duoverse@localhost:5433/duoverse_test";

/**
 * E2E: real API server (test database) + Next.js, two isolated browser contexts = two users on two devices.
 * Ports differ from dev (3000/4000) so the suite can run while dev servers are up.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 300_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: "retain-on-failure", actionTimeout: 20_000, navigationTimeout: 60_000 },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "pnpm --filter @duoverse/server exec prisma migrate deploy && pnpm --filter @duoverse/server exec tsx src/main.ts",
      cwd: resolve(here, "../.."),
      url: `http://localhost:${API_PORT}/api/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        DATABASE_URL: testDb,
        PORT: String(API_PORT),
        SESSION_SECRET: "e2e-secret-e2e-secret-e2e-secret",
        WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
        LOG_LEVEL: "warn",
        RECONNECT_GRACE_MS: "60000",
      },
    },
    {
      command: `pnpm exec next dev -p ${WEB_PORT}`,
      cwd: here,
      url: `http://localhost:${WEB_PORT}/welcome`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: { API_INTERNAL_URL: `http://localhost:${API_PORT}`, NEXT_PUBLIC_SOCKET_URL: `http://localhost:${API_PORT}`, NEXT_DIST_DIR: ".next-e2e" },
    },
  ],
});
