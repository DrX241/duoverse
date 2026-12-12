import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/** Applies migrations to the dedicated test database before the suite. */
export default function setup() {
  const envFile = resolve(__dirname, "../../../.env");
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is required for server tests (see .env.example)");
  execSync("pnpm exec prisma migrate deploy", { cwd: resolve(__dirname, ".."), env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
  process.env.DATABASE_URL = url;
}
