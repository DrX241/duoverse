// Dev helper: logs in as the seeded demo users and captures key screens (desktop + phone).
// Usage: node scripts/screenshots.mjs [outDir]   (dev servers must be running, db seeded)
import { chromium, devices } from "@playwright/test";
const out = process.argv[2] ?? "screenshots";
const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch();
for (const [label, opts] of [["desktop", { viewport: { width: 1366, height: 900 } }], ["phone", devices["Pixel 7"]]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto(base + "/welcome");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${label}-welcome.png`, fullPage: true });
  await page.goto(base + "/login");
  await page.getByLabel("Adresse e-mail").fill("alice@duoverse.dev");
  await page.getByLabel("Mot de passe").fill("duoverse123");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(base + "/");
  for (const p of ["/", "/play", "/play/hidden-orders", "/world", "/compete", "/duo"]) {
    await page.goto(base + p);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${label}${p.replaceAll("/", "-") || "-home"}.png`, fullPage: true });
  }
  await ctx.close();
}
await browser.close();
console.log("screenshots written to", out);
