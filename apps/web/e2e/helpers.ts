import { expect, type Browser, type Page } from "@playwright/test";

export async function newUser(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = `${name.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@e2e.dev`;
  await page.goto("/register");
  await page.getByLabel("Pseudo").fill(name);
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse123");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  return { page, context, email, name };
}

/** A creates an invitation in the onboarding, B accepts it through the join link. */
export async function pair(a: Page, b: Page) {
  await a.getByRole("button", { name: "Continuer" }).click(); // avatar step
  await a.getByRole("button", { name: "Générer mon code" }).click();
  const codeEl = a.getByTestId("invite-code");
  await expect(codeEl).toHaveText(/^[A-Z2-9]{8}$/);
  const code = (await codeEl.textContent())!.trim();
  await b.goto(`/join/${code}`);
  await b.getByRole("button", { name: "Accepter et former notre duo" }).click();
  await expect(b).toHaveURL(/step=identity/);
  // A's onboarding moves on by itself (realtime duo:updated event).
  await expect(a.getByRole("heading", { name: "Votre duo est formé" })).toBeVisible();
  return code;
}

export async function openLobby(a: Page, gameId: string, modeLabel: string) {
  await a.goto(`/play/${gameId}`);
  await a.getByRole("button", { name: modeLabel }).click();
  await expect(a).toHaveURL(/\/play\/session\//);
  return a.url();
}
